# Payment Engine

A portfolio project for reliable, event-driven processing of simulated financial payments.

**Status:** initial design. The implementation and operational guarantees described below are targets, not verified features.

## Purpose

Demonstrate how a small financial transaction platform can preserve monetary integrity under concurrent requests, duplicate events, transient failures and service restarts. All accounts and funds are fictional. This is not a payment institution, a Pix integration or a production-ready banking platform.

## Planned architecture

- **Payment Service:** accepts REST requests, records payment intent and publishes events reliably.
- **Transaction Processor:** owns accounts and the financial ledger, processes payment events and publishes outcomes.
- **Operations Console:** Angular interface for payment submission, status queries and reproducible engineering experiments.
- **Infrastructure:** PostgreSQL (separate service-owned databases), Apache Kafka, Docker Compose and Kubernetes.

## Planned stack

Java 21, Spring Boot, Maven, Spring Data JPA, Spring Kafka, Flyway, Angular, TypeScript, PostgreSQL, Docker, Kubernetes, JUnit, Mockito, Testcontainers, k6, GitHub Actions, Jenkins, Prometheus, Grafana and OpenTelemetry. Dependencies and versions will be pinned when introduced.

## Delivery milestones

1. Architecture, business invariants and event contracts.
2. End-to-end payment flow with persistent intent and ledger.
3. Idempotency, concurrency, outbox and failure recovery.
4. Operations console and engineering experiments.
5. Infrastructure, CI, observability and documented validation.

## Study guide

The commit history is intentionally incremental: each commit should introduce one coherent concern using Conventional Commits. Review the associated tests and architecture decisions alongside each change.

See [architecture](docs/architecture/overview.md), [business rules](docs/business-rules/payment-processing.md) and [event contracts](docs/event-contracts/payment-events-v1.md).

## Continuing development in a new session

Start with [AGENTS.md](AGENTS.md) and the [current development checkpoint](docs/continuity/current-state.md). Inspect the live branch, recent commits and validation evidence before resuming work. Update the checkpoint after each meaningful implementation batch.

## Running the project

Not available yet. Reproducible setup and commands will be added with the executable services.
