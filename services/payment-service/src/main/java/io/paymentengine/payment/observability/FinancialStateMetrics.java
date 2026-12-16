package io.paymentengine.payment.observability;

import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.binder.MeterBinder;
import io.paymentengine.payment.operations.PaymentOperationsService;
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
        gauge(registry, "payment.engine.payments", "Current durable payment projection count", "status", "pending", "pending");
        gauge(registry, "payment.engine.payments", "Current durable payment projection count", "status", "completed", "completed");
        gauge(registry, "payment.engine.payments", "Current durable payment projection count", "status", "rejected", "rejected");
        gauge(registry, "payment.engine.pending.stale", "Pending payments older than 60 seconds", "stale");
        gauge(registry, "payment.engine.pending.oldest.seconds", "Age of oldest pending payment in seconds", "oldest");
        gauge(registry, "payment.engine.outbox.unpublished", "Unpublished request outbox rows", "unpublished");
        gauge(registry, "payment.engine.outbox.deferred", "Unpublished request outbox rows with prior failures", "deferred");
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
        var summary = new PaymentOperationsService(jdbc).inspect();
        return Map.of("pending", (double) summary.pendingPayments(),
                "completed", (double) summary.completedPayments(),
                "rejected", (double) summary.rejectedPayments(),
                "stale", (double) summary.stalePendingPayments(),
                "oldest", (double) summary.oldestPendingAgeSeconds(),
                "unpublished", (double) summary.unpublishedEvents(),
                "deferred", (double) summary.deferredEvents());
    }
}
