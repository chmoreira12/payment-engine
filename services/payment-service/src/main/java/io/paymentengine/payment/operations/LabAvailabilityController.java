package io.paymentengine.payment.operations;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Explicit opt-in for the local console experiment. This is not an infrastructure
 * control endpoint or a replacement for authorization of the ordinary payment API.
 */
@RestController
public class LabAvailabilityController {

    private final boolean enabled;

    public LabAvailabilityController(@Value("${payment.lab.enabled:false}") boolean enabled) {
        this.enabled = enabled;
    }

    @GetMapping("/api/v1/operations/lab/availability")
    public Availability availability() {
        return new Availability(enabled);
    }

    public record Availability(boolean enabled) {}
}
