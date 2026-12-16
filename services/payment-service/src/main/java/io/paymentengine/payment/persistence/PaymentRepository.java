package io.paymentengine.payment.persistence;

import io.paymentengine.payment.domain.Payment;
import org.springframework.data.repository.Repository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import java.util.Optional;
import java.util.UUID;

public interface PaymentRepository extends Repository<Payment, UUID>, JpaSpecificationExecutor<Payment> {

    Optional<Payment> findByIdAndCallerScope(UUID id, String callerScope);

    Optional<Payment> findByCallerScopeAndIdempotencyKey(String callerScope, String idempotencyKey);
}
