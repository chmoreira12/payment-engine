# Kafka payment flow

Status: implemented, validation in current-state.md.

The request listener validates the event envelope and source account partition key, invokes the ledger service in its own transaction, and returns only after that transaction commits. Duplicate immutable requests return the original result; conflicting payment identities throw and are quarantined. Outcomes are durably stored with the ledger transaction and published by a separate relay using the same bounded row-lock and acknowledgement strategy as the payment request relay.

Payment Service validates the outcome envelope and payment ID key, locks the intent row, and atomically changes PENDING to COMPLETED or REJECTED, retaining the journal ID or rejection code and stable outcome event ID. Exact duplicate outcomes do not change state or timestamps. Conflicting terminal outcomes and unknown payments are invalid; no transition back to PENDING is allowed.

Each consumer uses record acknowledgement and a DefaultErrorHandler with FixedBackOff(1000, 2): initial attempt plus two retries for retryable failures. Invalid contract/identity exceptions are nonretryable. DeadLetterPublishingRecoverer publishes to the matching .dlt topic and partition, with failed send results causing recovery failure instead of intentionally committing the failed record. DLTs are preprovisioned and are not consumed automatically. A DLT entry does not imply payment rejection or absence of financial effects.

A recovery process must inspect durable ledger and payment state, preserve identities, and distinguish business rejection from technical failure. Production access control, alerts, bounded replay, real broker outage and restart tests are pending. The demo broker is plaintext, one node, not production HA.

End-to-End CI starts both independent JARs and a fresh Compose stack. It exercises HTTP acceptance, eventual completed/rejected outcomes, duplicate request with different event ID, conflicting request and invalid JSON DLT, duplicate terminal outcome and conflicting outcome DLT, and final ledger/payment database counts and balances. It must not run against existing persistent data.
