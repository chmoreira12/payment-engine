package io.paymentengine.payment.operations;

import org.springframework.web.bind.annotation.*;
import java.time.Instant;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/operations/outbox")
public class OutboxQueryController {

    // Must use the same caller scope as payment intake and history until authentication is added.
    private static final String DEMO_SCOPE = "local-demo";
    private final OutboxQueryService service;

    public OutboxQueryController(OutboxQueryService service) {
        this.service = service;
    }

    @GetMapping
    public OutboxEventPage list(@RequestParam(required = false) UUID paymentId,
                                @RequestParam(required = false) OutboxEventSnapshot.PublicationState state,
                                @RequestParam(required = false) Instant from,
                                @RequestParam(required = false) Instant to,
                                @RequestParam(defaultValue = "0") int page,
                                @RequestParam(defaultValue = "20") int size) {
        return service.list(DEMO_SCOPE, paymentId, state, from, to, page, size);
    }

    @GetMapping("/{eventId}")
    public OutboxEventSnapshot find(@PathVariable UUID eventId) {
        return service.find(DEMO_SCOPE, eventId);
    }
}
