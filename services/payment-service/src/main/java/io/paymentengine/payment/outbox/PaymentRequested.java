package io.paymentengine.payment.outbox;

import java.time.Instant;
import java.util.UUID;

public record PaymentRequested(
        UUID eventId,
        String eventType,
        int schemaVersion,
        Instant occurredAt,
        UUID paymentId,
        Payload payload
) {
    public record Payload(UUID sourceAccountId, UUID destinationAccountId,
                          String amount, String currency) {
    }
}
