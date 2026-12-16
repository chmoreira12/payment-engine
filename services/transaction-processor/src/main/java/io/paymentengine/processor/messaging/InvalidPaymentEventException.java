package io.paymentengine.processor.messaging;

public class InvalidPaymentEventException extends RuntimeException {
    public InvalidPaymentEventException(String message, Throwable cause) {
        super(message, cause);
    }
}
