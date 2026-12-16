package io.paymentengine.processor.reconciliation;

import java.time.Instant;
import java.util.UUID;

public record LedgerPaymentSnapshot(UUID paymentId, UUID sourceAccountId, UUID destinationAccountId,
                                    String amount, String currency, String status,
                                    UUID journalId, String reasonCode, Instant processedAt,
                                    UUID outcomeEventId, Instant outcomePublishedAt) {
}
