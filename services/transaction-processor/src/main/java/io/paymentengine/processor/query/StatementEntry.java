package io.paymentengine.processor.query;

import java.time.Instant;
import java.util.UUID;

public record StatementEntry(UUID journalId, UUID paymentId, String kind, String direction,
                             UUID counterpartyAccountId, String amount, String currency, Instant createdAt) {}
