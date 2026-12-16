package io.paymentengine.payment.messaging;

public class InvalidOutcomeException extends RuntimeException {
    public InvalidOutcomeException(String message) { super(message); }
    public InvalidOutcomeException(String message, Throwable cause) { super(message, cause); }
}
