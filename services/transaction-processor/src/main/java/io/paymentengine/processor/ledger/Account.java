package io.paymentengine.processor.ledger;

import java.math.BigDecimal;
import java.util.UUID;

public record Account(UUID id, Kind kind, boolean active, String currency, BigDecimal balance) {
    public enum Kind { CUSTOMER, CLEARING }
}
