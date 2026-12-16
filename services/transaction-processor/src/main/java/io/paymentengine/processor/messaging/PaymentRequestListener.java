package io.paymentengine.processor.messaging;

import io.paymentengine.processor.observability.PaymentTracing;
import io.opentelemetry.api.trace.SpanKind;

import io.paymentengine.processor.application.TransactionProcessingService;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

@Component
public class PaymentRequestListener {

    private final PaymentTracing tracing;
    private final PaymentRequestDecoder decoder;
    private final TransactionProcessingService processor;

    public PaymentRequestListener(PaymentRequestDecoder decoder, TransactionProcessingService processor, PaymentTracing tracing) {
        this.decoder = decoder;
        this.tracing = tracing;
        this.processor = processor;
    }

    @KafkaListener(topics = "payments.requested.v1",
            autoStartup = "${processor.messaging.enabled:true}")
    public void receive(ConsumerRecord<String, String> record) {
        // The transaction on the separate service bean commits before this method returns.
        // A processing exception must propagate to the container, not acknowledge the record.
        tracing.run("ledger.process", SpanKind.CONSUMER, PaymentTracing.traceparent(record.headers()),
                () -> processor.process(decoder.decode(record.key(), record.value())));
    }
}
