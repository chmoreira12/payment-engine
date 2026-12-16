package io.paymentengine.processor.domain;

import java.util.UUID;

public record ProcessingResult(UUID paymentId, Status status, UUID journalId, Reason reason) {
    public enum Status { COMPLETED, REJECTED }
    public enum Reason {
        ACCOUNT_NOT_FOUND, ACCOUNT_INACTIVE, CURRENCY_MISMATCH, INSUFFICIENT_FUNDS,
        BALANCE_LIMIT_EXCEEDED, ACCOUNT_NOT_ELIGIBLE
    }

    public static ProcessingResult completed(UUID paymentId, UUID journalId) {
        return new ProcessingResult(paymentId, Status.COMPLETED, journalId, null);
    }

    public static ProcessingResult rejected(UUID paymentId, Reason reason) {
        return new ProcessingResult(paymentId, Status.REJECTED, null, reason);
    }
}
