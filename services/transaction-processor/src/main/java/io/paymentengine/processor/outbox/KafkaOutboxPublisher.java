package io.paymentengine.processor.outbox;

import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Component;

import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

@Component
public class KafkaOutboxPublisher implements OutboxPublisher {

    private final KafkaTemplate<String, String> kafka;

    public KafkaOutboxPublisher(KafkaTemplate<String, String> kafka) {
        this.kafka = kafka;
    }

    @Override
    public void publish(OutboxEvent event) {
        try {
            kafka.send(event.topic(), event.key(), event.payload()).get(12, TimeUnit.SECONDS);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Outbox publication interrupted", ex);
        } catch (ExecutionException | TimeoutException | RuntimeException ex) {
            throw new OutboxPublishException(ex);
        }
    }
}
