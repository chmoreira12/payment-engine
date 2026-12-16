# Development handoff

Last updated: 2026-12-15 (America/Sao_Paulo)
Repository: chmoreira12/payment-engine
Branch at checkpoint: main
Latest implementation commit: 1a5dbb364a5b511c7f8692d0b09d51afb0d99962 (ci(backend): verify both Maven services independently)
Latest setup documentation commit: d876096a7e31e8d67879d53fd6b5facc69c7e202

Read [AGENTS.md](../../AGENTS.md) first. Inspect current branch/HEAD and commits newer than the implementation checkpoint.

## Objective

An independently demonstrable, event-driven financial payment portfolio project: small business scope, deep engineering, fictional money. Preserve granular Conventional Commits for the owner's later study. No claims about any bank's internal architecture.

## Completed

- Initial design: README, architecture, business invariants and versioned Kafka event contracts; continuity instructions.
- 080e020d120defb98b47541d998106d2415f005f — root .gitignore.
- 3a5c3cef882690314b9a3541a56cac4894b1b50d — services/payment-service: independent Maven POM, Spring Boot entry point, application.yml and HTTP health smoke test.
- 5007feac1268e0456b410b6a4b5359dd6dcdc8b2 — services/transaction-processor: equivalent independent scaffold.
- 1a5dbb364a5b511c7f8692d0b09d51afb0d99962 — .github/workflows/backend-ci.yml: two independent Maven verify jobs, Java 21, push/PR and manual dispatch.
- d876096a7e31e8d67879d53fd6b5facc69c7e202 — README bootstrap and health commands.

## Decisions

Spring Boot 4.0.10 pinned in both independent Maven POMs, Java 21, Web MVC, Actuator and test starter. No root aggregator, database or Kafka dependency yet; add dependencies together with infrastructure and corresponding validation. Service packages io.paymentengine.payment and io.paymentengine.processor. Default HTTP ports 8081/8082, override via SERVER_PORT. Actuator health/info only, no details, probes enabled. Real HTTP health tests use a random port and Java HttpClient. No business endpoints or payment logic yet.

## Actual validation

- GitHub compare against cfcf7b36be9f6d6afea110a69c438b006a4d69d1 confirmed all scaffolding files and workflow on main without unrelated changes.
- Local tool runtime has JDK 21, no Maven executable and no Docker command. No local build/test executed.
- GitHub workflow is registered and active. First run: https://github.com/chmoreira12/payment-engine/actions/runs/49679215819 ; last observed status: in_progress; conclusion: not available. Recheck live status and job logs before claiming successful builds or adding dependencies.
- No financial guarantees, Kafka, database or load tests verified.

## Run locally

From the repository root with JDK 21 and Maven installed:
- mvn -f services/payment-service/pom.xml clean verify
- mvn -f services/transaction-processor/pom.xml clean verify
- Start each in a separate terminal using the same -f path and spring-boot:run.
- curl http://localhost:8081/actuator/health and curl http://localhost:8082/actuator/health; expected status UP.

## Next concrete action

Inspect Backend CI run 49679215819, fix any actual build/test failures in a scoped commit, and record the outcome. Then introduce local Docker Compose for a pinned PostgreSQL and Kafka broker (KRaft), separate databases/credentials, explicit v1 topics, health checks and documented demo-only settings. Add service persistence/messaging dependencies and Flyway migrations incrementally; keep health smoke tests isolated or provide Testcontainers-based integration tests. Validate compose config and startup when Docker is available; don't claim unexecuted checks.

## Roadmap

- [x] Java/Maven service foundations and CI configuration (validation tracked above)
- [ ] Docker Compose, Kafka topics, service-owned PostgreSQL databases, Flyway
- [ ] Payment API, idempotent intake and request outbox
- [ ] Processor, accounts, balanced opening postings and atomic journal
- [ ] Outcome outbox, payment projection, duplicate and concurrent processing
- [ ] Retry, DLT, recovery and integration/acceptance tests
- [ ] Angular operations dashboard, transactions and bounded Engineering Lab
- [ ] Event monitoring and infrastructure health UI
- [ ] Kubernetes, Jenkins, security and observability
- [ ] Reproducible load tests, final validation, run/deployment instructions

Public hosting, infrastructure budget and deployment environment remain undecided.

## References

- [Architecture](../architecture/overview.md)
- [Payment processing rules](../business-rules/payment-processing.md)
- [Event contracts](../event-contracts/payment-events-v1.md)

Update this file after each meaningful batch; see AGENTS.md.
