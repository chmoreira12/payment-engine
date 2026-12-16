package io.paymentengine.processor.reconciliation;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class LedgerReconciliationController {

    private final LedgerReconciliationService service;

    public LedgerReconciliationController(LedgerReconciliationService service) {
        this.service = service;
    }

    @GetMapping("/api/v1/operations/ledger/reconciliation")
    public LedgerReconciliation inspect() {
        return service.inspect();
    }
}
