# Development handoff

Last updated: 2026-12-15 (America/Sao_Paulo)
Repository: chmoreira12/payment-engine
Branch at checkpoint: main
Latest implementation/test commit: 07d4f77db4276e53d2f18d1a06a736ed7d72a9bc
Latest documentation: this batch (inspect HEAD for documentation commit).
Read [AGENTS.md](../../AGENTS.md) first. Inspect actual HEAD, commits and CI before making changes.

## Objective

A small but technically substantial financial payment engine for the owner's portfolio, with fictional funds and real distributed engineering. Preserve granular Conventional Commits for study. No claims about a specific bank's internal architecture.

## Implemented

- Baseline architecture, financial rules and v1 event contracts.
- Independent Java 21 / Spring Boot 4.0.10 / Maven services, Actuator, ports 8081 and 8082.
- Docker Compose with two PostgreSQL 17.6 containers and Kafka 4.0.0 KRaft, explicit topics and named volumes; CI and real Testcontainers integration smoke tests.
- 19c54956dd058b986f6649305ccc889a81b4a723 — Payment Service V1 Flyway migration, Payment entity, PaymentStatus enum, JPA query repository and SQL constraints.
- 7183b9a0e0595498217ecc6c10e01dc656a21c18 — V2 migration, PaymentRequested v1 record, JSONB outbox repository.
- 57c4a21a8fe8178543b320bdbfb7440153dce900 — REST POST/GET, input validation, PaymentCommand, SHA-256 canonical fingerprint, PostgreSQL ON CONFLICT insertion, transactional outbox append, exception mapping; server loopback binding.
- b563331a4af5c4024228861d0cd912020bbffa94 — PostgreSQL/HTTP integration tests for accepted payment, canonical event, concurrent identical requests and key conflict, invalid money, atomic rollback.
- 610130eca96e7bfa268ffae25ea5909e90670b93 — README local API example and limitations.
- c7d1b9510e3e4ed77b63d53d757de416ac443b0c — V3 retry state, OutboxRelayRepository, publisher, worker, scheduler and bounded Kafka settings.
- 199a9a88d1108e66b875ff7a2c0a19d1eba88dc8 — real Kafka and PostgreSQL relay tests (delivery, simulated missing ack, rollback/redelivery and concurrent workers).
- d80aa27c3d37df6067396a74edfb245d9984b780 — JaCoCo 0.8.13 in both Maven POMs, CI coverage artifact upload.
- 5ac218573d1148a8ed2fc68852198ce89a0eb3c1 — fix compile ambiguity in AssertJ call by assigning TransactionTemplate result to explicit enum before asserting.
- 14c14c0e047c09fc32a2f511272a7dead8089121 — ledger V1/V2 schema, balanced fictional opening balances, append-only paired journal, account row locking and postings repository.
- 3f6799fde0dddd5d876a1aa06a43c2434234313f — V3 processed payment identity/outcome outbox, validated instruction and transactional processing service.
- 07d4f77db4276e53d2f18d1a06a736ed7d72a9bc — ledger integration tests (balanced postings, duplicates, 100 concurrent debit requests, opposite direction locks, rejection, rollback, seed and journal immutability).

## Decisions

- Payment Service owns payments and payment_outbox. Transaction Processor owns accounts, ledger_journal, ledger_entries view, processed_payments and outcome_outbox. Kafka listener/relay still pending. No cross-service database access.
- Use JPA for payment reads and JdbcTemplate for atomic PostgreSQL INSERT ON CONFLICT DO NOTHING and JSONB writes. Both participate in the same Spring-managed transaction. READ COMMITTED allows the separate lookup to see the winning concurrent request after the unique conflict resolves.
- Idempotency key is scoped to fixed local-demo until auth exists; key format ASCII [A-Za-z0-9._:-], 1–128 characters. Same key and canonical amount (e.g. 10 and 10.00) reuse ID, different payload returns 409. No memory cache. API requires positive decimal string, up to 17 integer digits and two decimals, BRL, distinct UUIDs. Amount represented as BigDecimal/NUMERIC(19,2).
- POST /api/v1/payments -> 202 + Location; GET /api/v1/payments/{id} -> current status. Only PENDING can currently be produced. Account existence/balance is processor responsibility; 202 does not mean settlement.
- Outbox has stable UUID event ID, payment ID, topic, source-account partition key, JSONB envelope and nullable published_at. Relay implemented: one due event locked per REQUIRES_NEW transaction via FOR UPDATE SKIP LOCKED, wait for bounded Kafka acknowledgement, mark published only after ack. On unconfirmed ack defer for five seconds; attempt at most ten events per scheduler tick. Duplicate publication can occur after ack/rollback; consumer wiring is pending; processor now deduplicates durable effects by payment ID. Parallel workers do not guarantee creation order per account. See docs/architecture/outbox-relay.md.
- Ledger uses signed credit-minus-debit balances. The clearing account can be negative to offset fictional opening funds; customer balances cannot be negative and clearing accounts are ineligible for payment transfers. A journal row structurally represents two equal postings. Ordinary UPDATE/DELETE on ledger_journal is blocked by trigger; owner/DDL/TRUNCATE privileges are not a tamper-proof audit boundary.
- Processor claim INSERT ON CONFLICT uses payment UUID and compares immutable request fields on repeat. Locks accounts in deterministic Java UUID order, checks funds and balance limit, writes journal and balances, finalizes processed payment and appends outcome in one local transaction. PROCESSING is an internal uncommitted claim; terminal outcomes are COMPLETED/REJECTED. Added ACCOUNT_NOT_ELIGIBLE reason for clearing-account requests.
- Payment API is unauthenticated and loopback-bound by default. Never expose publicly until security and authorization are implemented. No real money or real accounts.

