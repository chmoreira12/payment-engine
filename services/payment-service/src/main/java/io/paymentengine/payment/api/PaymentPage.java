package io.paymentengine.payment.api;

import org.springframework.data.domain.Page;
import io.paymentengine.payment.domain.Payment;
import java.util.List;

public record PaymentPage(List<PaymentResponse> items, int page, int size,
                          long totalElements, int totalPages) {
    static PaymentPage from(Page<Payment> result) {
        return new PaymentPage(result.getContent().stream().map(PaymentResponse::from).toList(),
                result.getNumber(), result.getSize(), result.getTotalElements(), result.getTotalPages());
    }
}
