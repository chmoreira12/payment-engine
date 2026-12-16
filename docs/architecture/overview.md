# Architecture overview

Status: proposed baseline. Validate all guarantees with integration tests before claiming them.

## Scope

A simulated internal payment system with two independently deployable Spring Boot services, an Angular operations console and service-owned PostgreSQL databases. No real payment rails, money, personal data or external banking integration.

## Service boundaries

| Component | Owns | Responsibilities |
| --- | --- | --- |
| payment-service | Payment intents, API idempotency records, payment status projection, outbox | Accept requests, return payment identifiers, publish requests, consume outcomes, expose read APIs |
| transaction-processor | Accounts, immutable journal entries, processed payment records, outbox | Validate balance and currency, lock accounts, post balanced journal entries atomically, publish outcomes |
| frontend | No authoritative financial data | Submit requests, display status, run bounded demo scenarios |

Both databases may initially run on a single local PostgreSQL instance with separate databases and credentials. Neither service reads or writes the other's tables. No distributed database transaction.

## Flow

```mermaid
sequenceDiagram
    participant UI as Angular
    participant API as Payment Service
    participant PDB as Payments DB
    participant K as Kafka
    participant W as Transaction Processor
    participant LDB as Ledger DB
    UI->>API: POST /api/v1/payments (Idempotency-Key)
    API->>PDB: Persist intent + request outbox atomically
    API-->>UI: 202 Accepted + payment ID
    API->>K: PaymentRequested (outbox relay)
    K->>W: Deliver request
    W->>LDB: Processed ID + journal + outcome outbox atomically
    W->>K: PaymentCompleted or PaymentRejected (outbox relay)
    K->>API: Deliver outcome
    API->>PDB: Idempotently update status projection
    UI->>API: GET /api/v1/payments/{id}
    API-->>UI: Current status
```

## Reliability decisions

- At-least-once event delivery is assumed. A relay crash after broker acknowledgement but before marking an outbox row sent can cause duplicate publication.
- Use local transactions on both services and durable deduplication at consumers. Commit Kafka offsets only after successful database work.
- Payment identity and event identity are distinct. Deduplicate financial effects by payment ID, not only event ID.
- Both debit and credit are posted in the same ledger database transaction. Lock the two accounts in a deterministic order to prevent overspending and reduce deadlocks. Partitioning is not a substitute for database concurrency control.
- Partition payment requests by source account ID; ordering is only per partition and retry/replay can affect effective processing order.
- Distinguish business rejection (terminal outcome) from infrastructure failure (bounded retry, then DLT). A DLT entry is not proof that money did not move; investigate durable ledger state before replay.
- Outbox relay must tolerate multiple replicas, using bounded claims and recoverable leases or equivalent locking; publish acknowledgement must precede sent state.
- Observability: correlation/payment IDs, structured logs, metrics and tracing; no credentials or sensitive data in logs.

## Deployment and validation

Local Docker Compose now has an optional full-stack application overlay and separately built Java/Nginx images; see [container deployment](container-deployment.md) for operational limits and the checkpoint for CI evidence. The local kind profile defines application Deployments and ClusterIP Services with startup/readiness/liveness checks and resource requests/limits, plus single-replica StatefulSets and persistent volumes for infrastructure. See [local Kubernetes](kubernetes-local.md) and the checkpoint for actual validation. No production HA claim. Kafka and PostgreSQL are stateful infrastructure; single-node local installations do not demonstrate production high availability. Consumer parallelism is limited by partition count. GitHub Actions runs build/test checks; Jenkins verification and SonarQube integration implemented, actual Jenkins execution deferred to the owner. Initial SonarQube analyses verified. Optional local [observability](observability.md) provides authenticated Micrometer scrape targets and provisioned Prometheus/Grafana. Deployment is a separate documented step.

Integration tests must cover concurrent debits, duplicate delivery, transactional rollback, outbox recovery, outcome redelivery and broker/database interruption. Load tests must record environment and workload, rather than invent performance figures.

## Repository layout (planned)

```text
services/payment-service/
services/transaction-processor/
frontend/
infrastructure/
tests/load/
docs/
.github/workflows/
Jenkinsfile
compose.yaml
```
