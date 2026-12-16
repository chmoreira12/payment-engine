# Development handoff

Last updated: 2026-12-15 (America/Sao_Paulo)
Repository: chmoreira12/payment-engine
Branch at checkpoint: main
Latest implementation/test commit: e709fd8bf9895d015c67cce2f0a12a6c55d69aad
Read [AGENTS.md](../../AGENTS.md) first. Verify actual HEAD, commits, CI and any open work.

## Objective

Small but technically substantial financial payment engine for the owner's Java portfolio: fictional money, real distributed engineering, granular Conventional Commits for study. Not a clone of a bank or real Pix integration.

## Completed

- Architecture, financial invariants and versioned event contracts.
- Java 21 / Spring Boot 4.0.10 / independent Maven services; PostgreSQL 17.6, Kafka 4.0.0 KRaft, Docker Compose, Testcontainers and CI. JaCoCo 0.8.13 reports uploaded.
- Payment intake, durable caller/key idempotency, monetary validation, payment intent and request outbox atomically persisted (19c5495, 7183b9a, 57c4a21, b563331).
- Request outbox relay, bounded send/ack, SKIP LOCKED and fixed retry (c7d1b95, 199a9a8, 5ac2185); quality configuration d80aa27.
- Ledger V1/V2 paired append-only journal and fictional opening postings (14c14c0), durable payment claim, deterministic account locks, transactional settlement and outcome outbox (3f6799f), financial tests (07d4f77).
- 66790693a218a55fc3a0b94e05b7b3b921b84319 — processor request decoder/listener and error handler, bounded Kafka producer settings, loopback bind, provision both DLTs and extend infrastructure CI.
- 56fc39bf17ef1d41139d5ccecbd1314c01e824bc — processor outcome relay, separate scheduler and row locks, same bounded ack/defer policy as request relay.
- 485ac38e9ae0a3bdfe89c0b253f38d973aed0afc — Payment Service V4 projection migration, validated outcome decoder/listener, row-locked terminal state transition, journalId/reasonCode API fields, error handler.
- 90762e6cedf11a61cdd6b3d1b5bf9e6bc866b4ae — tests/e2e/payment_flow.py and .github/workflows/e2e-ci.yml: build and launch both JARs on fresh Compose, validate REST/Kafka/PostgreSQL payment outcomes, duplicates and DLT.

- 7b035db92e26d6ee699070075637d5985e7feffe — E2E CI bounded retry of Maven builds after HTTP 429; guard Compose diagnostics and teardown when infrastructure has not started.

- c8b7a4027dd59647ff222a51ad12c75b29ff7ae4 — E2E broker stop/restart acceptance scenario, durable pending intent, failure_count, stable event identity and single journal assertion.
- 0045e31e8bc34f10d014bb1139d3f72d7bad080c — ledger reconciliation snapshot service/controller and tests for balance drift and missing outcome.
- e709fd8bf9895d015c67cce2f0a12a6c55d69aad — Payment Service operations summary endpoint and stale/backlog integration test.

## Decisions and operational limits

