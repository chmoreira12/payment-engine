# Local observability — Micrometer, Prometheus and Grafana

Status: implemented, inspect Infrastructure CI #10 and checkpoint for actual acceptance. Distributed tracing, broker/host exporters and alerting are separate later work.

## Design

Both Spring Boot services include Micrometer Prometheus registry (version managed by Spring Boot) and HTTP server histograms, common application tag, standard JVM/process, Hikari and Kafka-client metrics when available. Default actuator exposure remains health/info; public Nginx only proxies /api/v1/ and the three explicit health URLs per service. All other paths under the API prefixes return 404, including /actuator/prometheus. The optional Compose overlay enables exact GET /actuator/prometheus on the internal application ports, with a dedicated Basic auth filter chain and a distinct metrics user. The JWT chain remains unchanged for business APIs. Scrape credentials are not usable as payment authorization. The default Kubernetes profile has metrics disabled; no Kubernetes observability or public exposure claim.

Prometheus 3.17.0 scrapes both services every 15s (timeout 10s), stores local time series with 3-day/256MB retention (size retention is not a strict disk quota). Grafana OSS 13.4.0 Ubuntu uses a provisioned datasource and a versioned 16-panel dashboard. Both ports bind loopback only. Grafana anonymous access and sign-up are disabled. These are optional local tools, not part of a paid VPS requirement. HTTP Basic on internal local Docker networking is not production TLS or a substitute for network isolation.

## Start with the full application

Generate normal application environment/keys as documented in README first. For a fresh observability instance only, create dedicated credentials. Keep the generated secret file ignored by Git and its parent directory restricted. The file is readable by the non-root Prometheus container through a read-only bind mount, but its host parent is owner-only. Do not reuse payment or database passwords. Do not overwrite existing secrets or Grafana data inadvertently.

```sh
install -d -m 700 infrastructure/observability/.secrets
if [ ! -f infrastructure/observability/.secrets/metrics-password ]; then
    (umask 077; openssl rand -hex 24 | tr -d '\n' > infrastructure/observability/.secrets/metrics-password)
    chmod 444 infrastructure/observability/.secrets/metrics-password
fi
export METRICS_SCRAPE_PASSWORD="$(cat infrastructure/observability/.secrets/metrics-password)"
# For a fresh Grafana volume, supply and save a separate strong admin password securely.
read -rs -p 'Grafana admin password: ' GRAFANA_ADMIN_PASSWORD; echo
export GRAFANA_ADMIN_PASSWORD
docker compose -f compose.yaml -f compose.apps.yaml -f compose.observability.yaml up -d --build --wait --wait-timeout 240 console prometheus grafana
```

Open http://127.0.0.1:8080 (application), http://127.0.0.1:9090/targets (Prometheus; both targets should be UP), and http://127.0.0.1:3000 (Grafana, admin account and supplied password; password applies at initial setup only). The Payment Engine folder contains Payment Engine — Operations. Generate a fictional payment, then allow one or more scrape intervals for metrics to appear. Grafana must not be publicly reachable. Keep local Docker administrator access trusted; environment variables may be visible to local Docker administrators. Stop with the same three -f flags and down (without -v), keeping named volumes. To return to the baseline application, stop the overlay stack first and start only the two baseline Compose files; do not leave the optional monitoring containers running by accident.

## Financial metrics

All custom measurements are gauges representing durable state, not monotonic process-local event counters. No account, payment, event or customer identifiers, monetary values or credentials are labels. Each service reads only its owned database. A synchronized per-process snapshot caches results for 10 seconds; queries use a dedicated JdbcTemplate with three-second query timeout. Connection acquisition can still wait for the normal pool timeout; scrape failure must be treated as unavailable. Processor counts and reconciliation are separate SQL reads; no cross-database atomic snapshot is asserted. Snapshot failure gives availability 0 and NaN for measurements, never artificial zero. The small demo uses counts and full ledger reconciliation, so this query approach needs reconsideration for large datasets.

| Prometheus series | Meaning |
| --- | --- |
| payment_engine_payments{status} | API projection pending/completed/rejected |
| payment_engine_processed{status} | Authoritative completed/rejected processor records |
| payment_engine_pending_stale | Pending older than 60 seconds |
| payment_engine_pending_oldest_seconds | Age of oldest pending |
| payment_engine_outbox_unpublished / deferred | Per-service outbox backlog and prior failed publication rows |
| payment_engine_ledger_consistent | 1 consistent, 0 inconsistent, NaN unavailable |
| payment_engine_ledger_balance_mismatches / inconsistent_payments | Reconciliation discrepancies |
| payment_engine_snapshot_available | 1 database sample available, 0 failed |

For multiple replicas, use max by application/status for shared durable DB counts, never sum them; independent snapshots can differ temporarily. Use up and snapshot_available together: a missing/failed scrape is not a healthy zero. HTTP request rate/quantiles are separate from completed payment rate; histogram-based P95 is approximate. The dashboard includes payment projection/processor outcomes, outbox counts, pending age, reconciliation, HTTP rate/P95, JVM heap, CPU and JDBC active connections. No broker lag, production SLA, alert delivery or tracing claim. All labels bounded by fixed status/application or standard framework tags.

## Acceptance

Infrastructure CI uses a fresh disposable Compose stack, credentials generated and masked on its runner; verifies original HTTP smoke through Nginx (including actuator 404), both direct endpoints reject missing/wrong credentials and accept the dedicated metrics credential, actual Prometheus up=2 and expected post-smoke durable state (one completed, pending/rejected zero, outbox drained, consistent ledger), JVM/HTTP histogram/Hikari metrics, and Grafana authenticated API with provisioned 16-panel dashboard plus datasource query. Verify actual logs before claiming acceptance. This is not a browser UI test. No new hosted services or deployment expense. References: [Prometheus](https://github.com/prometheus/prometheus/releases/tag/v3.17.0), [Grafana OSS Docker](https://grafana.com/grafana/download?edition=oss&platform=docker), [Spring Security DaoAuthenticationProvider](https://docs.spring.io/spring-security/reference/7.0/servlet/authentication/passwords/dao-authentication-provider.html).
