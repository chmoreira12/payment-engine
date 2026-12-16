package io.paymentengine.payment.outbox;

import io.paymentengine.payment.observability.PaymentTracing;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

import java.sql.Timestamp;

@Repository
public class PaymentOutboxRepository {

    private final JdbcTemplate jdbc;
    private final JsonMapper mapper;

    public PaymentOutboxRepository(JdbcTemplate jdbc, JsonMapper mapper) {
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    public void append(PaymentRequested event) {
        jdbc.update("""
                INSERT INTO payment_outbox
                    (event_id, payment_id, event_type, topic, event_key, payload, created_at, traceparent)
                VALUES (?, ?, ?, ?, ?, CAST(? AS jsonb), ?, ?)
                """,
                event.eventId(), event.paymentId(), event.eventType(),
                "payments.requested.v1", event.payload().sourceAccountId().toString(),
                mapper.writeValueAsString(event), Timestamp.from(event.occurredAt()), PaymentTracing.currentTraceparent());
    }
}
