package io.paymentengine.payment.outbox;

import java.util.UUID;

public record OutboxEvent(UUID eventId, String topic, String key, String payload, String traceparent) {
    public OutboxEvent(UUID eventId, String topic, String key, String payload) {
        this(eventId, topic, key, payload, null);
    }
}
