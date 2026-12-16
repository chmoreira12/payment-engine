package io.paymentengine.processor.query;

import java.util.UUID;

public record AccountSnapshot(UUID id, String name, boolean active, String currency, String balance) {}
