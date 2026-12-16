package io.paymentengine.payment.messaging;

import io.paymentengine.payment.application.PaymentOutcomeService;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

@Component
public class PaymentOutcomeListener {

    private final OutcomeDecoder decoder;
    private final PaymentOutcomeService service;

    public PaymentOutcomeListener(OutcomeDecoder decoder, PaymentOutcomeService service) {
        this.decoder = decoder;
        this.service = service;
    }

    @KafkaListener(topics = "payments.outcomes.v1", autoStartup = "${payment.messaging.enabled:true}")
    public void receive(ConsumerRecord<String, String> record) {
        service.apply(decoder.decode(record.key(), record.value()));
    }
}
