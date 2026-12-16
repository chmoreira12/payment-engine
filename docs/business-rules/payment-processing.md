# Payment processing rules

Status: MVP rules implemented; see the development checkpoint for actual test evidence.

## Domain

A payment moves a positive BRL amount between two distinct, pre-seeded fictional accounts. No fees, overdraft, partial settlement, foreign exchange, refunds or external settlement in the MVP.

- Monetary values use Java BigDecimal and PostgreSQL NUMERIC(19,2), never floating point. Accept amounts as decimal strings on the public API, with at most two fractional digits and bounded precision; reject rather than silently round.
- Source and destination must exist and be active. Currency must be BRL. Source and destination must differ.
- Customer available balance must not become negative. Initial balances must be represented by balanced opening journal postings. The fictional funding clearing account has a signed contra balance and is ineligible for customer payment transfers. See [ledger design](../architecture/financial-ledger.md).
- Every successful payment creates a balanced pair of immutable journal entries with the same payment ID. Total debits equal total credits. Account balance changes and journal entries commit atomically.
- A rejected payment never creates financial postings. A repeated payment never creates another pair.

## Lifecycle

| Status | Meaning |
| --- | --- |
| PENDING | Intent durably accepted; definitive outcome not yet projected |
| COMPLETED | Ledger committed successful postings |
| REJECTED | Processor durably recorded a business rejection without postings |

Only PENDING -> COMPLETED or PENDING -> REJECTED are allowed. Terminal states are immutable. Technical failure is operational information, not a business rejection; unresolved cases stay pending until reconciled. The ledger is authoritative for financial effects; the API status is eventually consistent.

## Request idempotency

A caller-scoped Idempotency-Key is mandatory for creation. Use the authenticated JWT subject as the caller scope. Persist the key, canonical request fingerprint and payment ID with a uniqueness constraint in the same transaction as payment and outbox. Concurrent submissions with the same key and payload resolve to the same payment ID; reuse with different payload returns HTTP 409. The key is not a substitute for the internal payment UUID.

Invalid syntax and invalid amounts return HTTP 400. Valid submissions return HTTP 202 with a payment ID and status location. Business rejection after asynchronous validation appears in the payment status, not as retroactive HTTP failure.

## Processing

Transaction Processor uses a durable unique payment record. Inside one database transaction, claim the payment identity, lock both accounts in deterministic order, verify funds, write balanced postings, update balances and persist the outcome outbox. Business rejections record a durable result and an outcome event. On technical failure roll back and retry; duplicate delivery observes the committed result and has no additional monetary effect. Compare immutable request fields if an existing payment ID is delivered with conflicting content; quarantine the inconsistency.

## Acceptance scenarios

| Scenario | Expected result |
| --- | --- |
| Transfer BRL 500.00 from balance 1000.00 | Source decreases and destination increases by 500.00 |
| Same request submitted 100 times with one key | One payment ID and one journal pair |
| One event delivered repeatedly | One financial effect |
| 100 distinct concurrent payments of BRL 100.00 against balance 1000.00 | Exactly 10 complete and 90 reject, assuming no other funds or faults |
| Database failure before transaction commit | No partial postings; retry can complete |
| Crash after commit before Kafka offset acknowledgement | Redelivery does not post again |
| Broker unavailable after intent commit | Pending intent preserved; relay publishes on recovery |
| Invalid event contract | Operational quarantine/DLT, with no ledger posting |
| Duplicate terminal outcome | No state regression or extra posting |

Demo workloads must be bounded, isolated from each other or reset explicitly, and use fictional identifiers. Failure-injection controls must be disabled outside the demo profile.
