package io.paymentengine.payment.api;

import io.paymentengine.payment.application.PaymentService;
import io.paymentengine.payment.domain.PaymentCommand;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/payments")
public class PaymentController {

    // A fixed local demo scope until real authentication is introduced.
    private static final String DEMO_SCOPE = "local-demo";
    private final PaymentService service;

    public PaymentController(PaymentService service) {
        this.service = service;
    }

    @PostMapping
    public ResponseEntity<PaymentResponse> create(
            @RequestHeader("Idempotency-Key") String key,
            @Valid @RequestBody CreatePaymentRequest request) {
        var command = PaymentCommand.from(request.sourceAccountId(), request.destinationAccountId(),
                request.amount(), request.currency());
        var payment = service.submit(DEMO_SCOPE, key, command);
        return ResponseEntity.accepted()
                .location(URI.create("/api/v1/payments/" + payment.getId()))
                .body(PaymentResponse.from(payment));
    }

    @GetMapping("/{id}")
    public PaymentResponse find(@PathVariable UUID id) {
        return PaymentResponse.from(service.find(DEMO_SCOPE, id));
    }
}