- Separate service-owned databases and ports 8081/8082. No shared tables. No auth yet; both services and broker ports loopback-bound in local demo.
- Payment API fixed local-demo scope, ASCII key 1–128, canonical SHA-256, BigDecimal/NUMERIC(19,2), distinct UUIDs, positive decimal string BRL. 202 means accepted, not settled. Repeated request may return current terminal status.
- Ledger signed credits-minus-debits; clearing account offsets opening funds, cannot be used in customer transfers. One immutable journal row represents two balanced sides; view projects entries. Ordinary UPDATE/DELETE blocked, owner/DDL/TRUNCATE not a tamper-proof boundary. Idempotency by payment ID and immutable request comparison; locks in Java UUID order; journal, balances, processed payment and outcome atomic.
- Both relays use FOR UPDATE SKIP LOCKED, one row/transaction, bounded Kafka send, mark published after ack, defer 5 seconds if unconfirmed. May republish after ack/rollback; no exactly-once delivery or chronological ordering guarantee. Code duplicated intentionally across service boundaries for now; do not introduce runtime coupling.
- Kafka topics: payments.requested.v1 (source account key, transaction-processor-v1), payments.outcomes.v1 (payment ID key, payment-service-v1), both .dlt equivalents; three partitions, replication one, explicit provisioning. Re-run kafka-init for existing stacks. Consumer uses record ack, no auto-commit, service transaction commits before listener returns.
- Consumer error handlers: retryable errors two retries, fixed 1s; malformed/unsupported events and identity conflicts nonretryable, DLT publish confirmation required. No automatic replay. DLT does not prove funds did not move. Read-only ledger reconciliation and pending intent indicators implemented. Broker stop/restart acceptance scenario implemented; CI status below. Abrupt process termination, real DB outage, controlled DLT replay and alerting pending.
- Outcome projection row lock, only PENDING -> terminal, exact duplicate event ignored, different terminal event ID/status/journal/reason quarantined. Unique outcome event ID. Unknown payment classified invalid. API shows journalId/reasonCode; no cross-service DB reads.
- Ledger reconciliation uses one SQL statement/MVCC snapshot, signed journal sum per account, debit/credit totals and processed-payment/journal/outbox consistency. It detects drift but does not repair data. Payment summary counts stale intents older than 60s, unpublished and previously failed unpublished events and oldest pending age; independent DB snapshots, not a cross-service reconciliation guarantee. Endpoints are local-only until auth. SQL aggregates scan local demo data; do not claim scalable production monitoring.
- Test scopes isolate automatic listener/scheduler behavior; full-flow CI starts them enabled. No load metrics invented. JaCoCo reports exist; coverage percentages not measured. SonarQube Community Build with separate DB and two project keys planned, not installed; local Jenkins integration preferred. No public deployment decision.

## Actual validation

- Initial infrastructure run 49684592834 failed at Kafka startup; fixed volume configuration and added logs/masking, rerun 49684812948 passed. Prior backend CI #7 49685584779 passed payment intake tests.
- Outbox tests had AssertJ compile ambiguity in CI #9/#10; fix 5ac2185 validated by #11 49686475682, 10 payment tests + 2 processor tests, no failures/errors/skips, both JaCoCo artifacts uploaded.
- Ledger CI #14 49687561620 completed success, both jobs passed; processor log reports 10 tests, zero failures/errors/skips. Includes 100 distinct requests with 12 concurrent workers, asserts 10 completed and 90 insufficient-funds rejections, balanced entries, duplicates, opposite directions and rollback.
- Request consumer: Infrastructure CI #3, run 49688428100: completed, conclusion success (https://github.com/chmoreira12/payment-engine/actions/runs/49688428100); Backend CI #15, run 49688428152: completed, conclusion success (https://github.com/chmoreira12/payment-engine/actions/runs/49688428152)
- Outcome relay: Backend CI #16, run 49688459637: completed, conclusion success (https://github.com/chmoreira12/payment-engine/actions/runs/49688459637)
- Outcome projection: Backend CI #17, run 49688521685: completed, conclusion success (https://github.com/chmoreira12/payment-engine/actions/runs/49688521685)
- Latest full-flow and backend CI: End-to-End CI #1, run 49688600087: completed, conclusion failure (https://github.com/chmoreira12/payment-engine/actions/runs/49688600087)
- E2E #1 failed before service startup due Maven Central HTTP 429 and pre-start diagnostics/cleanup. Workflow fix 7b035db validated by E2E #2 run 49688795983 (https://github.com/chmoreira12/payment-engine/actions/runs/49688795983): success, log confirms settlement, insufficient funds, duplicate requests/outcomes, conflicts and DLT with both applications healthy.
- Broker recovery scenario: End-to-End CI #3, run 49689171900: in_progress, conclusion pending (https://github.com/chmoreira12/payment-engine/actions/runs/49689171900)
- Ledger reconciliation: Backend CI #18, run 49689228492: in_progress, conclusion pending (https://github.com/chmoreira12/payment-engine/actions/runs/49689228492); End-to-End CI #4, run 49689228473: in_progress, conclusion pending (https://github.com/chmoreira12/payment-engine/actions/runs/49689228473)
- Latest payment operations and E2E: Backend CI #19, run 49689268036: in_progress, conclusion pending (https://github.com/chmoreira12/payment-engine/actions/runs/49689268036); End-to-End CI #5, run 49689268100: in_progress, conclusion pending (https://github.com/chmoreira12/payment-engine/actions/runs/49689268100)
- Maven/Docker not run directly in chat; inspect latest CI before asserting new features verified. No real process/DB interruption acceptance, coverage percentage or load metrics measured.

