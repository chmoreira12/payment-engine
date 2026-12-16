package io.paymentengine.processor.outbox;

import io.paymentengine.processor.observability.PaymentTracing;

import io.paymentengine.processor.domain.ProcessingResult;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.UUID;

@Repository
public class OutcomeOutboxRepository {

    private final JdbcTemplate jdbc;
    private final JsonMapper mapper;

    public OutcomeOutboxRepository(JdbcTemplate jdbc, JsonMapper mapper) {
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    public void append(ProcessingResult result) {
        boolean completed = result.status() == ProcessingResult.Status.COMPLETED;
        var event = new PaymentOutcomeEvent(UUID.randomUUID(),
                completed ? "PaymentCompleted" : "PaymentRejected", 1,
                Instant.now().truncatedTo(ChronoUnit.MICROS), result.paymentId(),
                completed ? Map.of("journalId", result.journalId().toString())
                        : Map.of("reasonCode", result.reason().name()));
        jdbc.update("""
                INSERT INTO outcome_outbox
                    (event_id, payment_id, event_type, topic, event_key, payload, created_at, traceparent)
                VALUES (?, ?, ?, 'payments.outcomes.v1', ?, CAST(? AS jsonb), ?, ?)
                """, event.eventId(), event.paymentId(), event.eventType(),
                event.paymentId().toString(), mapper.writeValueAsString(event),
                Timestamp.from(event.occurredAt()), PaymentTracing.currentTraceparent());
    }
}
