package io.paymentengine.processor.outbox;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public class OutboxRelayRepository {

    private final JdbcTemplate jdbc;

    public OutboxRelayRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<OutboxEvent> lockNextDueEvent() {
        return jdbc.query("""
                SELECT event_id, topic, event_key, payload::text AS payload, traceparent
                FROM outcome_outbox
                WHERE published_at IS NULL AND next_attempt_at <= now()
                ORDER BY next_attempt_at, created_at, event_id
                LIMIT 1
                FOR UPDATE SKIP LOCKED
                """, (rs, row) -> new OutboxEvent(
                rs.getObject("event_id", UUID.class), rs.getString("topic"),
                rs.getString("event_key"), rs.getString("payload"), rs.getString("traceparent"))).stream().findFirst();
    }

    public void markPublished(UUID eventId) {
        int updated = jdbc.update("""
                UPDATE outcome_outbox SET published_at = clock_timestamp()
                WHERE event_id = ? AND published_at IS NULL
                """, eventId);
        requireOneRow(updated);
    }

    public void defer(UUID eventId) {
        int updated = jdbc.update("""
                UPDATE outcome_outbox
                SET failure_count = failure_count + 1,
                    next_attempt_at = clock_timestamp() + interval '5 seconds'
                WHERE event_id = ? AND published_at IS NULL
                """, eventId);
        requireOneRow(updated);
    }

    private static void requireOneRow(int updated) {
        if (updated != 1) {
            throw new IllegalStateException("Expected exactly one locked outbox row");
        }
    }
}
