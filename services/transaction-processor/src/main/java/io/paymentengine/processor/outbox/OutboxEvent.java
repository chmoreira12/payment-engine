package io.paymentengine.processor.outbox;

import java.util.UUID;

public record OutboxEvent(UUID eventId, String topic, String key, String payload) {
}
