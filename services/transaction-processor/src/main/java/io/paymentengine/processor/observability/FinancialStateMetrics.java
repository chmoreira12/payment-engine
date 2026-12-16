package io.paymentengine.processor.observability;

import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.binder.MeterBinder;
import io.paymentengine.processor.reconciliation.LedgerReconciliationService;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.time.Duration;
import java.util.Map;

/**
 * Read-only database snapshots, not process-local counters.
 * Cache across gauge reads to avoid a database query per series.
 * An unavailable snapshot is NaN, never a fabricated zero.
 */
@Component
@ConditionalOnProperty(name = "paymentengine.metrics.enabled", havingValue = "true")
public class FinancialStateMetrics implements MeterBinder {
    private static final long CACHE_NANOS = Duration.ofSeconds(10).toNanos();
    private final JdbcTemplate jdbc;
    private Map<String, Double> snapshot = Map.of();
    private long sampledAt;
    private boolean sampled;

    public FinancialStateMetrics(DataSource dataSource) {
        jdbc = new JdbcTemplate(dataSource);
        jdbc.setQueryTimeout(3);
    }

    @Override
    public void bindTo(MeterRegistry registry) {
        gauge(registry, "payment.engine.processed", "Current durable processor payment count", "status", "completed", "completed");
        gauge(registry, "payment.engine.processed", "Current durable processor payment count", "status", "rejected", "rejected");
        gauge(registry, "payment.engine.outbox.unpublished", "Unpublished outcome outbox rows", "unpublished");
        gauge(registry, "payment.engine.outbox.deferred", "Unpublished outcome outbox rows with prior failures", "deferred");
        gauge(registry, "payment.engine.ledger.consistent", "Ledger reconciliation result (1 consistent, 0 inconsistent)", "consistent");
        gauge(registry, "payment.engine.ledger.balance.mismatches", "Ledger account balance mismatch count", "mismatches");
        gauge(registry, "payment.engine.ledger.inconsistent.payments", "Ledger inconsistent payment count", "inconsistent");
        gauge(registry, "payment.engine.snapshot.available", "Database snapshot available (1 yes, 0 no)", "available");
    }

    private void gauge(MeterRegistry registry, String name, String description, String key) {
        Gauge.builder(name, this, metrics -> metrics.value(key)).description(description).register(registry);
    }

    private void gauge(MeterRegistry registry, String name, String description,
                       String tag, String tagValue, String key) {
        Gauge.builder(name, this, metrics -> metrics.value(key))
                .description(description).tag(tag, tagValue).register(registry);
    }

    private synchronized double value(String key) {
        if (!sampled || System.nanoTime() - sampledAt >= CACHE_NANOS) {
            try {
                snapshot = read();
            } catch (org.springframework.dao.DataAccessException unavailable) {
                snapshot = Map.of();
            }
            sampledAt = System.nanoTime();
            sampled = true;
        }
        if ("available".equals(key)) {
            return snapshot.isEmpty() ? 0 : 1;
        }
        return snapshot.getOrDefault(key, Double.NaN);
    }

    private Map<String, Double> read() {
        var counts = jdbc.queryForObject("""
                SELECT (SELECT count(*) FROM processed_payments WHERE status = 'COMPLETED') AS completed,
                       (SELECT count(*) FROM processed_payments WHERE status = 'REJECTED') AS rejected,
                       count(*) FILTER (WHERE published_at IS NULL) AS unpublished,
                       count(*) FILTER (WHERE published_at IS NULL AND failure_count > 0) AS deferred
                FROM outcome_outbox
                """, (rs, row) -> Map.of("completed", (double) rs.getLong("completed"),
                "rejected", (double) rs.getLong("rejected"),
                "unpublished", (double) rs.getLong("unpublished"),
                "deferred", (double) rs.getLong("deferred")));
        var reconciliation = new LedgerReconciliationService(jdbc).inspect();
        var result = new java.util.HashMap<>(counts);
        result.put("consistent", reconciliation.consistent() ? 1.0 : 0.0);
        result.put("mismatches", (double) reconciliation.balanceMismatchCount());
        result.put("inconsistent", (double) reconciliation.inconsistentPaymentCount());
        return Map.copyOf(result);
    }
}
