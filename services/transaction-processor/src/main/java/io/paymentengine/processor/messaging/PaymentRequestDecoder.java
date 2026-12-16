package io.paymentengine.processor.messaging;

import io.paymentengine.processor.domain.PaymentInstruction;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
import java.util.regex.Pattern;

@Component
public class PaymentRequestDecoder {

    private static final Pattern MONEY = Pattern.compile("(?:0|[1-9][0-9]{0,16})(?:\\.[0-9]{1,2})?");
    private final JsonMapper mapper;

    public PaymentRequestDecoder(JsonMapper mapper) {
        this.mapper = mapper;
    }

    public PaymentInstruction decode(String key, String json) {
        try {
            JsonNode root = mapper.readTree(json);
            uuid(root, "eventId");
            if (!"PaymentRequested".equals(text(root, "eventType"))
                    || !root.path("schemaVersion").isIntegralNumber()
                    || !root.path("schemaVersion").asText().equals("1")) {
                throw new IllegalArgumentException("Unsupported event contract");
            }
            Instant.parse(text(root, "occurredAt"));
            UUID paymentId = uuid(root, "paymentId");
            JsonNode payload = root.path("payload");
            UUID source = uuid(payload, "sourceAccountId");
            if (!source.toString().equals(key)) {
                throw new IllegalArgumentException("Unexpected partition key");
            }
            String amount = text(payload, "amount");
            if (!MONEY.matcher(amount).matches()) {
                throw new IllegalArgumentException("Invalid decimal string");
            }
            return new PaymentInstruction(paymentId, source, uuid(payload, "destinationAccountId"),
                    new BigDecimal(amount), text(payload, "currency"));
        } catch (RuntimeException ex) {
            throw new InvalidPaymentEventException("Invalid PaymentRequested v1 event", ex);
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
