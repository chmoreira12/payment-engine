# Local distributed tracing

Status: verified in Infrastructure CI #13 (49820170975, job 153500107015); logs confirm the connected five-span trace and Grafana Tempo datasource query. The optional local overlay uses the OpenTelemetry Java SDK and OTLP HTTP exporter (Spring Boot-managed dependencies), OpenTelemetry Collector 0.119.0, Tempo 2.7.1 and the existing Grafana. This is an explicit payment-flow instrumentation, not comprehensive automatic instrumentation of all HTTP, SQL or Kafka operations.

## Flow and guarantees

- A POST /api/v1/payments starts a local SERVER span named payment.submit. It returns X-Trace-Id when tracing is enabled. External trace headers and baggage are not trusted at this ingress.
- The request outbox stores the W3C traceparent alongside its immutable business event in the same local transaction. Existing rows have null metadata. The relay restores the persisted parent and emits an outbox.publish PRODUCER span; its context travels in the Kafka traceparent header.
- The processor starts ledger.process CONSUMER from that header and invokes the transactional service, including the outcome outbox append. The outcome relay restores that context in the same way. Payment Service then creates payment.outcome.apply CONSUMER around the projection transaction.
- Tracing does not alter JSON event v1, event identity, keys, idempotency, journal semantics or acknowledgement order. Each retry can generate a new span; a repeated HTTP submission starts a new trace and does not overwrite the original event metadata. Missing or malformed parents produce independent traces. No claim of exactly-once traces or guaranteed telemetry delivery.
- No payment identifiers, account identifiers, amounts, tokens or exception messages are added to spans. No baggage or arbitrary attributes are accepted. Error status is recorded without exception details. Trace IDs are diagnostics, not authorization or proof of settlement.
- Default tracing is disabled. The SDK uses an asynchronous bounded batch queue (1024 spans, batches 128, exporter timeout 5 seconds); collector memory and queue are bounded. Local sampling is 100% for the demo. This is not a production sampling policy. Loss of telemetry must not change financial results. Tempo retains traces for 24 hours; retention is not a strict disk quota.

## Run locally

Follow the application and observability setup first, including local credentials. Add the fourth Compose file:

```sh
docker compose -f compose.yaml -f compose.apps.yaml -f compose.observability.yaml -f compose.tracing.yaml up -d --build --wait --wait-timeout 240 console prometheus grafana otel-collector tempo
```

Submit a fictional payment in the console. Inspect the POST response header X-Trace-Id in browser developer tools. In Grafana (http://127.0.0.1:3000), open Explore, select Payment Engine Tempo and search by that trace ID. Allow time for asynchronous publication and export. The Tempo HTTP API is loopback-only at http://127.0.0.1:3200/api/traces/TRACE_ID. Collector and Tempo ingestion are internal to the local Docker network; the API has no independent authentication and must never be exposed publicly. Grafana requires its existing admin credentials. No tracing in default Kubernetes or VPS deployment. Stop using the same four Compose files and down (without -v).

## Acceptance

Infrastructure CI enables all four overlays on a fresh disposable stack. It checks authenticated payment creation, repeated idempotency key, actual ledger and reconciliation, protected Prometheus scrapes and Grafana metrics dashboard. The tracing acceptance captures the original response trace ID, queries Tempo, and verifies five distinct spans connected by their actual parent IDs across both services and both outboxes. It also queries that trace through the provisioned Grafana Tempo datasource. Read logs before claiming validation. This does not test a real browser, failure/retry tracing completeness or SQL-level instrumentation. Existing Backend, E2E and Kubernetes checks must also pass with tracing off.
