package io.paymentengine.processor.observability;

import io.opentelemetry.api.OpenTelemetry;
import io.opentelemetry.api.common.Attributes;
import io.opentelemetry.api.trace.Span;
import io.opentelemetry.api.trace.SpanKind;
import io.opentelemetry.api.trace.StatusCode;
import io.opentelemetry.api.trace.Tracer;
import io.opentelemetry.api.trace.propagation.W3CTraceContextPropagator;
import io.opentelemetry.context.Context;
import io.opentelemetry.context.Scope;
import io.opentelemetry.context.propagation.TextMapGetter;
import io.opentelemetry.exporter.otlp.http.trace.OtlpHttpSpanExporter;
import io.opentelemetry.sdk.OpenTelemetrySdk;
import io.opentelemetry.sdk.resources.Resource;
import io.opentelemetry.sdk.trace.SdkTracerProvider;
import io.opentelemetry.sdk.trace.export.BatchSpanProcessor;
import jakarta.annotation.PreDestroy;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.apache.kafka.common.header.Headers;

@Component
public class PaymentTracing {
    private static final W3CTraceContextPropagator PROPAGATOR = W3CTraceContextPropagator.getInstance();
    private final SdkTracerProvider provider;
    private final Tracer tracer;

    public PaymentTracing(@Value("${paymentengine.tracing.enabled:false}") boolean enabled,
                          @Value("${spring.application.name}") String service,
                          @Value("${paymentengine.tracing.endpoint:http://localhost:4318/v1/traces}") String endpoint) {
        if (enabled) {
            var exporter = OtlpHttpSpanExporter.builder().setEndpoint(endpoint)
                    .setTimeout(Duration.ofSeconds(5)).build();
            provider = SdkTracerProvider.builder()
                    .setResource(Resource.getDefault().merge(Resource.create(
                            Attributes.builder().put("service.name", service).build())))
                    .addSpanProcessor(BatchSpanProcessor.builder(exporter)
                            .setMaxQueueSize(1024).setMaxExportBatchSize(128)
                            .setScheduleDelay(Duration.ofSeconds(1)).build())
                    .build();
            tracer = OpenTelemetrySdk.builder().setTracerProvider(provider).build()
                    .getTracer("payment-engine");
        } else {
            provider = null;
            tracer = OpenTelemetry.noop().getTracer("payment-engine");
        }
    }

    public boolean enabled() { return provider != null; }

    public static String currentTraceparent() {
        Map<String, String> carrier = new HashMap<>();
        PROPAGATOR.inject(Context.current(), carrier, Map::put);
        return carrier.get("traceparent");
    }

    public static String traceparent(Headers headers) {
        var header = headers.lastHeader("traceparent");
        return header == null || header.value() == null || header.value().length != 55
                ? null : new String(header.value(), StandardCharsets.US_ASCII);
    }

    public ActiveSpan start(String name, SpanKind kind, String parent) {
        Context context = PROPAGATOR.extract(Context.root(), parent, new TextMapGetter<String>() {
            public Iterable<String> keys(String carrier) { return List.of("traceparent"); }
            public String get(String carrier, String key) {
                return "traceparent".equals(key) ? carrier : null;
            }
        });
        Span span = tracer.spanBuilder(name).setSpanKind(kind).setParent(context).startSpan();
        return new ActiveSpan(span, span.makeCurrent());
    }

    public void run(String name, SpanKind kind, String parent, Runnable operation) {
        try (var active = start(name, kind, parent)) {
            try {
                operation.run();
            } catch (RuntimeException | Error ex) {
                active.fail();
                throw ex;
            }
        }
    }

    @PreDestroy
    public void shutdown() {
        if (provider != null) provider.close();
    }

    public record ActiveSpan(Span span, Scope scope) implements AutoCloseable {
        public void fail() { span.setStatus(StatusCode.ERROR); }
        public void close() {
            try { scope.close(); } finally { span.end(); }
        }
    }
}
