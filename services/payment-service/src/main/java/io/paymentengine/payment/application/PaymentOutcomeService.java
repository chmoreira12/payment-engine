package io.paymentengine.payment.application;

import io.paymentengine.payment.domain.PaymentStatus;
import io.paymentengine.payment.messaging.InvalidOutcomeException;
import io.paymentengine.payment.messaging.PaymentOutcome;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Objects;
import java.util.UUID;

@Service
public class PaymentOutcomeService {

    private final JdbcTemplate jdbc;

    public PaymentOutcomeService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(timeout = 30)
    public void apply(PaymentOutcome outcome) {
        var current = jdbc.query("""
                SELECT status, journal_id, reason_code, outcome_event_id
                FROM payments WHERE id = ? FOR UPDATE
                """, (rs, row) -> new Projection(PaymentStatus.valueOf(rs.getString("status")),
                rs.getObject("journal_id", UUID.class), rs.getString("reason_code"),
                rs.getObject("outcome_event_id", UUID.class)), outcome.paymentId())
                .stream().findFirst().orElseThrow(() -> new InvalidOutcomeException("Unknown payment identity"));

        if (current.status() != PaymentStatus.PENDING) {
            if (current.status() != outcome.status()
                    || !Objects.equals(current.journalId(), outcome.journalId())
                    || !Objects.equals(current.reasonCode(), outcome.reasonCode())
                    || !Objects.equals(current.eventId(), outcome.eventId())) {
                throw new InvalidOutcomeException("Conflicting terminal payment outcome");
            }
            return;
        }

        int updated = jdbc.update("""
                UPDATE payments SET status = ?, journal_id = ?, reason_code = ?,
                    outcome_event_id = ?, updated_at = clock_timestamp()
                WHERE id = ? AND status = 'PENDING'
                """, outcome.status().name(), outcome.journalId(), outcome.reasonCode(),
                outcome.eventId(), outcome.paymentId());
        if (updated != 1) {
            throw new IllegalStateException("Expected one pending payment");
        }
    }

    private record Projection(PaymentStatus status, UUID journalId, String reasonCode, UUID eventId) {}
}
