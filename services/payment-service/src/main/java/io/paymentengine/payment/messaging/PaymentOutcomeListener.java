package io.paymentengine.payment.messaging;

import io.paymentengine.payment.observability.PaymentTracing;
import io.opentelemetry.api.trace.SpanKind;

import io.paymentengine.payment.application.PaymentOutcomeService;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

@Component
public class PaymentOutcomeListener {

    private final PaymentTracing tracing;
    private final OutcomeDecoder decoder;
    private final PaymentOutcomeService service;

    public PaymentOutcomeListener(OutcomeDecoder decoder, PaymentOutcomeService service, PaymentTracing tracing) {
        this.decoder = decoder;
        this.tracing = tracing;
        this.service = service;
    }

    @KafkaListener(topics = "payments.outcomes.v1", autoStartup = "${payment.messaging.enabled:true}")
    public void receive(ConsumerRecord<String, String> record) {
        tracing.run("payment.outcome.apply", SpanKind.CONSUMER, PaymentTracing.traceparent(record.headers()),
                () -> service.apply(decoder.decode(record.key(), record.value())));
    }
}
