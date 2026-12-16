package io.paymentengine.payment.operations;

public record PaymentOperationsSummary(long pendingPayments, long completedPayments,
                                       long rejectedPayments, long stalePendingPayments,
                                       long unpublishedEvents, long deferredEvents,
                                       long oldestPendingAgeSeconds) {}
