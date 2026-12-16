package io.paymentengine.payment.outbox;

@FunctionalInterface
public interface OutboxPublisher {
    void publish(OutboxEvent event);
}
