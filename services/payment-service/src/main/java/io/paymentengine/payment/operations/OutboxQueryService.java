package io.paymentengine.payment.operations;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static io.paymentengine.payment.operations.OutboxEventSnapshot.PublicationState;

@Service
@Transactional(readOnly = true)
public class OutboxQueryService {

    private static final String SELECT = """
            SELECT o.event_id, o.payment_id, o.event_type, o.topic, o.event_key,
                   o.created_at, o.published_at, o.failure_count, o.next_attempt_at
            FROM payment_outbox o JOIN payments p ON p.id = o.payment_id
            WHERE p.caller_scope = ?
            """;

    private static final RowMapper<OutboxEventSnapshot> MAPPER = (rs, row) -> {
        Timestamp published = rs.getTimestamp("published_at");
        long failures = rs.getLong("failure_count");
        return new OutboxEventSnapshot(rs.getObject("event_id", UUID.class),
                rs.getObject("payment_id", UUID.class), rs.getString("event_type"),
                rs.getString("topic"), rs.getString("event_key"),
                rs.getTimestamp("created_at").toInstant(),
                published == null ? null : published.toInstant(), failures,
                published == null ? rs.getTimestamp("next_attempt_at").toInstant() : null,
                published != null ? PublicationState.PUBLISHED
                        : failures > 0 ? PublicationState.RETRY_PENDING : PublicationState.PENDING);
    };

    private final JdbcTemplate jdbc;

    public OutboxQueryService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public OutboxEventPage list(String scope, UUID paymentId, PublicationState state,
                                Instant from, Instant to, int page, int size) {
        if (page < 0 || page > 10000 || size < 1 || size > 100
                || (from != null && to != null && !from.isBefore(to))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid page, size or date range");
        }
        var sql = new StringBuilder(SELECT);
        List<Object> args = new ArrayList<>();
        args.add(scope);
        if (paymentId != null) {
            sql.append(" AND o.payment_id = ?");
            args.add(paymentId);
        }
        if (state != null) {
            sql.append(switch (state) {
                case PENDING -> " AND o.published_at IS NULL AND o.failure_count = 0";
                case RETRY_PENDING -> " AND o.published_at IS NULL AND o.failure_count > 0";
                case PUBLISHED -> " AND o.published_at IS NOT NULL";
            });
        }
        if (from != null) {
            sql.append(" AND o.created_at >= ?");
            args.add(Timestamp.from(from));
        }
        if (to != null) {
            sql.append(" AND o.created_at < ?");
            args.add(Timestamp.from(to));
        }
        sql.append(" ORDER BY o.created_at DESC, o.event_id DESC LIMIT ? OFFSET ?");
        args.add(size + 1);
        args.add((long) page * size);
        return OutboxEventPage.from(jdbc.query(sql.toString(), MAPPER, args.toArray()), page, size);
    }

    public OutboxEventSnapshot find(String scope, UUID eventId) {
        return jdbc.query(SELECT + " AND o.event_id = ?", MAPPER, scope, eventId)
                .stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Event not found"));
    }
}
