package io.paymentengine.processor.reconciliation;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class LedgerReconciliationService {

    private final JdbcTemplate jdbc;

    public LedgerReconciliationService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    // One statement observes a single PostgreSQL MVCC snapshot across the ledger.
    public LedgerReconciliation inspect() {
        return jdbc.queryForObject("""
                WITH entry_totals AS (
                    SELECT account_id,
                           sum(CASE WHEN direction = 'CREDIT' THEN amount ELSE -amount END) AS balance
                    FROM ledger_entries
                    GROUP BY account_id
                ),
                account_totals AS (
                    SELECT count(*) AS account_count,
                           count(*) FILTER (WHERE a.balance <> coalesce(e.balance, 0)) AS mismatches,
                           coalesce(sum(a.balance), 0) AS total_balance
                    FROM accounts a LEFT JOIN entry_totals e ON e.account_id = a.id
                ),
                journal_totals AS (
                    SELECT coalesce(sum(amount) FILTER (WHERE direction = 'DEBIT'), 0) AS debits,
                           coalesce(sum(amount) FILTER (WHERE direction = 'CREDIT'), 0) AS credits
                    FROM ledger_entries
                ),
                invalid_payments AS (
                    SELECT count(*) AS invalid_count
                    FROM processed_payments p
                    LEFT JOIN ledger_journal j ON j.payment_id = p.payment_id
                    LEFT JOIN outcome_outbox o ON o.payment_id = p.payment_id
                    WHERE p.status = 'PROCESSING'
                       OR o.event_id IS NULL
                       OR (p.status = 'COMPLETED' AND (
                           j.id IS NULL OR j.id IS DISTINCT FROM p.journal_id
                           OR j.debit_account_id IS DISTINCT FROM p.source_account_id
                           OR j.credit_account_id IS DISTINCT FROM p.destination_account_id
                           OR j.amount IS DISTINCT FROM p.amount
                           OR j.currency IS DISTINCT FROM p.currency
                           OR o.event_type IS DISTINCT FROM 'PaymentCompleted'
                           OR o.payload->'payload'->>'journalId' IS DISTINCT FROM p.journal_id::text
                       ))
                       OR (p.status = 'REJECTED' AND (
                           j.id IS NOT NULL OR o.event_type IS DISTINCT FROM 'PaymentRejected'
                           OR o.payload->'payload'->>'reasonCode' IS DISTINCT FROM p.reason_code
                       ))
                )
                SELECT * FROM account_totals CROSS JOIN journal_totals CROSS JOIN invalid_payments
                """, (rs, row) -> {
            long mismatches = rs.getLong("mismatches");
            long invalid = rs.getLong("invalid_count");
            var debits = rs.getBigDecimal("debits");
            var credits = rs.getBigDecimal("credits");
            var totalBalance = rs.getBigDecimal("total_balance");
            return new LedgerReconciliation(rs.getLong("account_count"), mismatches, invalid,
                    debits.toPlainString(), credits.toPlainString(), totalBalance.toPlainString(),
                    mismatches == 0 && invalid == 0 && debits.compareTo(credits) == 0
                            && totalBalance.signum() == 0);
        });
    }
}
