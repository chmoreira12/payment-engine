package io.paymentengine.payment.outbox;

public class OutboxPublishException extends RuntimeException {

    public OutboxPublishException(Throwable cause) {
        super("Kafka acknowledgement was not confirmed", cause);
    }
}
