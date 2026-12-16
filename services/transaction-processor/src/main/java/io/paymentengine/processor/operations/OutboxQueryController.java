package io.paymentengine.processor.operations;

import org.springframework.web.bind.annotation.*;
import java.time.Instant;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/operations/outbox")
public class OutboxQueryController {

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
        return service.list(paymentId, state, from, to, page, size);
    }

    @GetMapping("/{eventId}")
    public OutboxEventSnapshot find(@PathVariable UUID eventId) {
        return service.find(eventId);
    }
}
