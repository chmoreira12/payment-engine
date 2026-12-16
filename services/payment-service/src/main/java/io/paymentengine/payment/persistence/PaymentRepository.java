package io.paymentengine.payment.persistence;

import io.paymentengine.payment.domain.Payment;
import org.springframework.data.repository.Repository;

import java.util.Optional;
import java.util.UUID;

public interface PaymentRepository extends Repository<Payment, UUID> {

    Optional<Payment> findByIdAndCallerScope(UUID id, String callerScope);

    Optional<Payment> findByCallerScopeAndIdempotencyKey(String callerScope, String idempotencyKey);
}