## Running

README has exact commands. Copy .env.example to .env and set distinct local passwords, docker compose up -d --wait payments-db ledger-db kafka, docker compose run --rm --no-deps kafka-init (including existing installations). Export .env and run both Maven spring-boot:run commands in separate terminals. New POST returns 202; poll GET Location for eventual terminal status. Seed A BRL 1000, B zero, persistent volumes retain changes. Do not reset them unintentionally. End-to-end script is for disposable stacks only and now stops/restarts Kafka. Local GET /api/v1/operations/ledger/reconciliation on 8082 and /api/v1/operations/payments/summary on 8081 provide read-only diagnostics.

## Next concrete action

1. Check latest Backend and E2E runs for e709fd8bf9895d015c67cce2f0a12a6c55d69aad; fix actual errors in scoped commits. Confirm broker stop/restart assertions and reconciliation tests.
2. Continue reliability: consumer/process rollback/redelivery, DB outage, DLT inspection and controlled replay (preserve IDs, consult authoritative ledger state; no public fault controls). Add cross-service reconciliation through service APIs/events, not shared DB reads. Add alerts and decoder/contract tests as needed.
3. Add read APIs for account balances/ledger/transaction pagination and operational metrics, then security and Angular operations console + bounded Engineering Lab.
4. Continue Kubernetes, Jenkins, SonarQube/quality gates, Prometheus/Grafana/tracing, measured load tests and deployment documentation. Maintain granular commits and this checkpoint.

## Roadmap

- [x] Architecture, Java/Maven, Compose, PostgreSQL, Kafka, integration CI
- [x] Payment intake and request idempotency
- [x] Request outbox relay
- [x] Ledger, durable financial idempotency and concurrency (CI passed)
- [x] Kafka request/outcome consumers, outcome relay and projection (E2E #2 passed)
- [x] DLT for malformed/conflicting records (E2E #2 passed)
- [ ] Real Kafka outage recovery (scenario implemented; CI pending), read-only reconciliation and backlog (implemented; CI pending)
- [ ] Process/DB outage recovery, controlled replay and cross-service reconciliation
- [ ] Operational read APIs, security, Angular dashboard and Engineering Lab
- [x] JaCoCo reports and CI artifacts
- [ ] SonarQube and quality gates
- [ ] Kubernetes, Jenkins and observability
- [ ] Reproducible load tests, final validation and deployment docs

Public hosting, budget and deployment environment undecided. Never commit secrets or real financial data. Follow AGENTS.md.

## References

- [Architecture](../architecture/overview.md)
- [Business rules](../business-rules/payment-processing.md)
- [Event contracts](../event-contracts/payment-events-v1.md)
- [Ledger design](../architecture/financial-ledger.md)
- [Relay design](../architecture/outbox-relay.md)
- [Kafka flow](../architecture/kafka-payment-flow.md)
- [Reconciliation and recovery](../architecture/reconciliation-and-recovery.md)
