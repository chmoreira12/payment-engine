package io.paymentengine.payment.api;

import io.paymentengine.payment.domain.Payment;
import io.paymentengine.payment.domain.PaymentStatus;

import java.time.Instant;
import java.util.UUID;

public record PaymentResponse(UUID id, UUID sourceAccountId, UUID destinationAccountId,
                              String amount, String currency, PaymentStatus status,
                              Instant createdAt, Instant updatedAt, UUID journalId, String reasonCode) {

    static PaymentResponse from(Payment payment) {
        return new PaymentResponse(payment.getId(), payment.getSourceAccountId(),
                payment.getDestinationAccountId(), payment.getAmount().toPlainString(),
                payment.getCurrency(), payment.getStatus(), payment.getCreatedAt(), payment.getUpdatedAt(),
                payment.getJournalId(), payment.getReasonCode());
    }
}
