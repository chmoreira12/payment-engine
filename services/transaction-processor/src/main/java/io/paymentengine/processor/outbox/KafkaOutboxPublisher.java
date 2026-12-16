package io.paymentengine.processor.outbox;

import io.paymentengine.processor.observability.PaymentTracing;
import io.opentelemetry.api.trace.SpanKind;
import org.apache.kafka.clients.producer.ProducerRecord;
import java.nio.charset.StandardCharsets;

import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Component;

import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

@Component
public class KafkaOutboxPublisher implements OutboxPublisher {

    private final KafkaTemplate<String, String> kafka;

    private final PaymentTracing tracing;

    public KafkaOutboxPublisher(KafkaTemplate<String, String> kafka, PaymentTracing tracing) {
        this.kafka = kafka;
        this.tracing = tracing;
    }

    @Override
    public void publish(OutboxEvent event) {
        tracing.run("outbox.publish", SpanKind.PRODUCER, event.traceparent(), () -> send(event));
    }

    private void send(OutboxEvent event) {
        try {
            var record = new ProducerRecord<String, String>(event.topic(), event.key(), event.payload());
            String parent = PaymentTracing.currentTraceparent();
            if (parent != null) record.headers().add("traceparent", parent.getBytes(StandardCharsets.US_ASCII));
            kafka.send(record).get(12, TimeUnit.SECONDS);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Outbox publication interrupted", ex);
        } catch (ExecutionException | TimeoutException | RuntimeException ex) {
            throw new OutboxPublishException(ex);
        }
    }
}
