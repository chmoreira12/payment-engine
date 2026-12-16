package io.paymentengine.processor.reconciliation;

public record LedgerReconciliation(long accountCount, long balanceMismatchCount,
                                   long inconsistentPaymentCount, String totalDebits,
                                   String totalCredits, String totalBalance, boolean consistent) {}
