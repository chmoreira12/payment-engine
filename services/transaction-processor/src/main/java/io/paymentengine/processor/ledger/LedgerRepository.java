package io.paymentengine.processor.ledger;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.util.Optional;
import java.util.UUID;

@Repository
public class LedgerRepository {

    private final JdbcTemplate jdbc;

    public LedgerRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<Account> lockAccount(UUID id) {
        return jdbc.query("""
                SELECT id, kind, active, currency, balance
                FROM accounts WHERE id = ? FOR UPDATE
                """, (rs, row) -> new Account(rs.getObject("id", UUID.class),
                Account.Kind.valueOf(rs.getString("kind")), rs.getBoolean("active"),
                rs.getString("currency"), rs.getBigDecimal("balance")), id)
                .stream().findFirst();
    }

    public UUID postPayment(UUID paymentId, Account source, Account destination, BigDecimal amount) {
        UUID journalId = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO ledger_journal
                    (id, payment_id, kind, debit_account_id, credit_account_id, amount, currency, created_at)
                VALUES (?, ?, 'PAYMENT', ?, ?, ?, ?, clock_timestamp())
                """, journalId, paymentId, source.id(), destination.id(), amount, source.currency());

        requireOne(jdbc.update("UPDATE accounts SET balance = balance - ? WHERE id = ?",
                amount, source.id()));
        requireOne(jdbc.update("UPDATE accounts SET balance = balance + ? WHERE id = ?",
                amount, destination.id()));
        return journalId;
    }

    private static void requireOne(int updated) {
        if (updated != 1) {
            throw new IllegalStateException("Expected one locked account");
        }
    }
}
