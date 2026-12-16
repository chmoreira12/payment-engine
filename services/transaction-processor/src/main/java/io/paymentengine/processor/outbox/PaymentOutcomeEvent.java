package io.paymentengine.processor.outbox;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

public record PaymentOutcomeEvent(UUID eventId, String eventType, int schemaVersion,
                                  Instant occurredAt, UUID paymentId, Map<String, String> payload) {}