## Actual validation

- Initial backend CI 49679215819 passed.
- Backend CI 49684695253 passed after JPA/Kafka/Testcontainers introduction; both jobs successful.
- Infrastructure CI 49684592834 initially failed at Kafka startup. Adjusted volume to /var/lib/kafka/data and added failure diagnostics and masking. Rerun 49684812948 passed every relevant step (Compose startup, topic creation, authenticated DB checks and partition verification). Exact cause of first failure not proven.
- Backend CI 49685403528 (payment schema/model) and 49685458016 (outbox schema/repository) completed successfully.
- Payment API commit: run 49685531743: completed, conclusion success (both Maven jobs passed) (https://github.com/chmoreira12/payment-engine/actions/runs/49685531743).
- Payment integration test commit: run 49685584779: completed, conclusion success (both Maven jobs passed) (https://github.com/chmoreira12/payment-engine/actions/runs/49685584779).
- Relay implementation: run 49686240522: completed, conclusion success (https://github.com/chmoreira12/payment-engine/actions/runs/49686240522)
- Relay tests: run 49686306513: completed, conclusion failure (https://github.com/chmoreira12/payment-engine/actions/runs/49686306513)
- JaCoCo commit run 49686340120 failed on the pre-fix test compilation; transaction-processor coverage artifact succeeded.
- Relay test CI 49686306513 failed to compile PaymentServiceApplicationTest: ambiguous assertThat(tx.execute(...)) overload. The transaction-processor job passed. Fixed in 5ac2185; no runtime result for those new tests was produced by the failed run.
- Corrected run 49686475682 passed both Maven jobs: 10 Payment Service tests and 2 Transaction Processor tests; zero failures, errors or skips. Both JaCoCo artifacts uploaded successfully.
- Ledger schema: run 49687414550: completed, conclusion success (https://github.com/chmoreira12/payment-engine/actions/runs/49687414550)
- Processor service: run 49687487883: completed, conclusion success (https://github.com/chmoreira12/payment-engine/actions/runs/49687487883)
- Ledger tests: run 49687561620: in_progress, conclusion pending (https://github.com/chmoreira12/payment-engine/actions/runs/49687561620)
- No coverage percentages measured yet; obtain actual artifacts from successful CI.
- No Maven/Docker execution directly in this chat runtime; rely on actual CI evidence. Inspect latest run and coverage artifacts before claiming success.
- No end-to-end settlement, real process/broker outage recovery, load testing or public deployment verified. Ledger settlement tests implemented; consult CI above.

## Running

Follow README: cp .env.example .env, set distinct local-only passwords, docker compose up -d --wait payments-db ledger-db kafka, docker compose run --rm --no-deps kafka-init. Export .env variables before spring-boot:run in each service. Maven clean verify requires Docker for Testcontainers. See README for POST curl example; GET the returned Location. Relay enabled by default; OUTBOX_SCHEDULER_ENABLED=false disables automatic publishing. Payments remain PENDING until request consumption and processor outcomes are wired. Ledger can be exercised by Transaction Processor integration tests; no external invocation yet. Never reset persisted volumes unintentionally.

## Next concrete action

1. Check the latest Backend CI runs for ledger tests; inspect and fix actual failures. Confirm the 100 concurrent request test and report actual counts.
2. Wire Kafka request consumer with strict v1 validation and payment key check, transactional processing and ack after database commit; implement outcome outbox relay and Payment Service outcome projection. Test real Kafka delivery and duplicates, retry/DLT, conflicting events and reconciliation. Preserve the existing topic and event contracts.
3. JaCoCo artifact upload verified; measure coverage when artifacts are available. Add SonarQube Community Build analysis and quality gates with the Jenkins/DevOps milestone; continue frontend, Kubernetes and observability in bounded stages.

## Roadmap

- [x] Architecture, event contracts, Java/Maven and CI foundations
- [x] Compose, PostgreSQL, Kafka and integration infrastructure (CI passed)
- [x] Payment intake, API idempotency and outbox persistence (CI passed)
- [x] Payment outbox relay and Kafka delivery (CI passed)
- [ ] Processor, accounts, balanced opening postings and atomic journal (implemented; CI status above)
- [ ] Outcome outbox, payment projection, duplicates and concurrency
- [ ] Retry, DLT, recovery and integration/acceptance tests
- [ ] Angular operations dashboard and bounded Engineering Lab
- [ ] Event monitoring and infrastructure health UI
- [x] JaCoCo reports and artifact upload (CI passed)
- [ ] SonarQube analysis and quality gates for both Java services
- [ ] Kubernetes, Jenkins, security and observability
- [ ] Reproducible load tests, final validation and deployment docs

Public hosting, budget and deployment environment undecided. JaCoCo is configured; SonarQube remains planned, not implemented. Prefer a separate local SonarQube Community Build instance with its own database, two independently analyzed project keys, main-branch analysis and local Jenkins integration. Native monorepo integration and PR analysis are edition-dependent; do not claim those capabilities. Use a reachable server or explicitly approved alternative for GitHub-hosted runners; do not expose the local server publicly by default. Record actual coverage and quality gate results, with an initial target of 80% coverage on new code subject to review; no invented metrics or committed analysis tokens.

## References

- [Architecture](../architecture/overview.md)
- [Business rules](../business-rules/payment-processing.md)
- [Event contracts](../event-contracts/payment-events-v1.md)
- [Ledger design](../architecture/financial-ledger.md)

Update this checkpoint after each meaningful batch; see AGENTS.md.
