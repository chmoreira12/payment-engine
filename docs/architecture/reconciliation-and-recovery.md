# Reconciliation and recovery

Status: implemented read-only diagnostics and broker recovery acceptance scenario; consult current-state.md for CI results.

## Independent service snapshots

Transaction Processor exposes GET /api/v1/operations/ledger/reconciliation. One PostgreSQL statement provides a consistent MVCC snapshot of accounts, ledger entries, processed payments and the outcome outbox. Compare materialized balances to the signed credit-minus-debit sum of the entries. Check total debits equal total credits, total signed balance is zero, and each processed payment has the expected journal (or no journal on rejection) and outcome record. Return aggregate mismatch counts and exact decimal strings. No repair is performed. A healthy snapshot is not a complete external audit; it does not independently prove the outcome was consumed, validate all event fields or prevent privileged tampering.

Payment Service exposes GET /api/v1/operations/payments/summary: counts by status, pending older than 60 seconds, unpublished events, unpublished events with any previous failure, and oldest pending age in seconds. The threshold is a demo diagnostic, not a settlement SLA. Counts from different services are not an atomic cross-service snapshot. An old intent might be settled in the ledger but not yet projected in the payment service.

All endpoints are unauthenticated and local-only, intended for fictional data. Aggregate queries scan the local dataset; measure performance before expanding the workload. Authorization, bounded detail queries, metrics and alerts remain pending.

## Actual broker interruption acceptance

End-to-End CI uses a fresh disposable stack and completes its normal payment scenario first. Then stop the real Kafka container, submit BRL 50.00 against the remaining BRL 500.00 balance, wait for the request relay to record a failure, and verify pending status, unpublished event, and no ledger effect. Restart the same broker volume, wait for COMPLETED, verify the same event UUID and one journal, and check final balances BRL 450.00 and 550.00. This is not a test of abrupt JVM termination, PostgreSQL outage or multi-broker HA.

## Investigation policy

Never turn DLT or stale status into automatic financial rejection. Inspect the original payment ID, durable processor outcome and journal, and relevant outbox state. If a request has settled, investigate missing outcome delivery; never create a new payment ID to bypass deduplication. If unprocessed, review the failure and original contract before a controlled replay. Invalid/conflicting content requires investigation. No public replay endpoint or automatic repair exists. Future replay must be authorized, auditable and bounded.

## Per-payment investigation

Query the intent via Payment Service GET /api/v1/payments/{paymentId} and the processor via GET /api/v1/operations/ledger/payments/{paymentId}. The latter includes the durable instruction, terminal result, outcome event ID and publication timestamp in one local snapshot. A missing row returns 404; a transport failure or HTTP 5xx is unknown, not absence. These snapshots are taken independently, so recheck after an appropriate interval if the state is changing.

- PENDING + processor 404: not yet observed; inspect request outbox and consumer/DLT before considering a replay.
- PENDING + terminal processor result: the authoritative ledger has decided; inspect the outcome outbox/publication and projection consumer, not a new financial posting.
- Matching terminal results with matching instruction and journal/reason: consistent observed outcome.
- Different terminal results or immutable fields: investigate and quarantine; never overwrite balances or force a status.
- Terminal API + processor 404: investigate, not automatic reversal; recheck service availability and correct environment.

The endpoint is read-only and local-demo only. No replay action has been added. No atomic cross-service snapshot or proof of Kafka delivery from a publication timestamp alone.

## Additional outage acceptance scenarios

End-to-End CI uses a Python process owner to launch both JVMs and ensure cleanup. After the original payment and broker recovery scenarios, kill the processor JVM with SIGKILL before submitting a BRL 25.00 payment; confirm request outbox publication and absent committed processor record while stopped, then restart and assert a single journal and balances of BRL 425.00/575.00. This tests actual process downtime, not a crash precisely between ledger commit and offset acknowledgement.

Next stop payments-db while both services remain up. Submit a new BRL 25.00 payment, expect HTTP 5xx or no response within the bounded timeout, restore the same database volume, verify absence of the attempted key, retry with the same key and assert a single journal and BRL 400.00/600.00 balances. This checks failure before durable intake and safe retry, not a ledger database outage during processing. A timeout alone is not evidence of no commit; the test checks durable state. No production environment may be used for these scenarios.
