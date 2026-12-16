package io.paymentengine.processor.operations;

import java.time.Instant;
import java.util.UUID;

public record OutboxEventSnapshot(UUID eventId, UUID paymentId, String eventType, String topic,
                                  String eventKey, Instant createdAt, Instant publishedAt,
                                  long failureCount, Instant nextAttemptAt, PublicationState state) {
    public enum PublicationState { PENDING, RETRY_PENDING, PUBLISHED }
}
