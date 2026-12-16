package io.paymentengine.processor.domain;

public class ConflictingPaymentException extends RuntimeException {
    public ConflictingPaymentException() {
        super("Payment identity was reused with different immutable request fields");
    }
}
