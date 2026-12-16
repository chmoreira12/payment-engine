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
import io.paymentengine.payment.domain.PaymentStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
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
    public Page<Payment> list(String scope, int page, int size, PaymentStatus status,
                              UUID accountId, Instant from, Instant to) {
        if (page < 0 || page > 10000 || size < 1 || size > 100
                || (from != null && to != null && !from.isBefore(to))) {
            throw new PaymentException(INVALID_REQUEST, "Invalid page, size or date range");
        }
        Specification<Payment> filter = (root, query, cb) -> {
            var predicates = new java.util.ArrayList<jakarta.persistence.criteria.Predicate>();
            predicates.add(cb.equal(root.get("callerScope"), scope));
            if (status != null) predicates.add(cb.equal(root.get("status"), status));
            if (accountId != null) predicates.add(cb.or(cb.equal(root.get("sourceAccountId"), accountId),
                    cb.equal(root.get("destinationAccountId"), accountId)));
            if (from != null) predicates.add(cb.greaterThanOrEqualTo(root.<Instant>get("createdAt"), from));
            if (to != null) predicates.add(cb.lessThan(root.<Instant>get("createdAt"), to));
            return cb.and(predicates.toArray(jakarta.persistence.criteria.Predicate[]::new));
        };
        return payments.findAll(filter, PageRequest.of(page, size,
                Sort.by(Sort.Direction.DESC, "createdAt", "id")));
    }

    @Transactional(readOnly = true)
    public Payment find(String scope, UUID id) {
        return payments.findByIdAndCallerScope(id, scope)
                .orElseThrow(() -> new PaymentException(NOT_FOUND, "Payment not found"));
    }
}
