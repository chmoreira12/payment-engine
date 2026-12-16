package io.paymentengine.payment.domain;

public class PaymentException extends RuntimeException {

    public enum Reason { INVALID_REQUEST, IDEMPOTENCY_CONFLICT, NOT_FOUND }

    private final Reason reason;

    public PaymentException(Reason reason, String message) {
        super(message);
        this.reason = reason;
    }

    public Reason getReason() {
        return reason;
    }
}
