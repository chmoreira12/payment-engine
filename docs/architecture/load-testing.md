# Reproducible payment load test

Status: baseline verified in Load CI #1 (49821441058, job 153504619790). See [resource profiles](resource-profiles.md) for measured baseline and subsequent constrained experiments. The fixed workload uses grafana/k6:0.57.0 and a fresh baseline Compose stack with observability/tracing disabled. It is not a maximum-capacity benchmark or a production SLA.

## Workload and acceptance

- 16 virtual users, shared 1000 iterations, at most 120 seconds of submission; each iteration submits a distinct fictional BRL 1.00 payment against the same source account with a deterministic run-scoped idempotency key. This is intentionally a hot-account workload, not an open arrival-rate model.
- k6 checks every response is HTTP 202 with a UUID, exactly 1000 confirmed acceptances and iterations, and zero HTTP failures. HTTP latency is measured independently of settlement. The ten later repeated keys are not included in k6 metrics.
- Python waits up to 240 seconds after the load generator exits for all terminal projections and both outbox publication markers, then compares the exact payment, journal and outcome identities across both databases, checks 1000 records in each payment/outbox/processor table, 1000 journal pairs, 2000 payment entries, final balances 0.00/1000.00, ten same-key HTTP retries and actual ledger reconciliation.
- The observed completion time includes Docker invocation, submission, polling and publication convergence; the observed completion rate is not Kafka throughput or a precise last-settlement timestamp. k6 HTTP metrics include only load submissions. Report JSON includes average, median, P95 and P99 HTTP duration, acceptance rate and error rate. No invented targets for latency; correctness is the gate.
- The runner owns a random Compose project, refuses without explicit consent, uses fixed loopback ports and no arbitrary URL. Never run on a shared host where those ports are in use. It destroys only its own disposable volumes in finally. No real money or public load endpoint.

## Run

Linux, Docker Engine with host networking, Docker Compose, Python 3 and the local environment variables/credentials from README are required. Stop other stacks that occupy ports 8080, 5433, 5434 or 9092 without deleting their volumes. Use a separate fresh environment, not production. The script builds its own application images and starts a fresh Compose project.

```sh
LOAD_DISPOSABLE_CONFIRM=true LOAD_REPORT_DIR=/tmp/payment-load-results python3 tests/load/run.py
```

Load CI runs baseline, compact and balanced profiles independently and generates ephemeral credentials and uploads k6-summary.json and verified-result.json (the latter only after financial acceptance). Download the artifact or inspect the actual PASS log. Local results depend on hardware and environment. No cloud resources are required.
