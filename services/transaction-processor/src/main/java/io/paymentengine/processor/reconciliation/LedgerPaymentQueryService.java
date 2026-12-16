package io.paymentengine.processor.reconciliation;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.Optional;
import java.util.UUID;

@Service
public class LedgerPaymentQueryService {

    private final JdbcTemplate jdbc;

    public LedgerPaymentQueryService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<LedgerPaymentSnapshot> find(UUID paymentId) {
        return jdbc.query("""
                SELECT p.payment_id, p.source_account_id, p.destination_account_id,
                       p.amount, p.currency, p.status, p.journal_id, p.reason_code, p.processed_at,
                       o.event_id, o.published_at
                FROM processed_payments p
                LEFT JOIN outcome_outbox o ON o.payment_id = p.payment_id
                WHERE p.payment_id = ?
                """, (rs, row) -> {
            var processedAt = rs.getTimestamp("processed_at");
            var publishedAt = rs.getTimestamp("published_at");
            return new LedgerPaymentSnapshot(
                    rs.getObject("payment_id", UUID.class),
                    rs.getObject("source_account_id", UUID.class),
                    rs.getObject("destination_account_id", UUID.class),
                    rs.getBigDecimal("amount").toPlainString(), rs.getString("currency"),
                    rs.getString("status"), rs.getObject("journal_id", UUID.class),
                    rs.getString("reason_code"), processedAt == null ? null : processedAt.toInstant(),
                    rs.getObject("event_id", UUID.class),
                    publishedAt == null ? null : publishedAt.toInstant());
        }, paymentId).stream().findFirst();
    }
}
