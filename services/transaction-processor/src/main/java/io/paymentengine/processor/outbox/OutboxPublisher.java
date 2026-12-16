package io.paymentengine.processor.outbox;

@FunctionalInterface
public interface OutboxPublisher {
    void publish(OutboxEvent event);
}
