# Financial ledger

Status: implemented domain and tests; consult current-state.md for CI results. Kafka integration is implemented; see the checkpoint for validation.

## Accounting model

Customer accounts represent balances with a credit normal convention: stored balance = credits minus debits. A payment debits the source customer account and credits the destination customer account by the same positive BRL amount. A clearing account offsets opening customer funds; its signed balance may be negative, and it is excluded from payment transfers. This is a simplified fictional subledger, not an institution's complete chart of accounts.

The ledger_journal row contains a debit account, a credit account and one amount, making each pair structurally balanced. The ledger_entries view projects two sides. The journal is append-only through ordinary DML (UPDATE/DELETE trigger); database ownership/DDL/TRUNCATE is not a tamper-proof boundary. Customer balances are materialized for fast checks, updated in the same transaction as journal insertion; future reconciliation should compare stored balances to the signed sum of entries. No external database writes are supported.

Flyway creates a clearing account, customer A (44d56a27-c613-448d-8b31-95e4545d5dd9), and B (ae6a2490-ef7f-4ec8-acaf-789322db9b6d). Opening journal: debit clearing and credit A for BRL 1000.00. B starts at zero. All data is fictional.

## Atomic settlement

1. Claim payment ID using INSERT ON CONFLICT DO NOTHING. A concurrent duplicate waits for the winning transaction. At READ COMMITTED, a separate lookup sees the committed terminal result.
2. On repeat, compare all canonical immutable instruction fields. Conflicting instructions raise a technical exception; no new financial effect or outcome is created.
3. Lock both existing account rows by consistent Java UUID sort order, independent of transfer direction. Check existence, active flag, customer eligibility, currency, sufficient funds and destination numeric capacity.
4. On success, insert journal, decrement source and increment destination. On business rejection, create no payment journal.
5. Finalize processed_payments with terminal result and append one v1 outcome outbox event in the same PostgreSQL transaction. A failure rolls everything back. The PROCESSING claim exists only within that transaction under the supported service path.
6. Kafka consumption invokes the transactional service and acknowledges after commit. The outcome relay publishes the stored result; Payment Service projects it.

## Trade-offs

- JDBC explicit SQL is used for lock ordering and atomic claim semantics; no shared persistence between services.
- No global chronological order across accounts, no overdraft, foreign exchange, fees or partial settlement. No guarantee of production-grade accounting or audit controls.
- Durable deduplication is by payment ID, not event ID. An event may be redelivered. The stored outcome is returned without another outbox insertion.
- Terminal states and journal are controlled by application writes and schema constraints. Least-privilege database roles, reconciliation, external auditing and operational controls remain future work.
- Integration tests use isolated fictional accounts and actual PostgreSQL; concurrency workloads are bounded to 12 worker threads, with 100 distinct payments in the insufficient-funds test. A real Kafka-to-ledger flow is covered by the separate End-to-End CI scenario; see the checkpoint for actual results.
