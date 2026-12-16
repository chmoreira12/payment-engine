package io.paymentengine.acceptance;

import io.paymentengine.processor.TransactionProcessorApplication;
import io.paymentengine.processor.messaging.PaymentRequestDecoder;
import io.paymentengine.processor.messaging.PaymentRequestListener;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.annotation.KafkaListener;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;

// Test classpath only; not component-scanned or packaged in the application JAR.
@Configuration(proxyBeanMethods = false)
public class CommitWindowHarness {

    public static void main(String[] args) {
        new SpringApplicationBuilder(TransactionProcessorApplication.class, CommitWindowHarness.class)
                .run(args);
    }

    @Bean
    WindowListener windowListener(PaymentRequestListener delegate, PaymentRequestDecoder decoder,
                                  @Value("${acceptance.payment-id}") UUID paymentId,
                                  @Value("${acceptance.marker}") String marker,
                                  @Value("${acceptance.crash}") boolean crash) {
        return new WindowListener(delegate, decoder, paymentId, Path.of(marker), crash);
    }

    static final class WindowListener {
        private final PaymentRequestListener delegate;
        private final PaymentRequestDecoder decoder;
        private final UUID paymentId;
        private final Path marker;
        private final boolean crash;

        WindowListener(PaymentRequestListener delegate, PaymentRequestDecoder decoder,
                       UUID paymentId, Path marker, boolean crash) {
            this.delegate = delegate;
            this.decoder = decoder;
            this.paymentId = paymentId;
            this.marker = marker;
            this.crash = crash;
        }

        @KafkaListener(id = "acceptance-commit-window", groupId = "transaction-processor-v1",
                topics = "payments.requested.v1")
        public void receive(ConsumerRecord<String, String> record) throws IOException {
            var instruction = decoder.decode(record.key(), record.value());
            // The real listener returns only after the proxied ledger transaction commits.
            delegate.receive(record);
            if (!paymentId.equals(instruction.paymentId())) {
                return;
            }
            Files.writeString(marker, record.topic() + ":" + record.partition() + ":" + record.offset());
            if (crash) {
                // No graceful shutdown and no return to the Kafka listener container.
                Runtime.getRuntime().halt(73);
            }
        }
    }
}
