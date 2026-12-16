package io.paymentengine.processor.reconciliation;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
public class LedgerPaymentQueryController {

    private final LedgerPaymentQueryService service;

    public LedgerPaymentQueryController(LedgerPaymentQueryService service) {
        this.service = service;
    }

    @GetMapping("/api/v1/operations/ledger/payments/{paymentId}")
    public ResponseEntity<LedgerPaymentSnapshot> find(@PathVariable UUID paymentId) {
        return ResponseEntity.of(service.find(paymentId));
    }
}
