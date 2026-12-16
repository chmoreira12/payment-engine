package io.paymentengine.processor.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.UUID;

public record PaymentInstruction(UUID paymentId, UUID sourceAccountId, UUID destinationAccountId,
                                 BigDecimal amount, String currency) {

    public static final BigDecimal MAX_AMOUNT = new BigDecimal("99999999999999999.99");

    public PaymentInstruction {
        if (paymentId == null || sourceAccountId == null || destinationAccountId == null
                || sourceAccountId.equals(destinationAccountId)) {
            throw new IllegalArgumentException("Payment and distinct account IDs are required");
        }
        if (amount == null || amount.signum() <= 0 || amount.scale() > 2
                || amount.compareTo(MAX_AMOUNT) > 0) {
            throw new IllegalArgumentException("Invalid payment amount");
        }
        if (!"BRL".equals(currency)) {
            throw new IllegalArgumentException("Unsupported currency");
        }
        amount = amount.setScale(2, RoundingMode.UNNECESSARY);
    }
}
