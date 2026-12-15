# Development handoff

Last updated: 2026-12-15
Repository: chmoreira12/payment-engine
Branch at checkpoint: main
Latest project baseline before continuity documentation: 5021a7548c327f77f31347f875ded4e6e48a2f3d (docs(kafka): specify versioned payment event contracts)

Read [AGENTS.md](../../AGENTS.md) first. Inspect current branch/HEAD and commits newer than this baseline; this checkpoint does not claim to be the current remote HEAD.

## Objective

Deliver an independently demonstrable, event-driven financial payment processing portfolio project with small business scope and deep engineering: Java/Spring Boot, Angular, separate service databases, Kafka, Docker, Kubernetes, CI, correctness and observability. Real engineering, fictional money. The owner intends to study the system later commit by commit; preserve granular Conventional Commits and explain architectural choices. No knowledge of any bank's internal architecture is assumed.

## Completed (documentation only)

- d680e9634b852d9e2eb97c36fa5ec1ca92200366 — project README.
- b432cce0e5481b335a3836bbe645c068f5992935 — service boundaries and event flow.
- ef619715627bc34003ec6e762646cc1f056058f1 — financial invariants and lifecycle.
- 5021a7548c327f77f31347f875ded4e6e48a2f3d — versioned Kafka event contracts.

The baseline design documents and repository access have been checked through the GitHub connector. No application code, executable service, infrastructure, database schema, build or automated test exists yet. No runtime validation has been performed.

## Next action

Scaffold Java 21 / Maven / Spring Boot projects under services/payment-service and services/transaction-processor. Choose and pin compatible versions; give each application an independently executable build and minimal context/health test without requiring external infrastructure at bootstrap. Keep build/scaffolding concerns distinct from business implementation. Add appropriate ignore rules and initial CI build checks when tooling permissions permit. Validate with actual Maven commands or CI evidence; record checks not run.

## Roadmap (planned, not implemented)

- [ ] Java/Maven service foundations and basic CI checks
- [ ] Docker Compose: Kafka topics, PostgreSQL service-owned databases, Flyway
- [ ] Payment API, idempotent intake and request outbox
- [ ] Processor, accounts, balanced opening postings and atomic journal
- [ ] Outcome outbox, payment projection, duplicate and concurrent processing
- [ ] Retry, DLT, recovery and integration/acceptance tests
- [ ] Angular operations dashboard, transactions and bounded Engineering Lab
- [ ] Event monitoring and infrastructure health UI
- [ ] Kubernetes, Jenkins, GitHub Actions, security and observability
- [ ] Reproducible load tests, final validation, run/deployment instructions

## Validation and blockers

- Repository read and push permissions were confirmed at project initialization.
- Documentation commits were returned successfully by GitHub.
- Direct execution of Maven/Docker in the user's environment is not established from this chat; use CI or explicitly ask the owner to run a command when necessary.
- No performance or reliability claim has been verified.
- Public hosting, infrastructure budget and deployment environment have not been chosen.

## References

- [Architecture](../architecture/overview.md)
- [Payment processing rules](../business-rules/payment-processing.md)
- [Event contracts](../event-contracts/payment-events-v1.md)

Update this file after each meaningful batch; see AGENTS.md for the required fields.
