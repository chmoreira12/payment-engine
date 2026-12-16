package io.paymentengine.payment.messaging;

import io.paymentengine.payment.domain.PaymentStatus;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.time.Instant;
import java.util.Set;
import java.util.UUID;

@Component
public class OutcomeDecoder {

    private static final Set<String> REASONS = Set.of("ACCOUNT_NOT_FOUND", "ACCOUNT_INACTIVE",
            "CURRENCY_MISMATCH", "INSUFFICIENT_FUNDS", "BALANCE_LIMIT_EXCEEDED", "ACCOUNT_NOT_ELIGIBLE");
    private final JsonMapper mapper;

    public OutcomeDecoder(JsonMapper mapper) {
        this.mapper = mapper;
    }

    public PaymentOutcome decode(String key, String json) {
        try {
            JsonNode root = mapper.readTree(json);
            UUID eventId = uuid(root, "eventId");
            UUID paymentId = uuid(root, "paymentId");
            if (!paymentId.toString().equals(key)
                    || !root.path("schemaVersion").isIntegralNumber()
                    || !"1".equals(root.path("schemaVersion").asText())) {
                throw new IllegalArgumentException("Invalid key or schema version");
            }
            Instant.parse(text(root, "occurredAt"));
            JsonNode payload = root.path("payload");
            return switch (text(root, "eventType")) {
                case "PaymentCompleted" -> {
                    if (payload.has("reasonCode")) {
                        throw new IllegalArgumentException("Unexpected reasonCode");
                    }
                    yield new PaymentOutcome(eventId, paymentId, PaymentStatus.COMPLETED,
                            uuid(payload, "journalId"), null);
                }
                case "PaymentRejected" -> {
                    String reason = text(payload, "reasonCode");
                    if (!REASONS.contains(reason) || payload.has("journalId")) {
                        throw new IllegalArgumentException("Invalid rejection payload");
                    }
                    yield new PaymentOutcome(eventId, paymentId, PaymentStatus.REJECTED, null, reason);
                }
                default -> throw new IllegalArgumentException("Unsupported outcome type");
            };
        } catch (RuntimeException ex) {
            throw new InvalidOutcomeException("Invalid payment outcome v1", ex);
        }
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node.path(field);
        if (!value.isTextual()) {
            throw new IllegalArgumentException("Expected string field " + field);
        }
        return value.asText();
    }

    private static UUID uuid(JsonNode node, String field) {
        String value = text(node, field);
        UUID id = UUID.fromString(value);
        if (!id.toString().equalsIgnoreCase(value)) {
            throw new IllegalArgumentException("Invalid UUID");
        }
        return id;
    }
}
