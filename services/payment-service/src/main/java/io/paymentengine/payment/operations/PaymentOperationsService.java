package io.paymentengine.payment.operations;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class PaymentOperationsService {

    private final JdbcTemplate jdbc;

    public PaymentOperationsService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public PaymentOperationsSummary inspect() {
        return jdbc.queryForObject("""
                WITH payment_counts AS (
                    SELECT count(*) FILTER (WHERE status = 'PENDING') AS pending,
                           count(*) FILTER (WHERE status = 'COMPLETED') AS completed,
                           count(*) FILTER (WHERE status = 'REJECTED') AS rejected,
                           count(*) FILTER (WHERE status = 'PENDING'
                               AND created_at < now() - interval '60 seconds') AS stale,
                           coalesce(greatest(0, floor(extract(epoch FROM
                               (now() - min(created_at) FILTER (WHERE status = 'PENDING'))))), 0)
                               AS oldest_pending
                    FROM payments
                ),
                outbox_counts AS (
                    SELECT count(*) FILTER (WHERE published_at IS NULL) AS unpublished,
                           count(*) FILTER (WHERE published_at IS NULL AND failure_count > 0) AS deferred
                    FROM payment_outbox
                )
                SELECT * FROM payment_counts CROSS JOIN outbox_counts
                """, (rs, row) -> new PaymentOperationsSummary(
                rs.getLong("pending"), rs.getLong("completed"), rs.getLong("rejected"),
                rs.getLong("stale"), rs.getLong("unpublished"), rs.getLong("deferred"),
                rs.getLong("oldest_pending")));
    }
}
