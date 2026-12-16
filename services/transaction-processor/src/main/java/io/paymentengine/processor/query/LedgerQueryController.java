package io.paymentengine.processor.query;

import org.springframework.web.bind.annotation.*;
import java.time.Instant;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/accounts")
public class LedgerQueryController {

    private final LedgerQueryService service;

    public LedgerQueryController(LedgerQueryService service) {
        this.service = service;
    }

    @GetMapping
    public QueryPage<AccountSnapshot> accounts(@RequestParam(defaultValue = "0") int page,
                                               @RequestParam(defaultValue = "20") int size) {
        return service.accounts(page, size);
    }

    @GetMapping("/{id}")
    public AccountSnapshot account(@PathVariable UUID id) {
        return service.account(id);
    }

    @GetMapping("/{id}/statement")
    public QueryPage<StatementEntry> statement(@PathVariable UUID id,
                                               @RequestParam(defaultValue = "0") int page,
                                               @RequestParam(defaultValue = "20") int size,
                                               @RequestParam(required = false) Instant from,
                                               @RequestParam(required = false) Instant to,
                                               @RequestParam(required = false) LedgerQueryService.Direction direction) {
        return service.statement(id, page, size, from, to, direction);
    }
}
