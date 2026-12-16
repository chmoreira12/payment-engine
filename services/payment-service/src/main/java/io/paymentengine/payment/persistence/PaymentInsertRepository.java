package io.paymentengine.payment.persistence;

import io.paymentengine.payment.domain.PaymentCommand;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;

@Repository
public class PaymentInsertRepository {

    private final JdbcTemplate jdbc;

    public PaymentInsertRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public boolean insertIfAbsent(UUID id, String scope, String key, String fingerprint,
                                  PaymentCommand command, Instant now) {
        return jdbc.update("""
                INSERT INTO payments
                    (id, caller_scope, idempotency_key, request_fingerprint, source_account_id,
                     destination_account_id, amount, currency, status, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)
                ON CONFLICT (caller_scope, idempotency_key) DO NOTHING
                """,
                id, scope, key, fingerprint, command.sourceAccountId(),
                command.destinationAccountId(), command.amount(), command.currency(),
                Timestamp.from(now), Timestamp.from(now)) == 1;
    }
}
