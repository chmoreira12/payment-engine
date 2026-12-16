# Development handoff

Last updated: 2026-12-15 (America/Sao_Paulo)
Repository: chmoreira12/payment-engine
Branch at checkpoint: main
Latest implementation commit: ee2fdf2eb22be759eaf3885aa77b4a2f44b50e2b
Read [AGENTS.md](../../AGENTS.md) first. Inspect current branch/HEAD, recent commits and CI results before changing code.

## Objective

Small, demonstrable financial payment engine, real distributed engineering and fictional funds. Preserve granular Conventional Commits for study. No claims about any bank's internal architecture.

## Completed implementation (not all verified)

- Initial architecture, financial invariants, v1 event contracts and continuity documentation.
- Independent Java 21 / Spring Boot 4.0.10 / Maven services with Actuator, ports 8081 and 8082; initial backend CI passed (run 49679215819).
- 4121aaad07104d78f098c6403c6b78a88aa3010e — compose.yaml and .env.example: PostgreSQL 17.6 databases in separate containers, Apache Kafka 4.0.0 in KRaft mode, named volumes and explicit topic initializer.
- f80e9ac33f5a536d847855930069c7fae5fdd636 — Infrastructure CI: validate Compose, start containers, verify database connectivity and Kafka topic definitions.
- fc6b725e7118903342867557bf6f61e09a9b58c1 — Payment Service: JPA, Flyway, PostgreSQL, Spring Kafka and Testcontainers integration smoke tests.
- a4b63b8e9afa68915576138a283f673263c808cb — Transaction Processor: same foundation with ledger database and its own consumer group.
- 7cab5d32798f8ef003ca2ba7a7eecd8c243bdb8a — README commands for new local dependencies and CI.
- ee2fdf2eb22be759eaf3885aa77b4a2f44b50e2b — proposed Kafka startup fix: use image's /var/lib/kafka/data volume, capture container logs on failure before teardown, mask disposable CI passwords.

## Decisions and configuration

- Separate PostgreSQL containers: payments-db (host port 5433, payments/payment_app), ledger-db (5434, ledger/ledger_app). No cross-database access by applications. Local roles own their instances; production least privilege not implemented.
- Kafka host localhost:9092; internal kafka:29092; one broker, three partitions for each payments.requested.v1 and payments.outcomes.v1, replication factor one, auto-create disabled. KRaft replaces ZooKeeper. Plaintext and loopback binding for development only, no production HA.
- Externalized DB passwords via .env (ignored) or environment. Flyway enabled, Hibernate ddl-auto validate, open-in-view false. Domain migrations and entities not yet written. No Kafka listeners or payment producers yet.
- Kafka String serializers/deserializers for UTF-8 JSON, acks all, producer idempotence, auto-commit disabled, record acknowledgement. These settings alone do not guarantee a single financial effect.
- Testcontainers uses real disposable PostgreSQL and Kafka instances, verifies HTTP health, DB connection and broker metadata. No H2. Tests require Docker; local Compose startup is not required for tests.
- Service-specific consumer groups follow event-contract documentation.

## Actual validation and blockers

- Initial backend run 49679215819: completed successfully before new dependencies.
- Infrastructure CI run 49684592834: failed at Start infrastructure. Compose config passed, both images pulled, Kafka container exited with code 1. Container logs were not captured before cleanup, so exact root cause is unknown. The volume change is a hypothesis, not a confirmed diagnosis. The fix also captures logs on future failure.
- Latest backend run for a4b63b8: run 49684695253: in_progress, conclusion pending (https://github.com/chmoreira12/payment-engine/actions/runs/49684695253)
- Infrastructure rerun for ee2fdf2: run 49684812948: in_progress, conclusion pending (https://github.com/chmoreira12/payment-engine/actions/runs/49684812948)
- Local assistant runtime has JDK 21 but no Maven or Docker executable; no local build or Compose startup performed. No payment, monetary integrity or fault-recovery guarantees have been tested.
- No actual credentials were committed. First infrastructure CI printed ephemeral generated passwords in its logs; the job removed its containers and volumes, and the new workflow masks them.
- Public hosting, infrastructure budget and deployment environment undecided.

## Run locally

Follow README: cp .env.example .env, fill distinct local-only passwords, docker compose up -d --wait payments-db ledger-db kafka, docker compose run --rm --no-deps kafka-init. Export local environment before running each Spring Boot service. Maven clean verify in either service requires Docker for Testcontainers. Expected health status UP, not yet verified for current configuration. Do not reset existing local volumes unless explicitly intended.

## Next concrete action

1. Inspect both current CI runs; inspect failed job logs and fix the actual errors with scoped commits. In particular, verify Kafka startup with the new volume and Testcontainers/Boot 4 dependencies. Do not proceed with unverified assumptions about successful startup.
2. Once foundations pass, implement the payment intake domain: Flyway migration for payment intent and request outbox with unique caller/idempotency key, monetary constraints and status constraints; domain model, request canonicalization, durable idempotency, API validation and transactional persistence with relevant PostgreSQL integration tests. Read the domain and event contracts first.
3. Implement the ledger domain, outcome flow and recovery incrementally. Keep the study history.

## Roadmap

- [x] Java/Maven foundations (initial CI passed)
- [ ] Docker Compose and persistence/messaging foundations (implemented; current validation pending)
- [ ] Flyway domain migrations, Payment API, idempotent intake and request outbox
- [ ] Processor, accounts, balanced opening postings and atomic journal
- [ ] Outcome outbox, payment projection, duplicates and concurrency
- [ ] Retry, DLT, recovery and integration/acceptance tests
- [ ] Angular operations dashboard and bounded Engineering Lab
- [ ] Event monitoring and infrastructure health UI
- [ ] Kubernetes, Jenkins, security and observability
- [ ] Reproducible load tests, final validation and deployment docs

## References

- [Architecture](../architecture/overview.md)
- [Business rules](../business-rules/payment-processing.md)
- [Event contracts](../event-contracts/payment-events-v1.md)

Update this checkpoint after each meaningful batch; see AGENTS.md.
