package io.paymentengine.payment.application;

import io.paymentengine.payment.domain.Payment;
import io.paymentengine.payment.domain.PaymentCommand;
import io.paymentengine.payment.domain.PaymentException;
import io.paymentengine.payment.outbox.PaymentOutboxRepository;
import io.paymentengine.payment.outbox.PaymentRequested;
import io.paymentengine.payment.persistence.PaymentInsertRepository;
import io.paymentengine.payment.persistence.PaymentRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

import static io.paymentengine.payment.domain.PaymentException.Reason.*;

@Service
public class PaymentService {

    private final PaymentRepository payments;
    private final PaymentInsertRepository inserts;
    private final PaymentOutboxRepository outbox;

    public PaymentService(PaymentRepository payments, PaymentInsertRepository inserts,
                          PaymentOutboxRepository outbox) {
        this.payments = payments;
        this.inserts = inserts;
        this.outbox = outbox;
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Payment submit(String scope, String key, PaymentCommand command) {
        if (key == null || !key.matches("[A-Za-z0-9._:-]{1,128}")) {
            throw new PaymentException(INVALID_REQUEST, "Invalid Idempotency-Key");
        }
        UUID id = UUID.randomUUID();
        Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        String fingerprint = command.fingerprint();

        if (inserts.insertIfAbsent(id, scope, key, fingerprint, command, now)) {
            outbox.append(new PaymentRequested(
                    UUID.randomUUID(), "PaymentRequested", 1, now, id,
                    new PaymentRequested.Payload(command.sourceAccountId(),
                            command.destinationAccountId(), command.amount().toPlainString(),
                            command.currency())));
        }

        // At READ COMMITTED this separate query sees a concurrent winner after
        // PostgreSQL resolves the unique-key conflict in the INSERT.
        Payment payment = payments.findByCallerScopeAndIdempotencyKey(scope, key)
                .orElseThrow(() -> new IllegalStateException("Payment missing after insert"));
        if (!payment.getRequestFingerprint().equals(fingerprint)) {
            throw new PaymentException(IDEMPOTENCY_CONFLICT,
                    "Idempotency-Key was already used with a different request");
        }
        return payment;
    }

    @Transactional(readOnly = true)
    public Payment find(String scope, UUID id) {
        return payments.findByIdAndCallerScope(id, scope)
                .orElseThrow(() -> new PaymentException(NOT_FOUND, "Payment not found"));
    }
}
