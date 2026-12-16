package io.paymentengine.payment.messaging;

import io.paymentengine.payment.domain.PaymentStatus;
import java.util.UUID;

public record PaymentOutcome(UUID eventId, UUID paymentId, PaymentStatus status,
                             UUID journalId, String reasonCode) {}
