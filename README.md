# Payment Engine

A portfolio project for reliable, event-driven processing of simulated financial payments.

**Status:** two-way asynchronous payment flow implemented; see the development checkpoint for end-to-end validation evidence. JWT API security implemented; see the checkpoint for CI evidence. Angular console and Engineering Lab implemented; full-stack Docker Compose validated; local Kubernetes deployment, scale-out and pod recovery validated; local Jenkins verification pipeline implemented, SonarQube initial analyses verified, and optional Prometheus/Grafana metrics implemented, with execution status in the checkpoint. Production-like deployment remains pending.

## Purpose

Demonstrate how a small financial transaction platform can preserve monetary integrity under concurrent requests, duplicate events, transient failures and service restarts. All accounts and funds are fictional. This is not a payment institution, a Pix integration or a production-ready banking platform.

## Planned architecture

- **Payment Service:** accepts REST requests, records payment intent and publishes events reliably.
- **Transaction Processor:** owns accounts and the financial ledger, processes payment events and publishes outcomes.
- **Operations Console:** Angular interface for payment submission, status queries and reproducible engineering experiments.
- **Infrastructure:** PostgreSQL (separate service-owned databases), Apache Kafka, Docker Compose and Kubernetes.

## Planned stack

Java 21, Spring Boot, Maven, Spring Data JPA, Spring Security, Spring Kafka, Flyway, Angular, TypeScript, PostgreSQL, Docker, Kubernetes, JUnit, Mockito, Testcontainers, JaCoCo, SonarQube, k6, GitHub Actions, Jenkins, Prometheus, Grafana and OpenTelemetry. Dependencies and versions will be pinned when introduced.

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

## Local Jenkins verification

An independent Jenkins Declarative Pipeline is defined in [Jenkinsfile](Jenkinsfile). It uses a trusted Linux agent with Java 21, Maven 3.9.x, Node 22.16.0 and Docker for Testcontainers; the local controller uses Jenkins LTS 2.580.3 and listens only on loopback port 8090. Both Java services run clean verify, publish JUnit XML and archive their JARs and JaCoCo reports; Angular uses npm ci, production build and JUnit-exporting unit tests. The pipeline runs stages sequentially, fails on unsuccessful verification, and does not deploy or publish images. GitHub Actions remains independent and active. See [local Jenkins setup](docs/architecture/jenkins-local.md) for the controller, trusted agent, plugins and manual job configuration. Actual Jenkins execution is pending; GitHub CI results alone do not prove Jenkins execution. By default Jenkins additionally requires both backend SonarQube quality gates; explicitly disable RUN_SONAR for verification-only builds.

## Local SonarQube and quality gates

The independent [SonarQube stack](infrastructure/sonarqube/compose.yaml) uses Community Build 26.12.0.136340 and a dedicated PostgreSQL 17.6 database, available only on http://127.0.0.1:9000. It is not part of the paid hosting plan. The two backend projects use separate analysis keys and project-scoped tokens; Maven imports real JaCoCo and Surefire reports, and the scanner waits for the server's quality gate. SonarQube CI creates a separate disposable instance on a runner and archives actual measures and gate results. See [local SonarQube setup and quality policy](docs/architecture/sonarqube-local.md). SonarQube CI #1 verified baseline analysis: payment service coverage 69.1%, processor 67.1%, both zero duplication and hotspots and initial gates OK (no new-code conditions). Actual Jenkins execution deferred to owner's local test.

## Local observability (optional)

The [observability overlay](compose.observability.yaml) adds Prometheus and a provisioned Grafana dashboard to the full Docker Compose stack. Scrape endpoints use dedicated credentials and are not proxied through the console. Grafana is at http://127.0.0.1:3000 and Prometheus at http://127.0.0.1:9090, loopback only. See [metrics setup and interpretation](docs/architecture/observability.md) before enabling the overlay. It is not required to run the application or a low-resource deployment. Actual CI validation is tracked in the checkpoint; distributed tracing is a separate milestone.

## Running the project

### Local Kubernetes (kind, optional)

Use a fresh dedicated local cluster, not an existing or production cluster. Install Docker, kubectl compatible with Kubernetes 1.35, kind v0.33.0 and Python 3. Generate local-only credentials using the next sections; do not reuse persistent Compose data or overwrite existing credentials. From the repository root:

```sh
# Export a trusted .env containing the generated local credentials.
set -a
. ./.env
set +a
docker compose -f compose.yaml -f compose.apps.yaml build
kind create cluster --name payment-engine --config infrastructure/kubernetes/local/kind.yaml --wait 180s
kind load docker-image --name payment-engine payment-engine/payment-service:local payment-engine/transaction-processor:local payment-engine/operations-console:local
bash infrastructure/kubernetes/local/deploy.sh
kubectl --context kind-payment-engine -n payment-engine port-forward --address 127.0.0.1 service/console 8080:8080
```

Open http://127.0.0.1:8080. Do not run the Compose console on the same port. The deployment script targets only the named kind context and refuses to reuse an existing namespace. It creates service-specific Secrets from the exported environment without storing their contents in the repository. Kafka and the two databases use separate persistent volume claims and StatefulSets; the three application Deployments use local images and ClusterIP Services. Engineering Lab defaults to disabled. This is a local single-node demonstration, not a production cluster. See [Kubernetes deployment](docs/architecture/kubernetes-local.md) for inspection, persistence and cleanup instructions. Kubernetes CI builds images, creates a disposable cluster, deploys the manifests and runs the same-origin HTTP smoke test. Its recovery suite scales the processor from one to two to three replicas, verifies actual Kafka partition assignments and pod replacement, settles fictional payments, scales back to one, replaces the stateful pods and compares the original PVCs, journal/outbox IDs and consumer offsets before a final payment. This suite runs only in the CI-owned disposable cluster; no browser or production fault controls. See the checkpoint for actual evidence.

### Full-stack Docker Compose (optional)

Use Docker Engine and Compose v2 with --wait support. Create the local .env with generated passwords and RSA keys as described in the next section (run only the credential generation portion). Do not overwrite an existing environment or delete persistent volumes. From the repository root:

```sh
docker compose -f compose.yaml -f compose.apps.yaml up -d --build --wait --wait-timeout 240 console
docker compose -f compose.yaml -f compose.apps.yaml ps -a
```

Open http://127.0.0.1:8080 and sign in as local-demo using your generated DEMO_OPERATOR_PASSWORD. The three application images are built independently; the Nginx console serves the Angular production bundle and proxies /payment-api/ and /ledger-api/ to the internal Java services. The Java services have no published host ports in this mode; existing database and broker loopback ports remain for local development. Compose starts both databases and Kafka, provisions topics, then waits for application readiness. Do not run the host JVMs concurrently against the same demo databases or Kafka consumer groups. ENGINEERING_LAB_ENABLED defaults to false; enable only on a fresh disposable environment. Stop the stack without deleting data:

```sh
docker compose -f compose.yaml -f compose.apps.yaml down
```

If a backend container is recreated with a new IP, restart the console to refresh Nginx DNS resolution. The console health check indicates static server availability, not backend health. See [container deployment](docs/architecture/container-deployment.md) for image versions, runtime security, verification and limitations. Browser acceptance is still a separate check.

### Local infrastructure and backend

Prerequisites: JDK 21, Maven 3.6.3+ (3.9.x recommended), Docker Engine and Docker Compose v2 with --wait support.

From the repository root, create local-only database passwords, demo credentials and an RSA key pair:

```sh
# Linux / GNU base64; run only when creating a new local demo configuration.
# Do not overwrite an existing .env or existing database passwords.
umask 077
cp .env.example .env
keyfile=$(mktemp)
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$keyfile"
{
  printf 'PAYMENTS_DB_PASSWORD=%s\n' "$(openssl rand -hex 24)"
  printf 'LEDGER_DB_PASSWORD=%s\n' "$(openssl rand -hex 24)"
  printf 'DEMO_OPERATOR_PASSWORD=%s\n' "$(openssl rand -hex 24)"
  printf 'DEMO_PAYMENT_PASSWORD=%s\n' "$(openssl rand -hex 24)"
  printf 'JWT_PRIVATE_KEY=%s\n' "$(openssl pkcs8 -topk8 -nocrypt -in "$keyfile" -outform DER | base64 -w0)"
  printf 'JWT_PUBLIC_KEY=%s\n' "$(openssl pkey -in "$keyfile" -pubout -outform DER | base64 -w0)"
} > .env
rm -f "$keyfile"
docker compose up -d --wait payments-db ledger-db kafka
docker compose run --rm --no-deps kafka-init
```

The one-shot topic initializer is safe to rerun against the same broker; it creates missing topics but does not alter existing topic definitions.

| Component | Host endpoint | Database / role |
| --- | --- | --- |
| Payment PostgreSQL | localhost:5433 | payments / payment_app |
| Ledger PostgreSQL | localhost:5434 | ledger / ledger_app |
| Kafka | localhost:9092 | KRaft, one broker |
| Payment Service | localhost:8081 | HTTP |
| Transaction Processor | localhost:8082 | HTTP |

Containers on the Compose network use kafka:29092, payments-db:5432 and ledger-db:5432. The databases have separate persistent volumes. The PostgreSQL roles created by the image own their respective development instances; production least-privilege roles are not implemented. The Kafka setup uses local plaintext, replication factor one and three partitions per payment topic; it is not production-grade security or high availability. All host ports are bound to loopback.

Build and test both projects independently; tests use disposable PostgreSQL and Kafka containers, not the local Compose databases. Docker must be running:

```sh
mvn -f services/payment-service/pom.xml clean verify
mvn -f services/transaction-processor/pom.xml clean verify
```

For each service terminal, export the variables from your own trusted local .env file before starting it. Docker Compose reads .env automatically, but Maven does not. Use shell-compatible password values or export manually.

```sh
set -a
. ./.env
set +a
mvn -f services/payment-service/pom.xml spring-boot:run
```

In a second terminal, keep the signing key and login credentials out of the processor environment:

```sh
set -a
. ./.env
set +a
unset JWT_PRIVATE_KEY DEMO_OPERATOR_PASSWORD DEMO_PAYMENT_PASSWORD
mvn -f services/transaction-processor/pom.xml spring-boot:run
```

```sh
curl http://localhost:8081/actuator/health
curl http://localhost:8082/actuator/health
docker compose exec kafka /opt/kafka/bin/kafka-topics.sh --bootstrap-server kafka:29092 --list
```

Expected health status: UP. Expected topics: payments.requested.v1, payments.outcomes.v1, payments.requested.v1.dlt and payments.outcomes.v1.dlt. Re-run kafka-init on existing local stacks to create the new DLT topics before starting the consumers. Override SERVER_PORT, DB_URL, DB_USERNAME or KAFKA_BOOTSTRAP_SERVERS per service if necessary. Flyway creates the payment intent and outbox tables in the Payment Service database. The Payment API and request outbox relay are implemented; the relay publishes PaymentRequested to Kafka when enabled. The Transaction Processor consumes requests, settles them and publishes outcomes; Payment Service consumes outcomes and updates the payment projection. Both services bind to loopback by default. The Payment Service binds to loopback by default (override SERVER_ADDRESS only in a controlled environment).

Stop the local infrastructure without deleting data:

```sh
docker compose down
```

To deliberately reset only this demo's data, use docker compose down -v (destructive: removes the project database and Kafka volumes). Changing initialization passwords does not change existing PostgreSQL users in persisted volumes.

## Payment API (local demo)

The API is authenticated but remains a local fictional-data demo. Payment Service issues short-lived RS256 JWTs; both services verify the public key, issuer, audience, subject and expiration. Existing local-demo payment records keep their original caller scope.

| Demo username | Permissions |
| --- | --- |
| local-demo | payments and operations |
| second-demo | payments only |

Login using the operator password from the trusted local environment (with variables exported as above); avoid printing the returned token or committing it:

```sh
TOKEN=$(python3 - <<'PY'
import json, os, urllib.request
request = urllib.request.Request("http://127.0.0.1:8081/api/v1/auth/token",
    data=json.dumps({"username": "local-demo", "password": os.environ["DEMO_OPERATOR_PASSWORD"]}).encode(),
    headers={"Content-Type": "application/json"})
with urllib.request.urlopen(request, timeout=10) as response:
    print(json.load(response)["accessToken"])
PY
)
```

Use the bearer token below for API calls. Tokens expire after 15 minutes; log in again when necessary. The password and key are required at startup and must be supplied out of band. Missing credentials, invalid keys or weak demo passwords fail startup. Health probes remain accessible without a token. See [security design](docs/architecture/security.md).

```sh
curl -i -X POST http://localhost:8081/api/v1/payments \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: example-payment-001' \
  -d '{"sourceAccountId":"44d56a27-c613-448d-8b31-95e4545d5dd9","destinationAccountId":"ae6a2490-ef7f-4ec8-acaf-789322db9b6d","amount":"500.00","currency":"BRL"}'
```

Expected HTTP 202 Accepted with a Location header and the current payment status (initially PENDING for a new request). Query the returned location with GET. Repeat the same key and canonical payload to retrieve the same payment; a different payload for the same key returns 409. The amount must be a positive decimal string (up to 17 integer digits, up to two decimal places, no exponent or redundant leading zeros); keys must match the ASCII pattern [A-Za-z0-9._:-] with length 1–128.

Payment intent and PaymentRequested outbox rows commit in one database transaction. The request relay publishes the event; the processor writes the financial outcome and its outbox atomically; the outcome relay publishes the result and Payment Service projects COMPLETED or REJECTED. Poll GET for the eventual result, including journalId or reasonCode. A 202 does not imply settlement or validation of account existence, available balance or risk. The integration suite uses PostgreSQL to exercise concurrent requests, conflicts, invalid amounts, event contents and rollback.

## Request outbox relay

The scheduler is enabled by default; set OUTBOX_SCHEDULER_ENABLED=false to pause automatic publishing. OUTBOX_DELAY_MS defaults to 1000. Each tick attempts at most ten events, one new database transaction per attempt. A PostgreSQL FOR UPDATE SKIP LOCKED query selects one eligible unpublished row; the worker holds its lock while waiting for the bounded Kafka acknowledgement. Only then does it set published_at and commit.

An unconfirmed acknowledgement leaves the event unpublished, increments failure_count and defers its next attempt by five seconds. The scheduler retries indefinitely; alerting and operational quarantine are future work. A broker acknowledgement followed by a database rollback can result in duplicate messages with the same event ID and payload. Consumer-side durable idempotency remains mandatory. This is at-least-once delivery, not exactly-once settlement.

See [relay design](docs/architecture/outbox-relay.md) for trade-offs and test coverage. No account balance changes are made by the relay.

## Financial ledger (Transaction Processor)

The processor database now has accounts, an append-only paired journal, a two-sided ledger_entries view, processed payment identities and an outcome outbox. Flyway seeds fictional account A (BRL 1000.00) and B (BRL 0.00) using a balanced opening journal against a non-customer clearing account. The processing service locks account rows in consistent UUID order and atomically commits the journal, balances, payment outcome and corresponding outbox event.

No public endpoint directly invokes this processor; it consumes validated requests from Kafka. The ledger can also be exercised through the integration suite. See [ledger design](docs/architecture/financial-ledger.md) and the checkpoint for validation status.

## Kafka consumption and failure handling

The request and outcome listeners validate v1 envelopes, UUIDs, types, payloads, and partition keys. Record acknowledgement follows successful completion of the local transactional service. A duplicate request with the same payment identity and immutable fields is safe; conflicting identities or terminal outcomes are quarantined. A terminal outcome includes a journal identifier or rejection reason, and cannot regress to PENDING.

Consumer failures classified as retryable receive two retries at one-second intervals (three attempts including the initial delivery). Invalid contracts and conflicting identities go directly to the corresponding .dlt topic. Recovery requires successful DLT publication; a failed DLT send is not intentionally acknowledged. DLT is an operational quarantine, not a financial rejection or proof of no settlement. No automatic replay exists. See [messaging design](docs/architecture/kafka-payment-flow.md).

Disable automatic listeners with REQUEST_CONSUMER_ENABLED=false (processor) or OUTCOME_CONSUMER_ENABLED=false (payment service). Disable the processor outcome relay with OUTCOME_RELAY_ENABLED=false.

## Operational reconciliation (local only)

```sh
curl -fsS -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8082/api/v1/operations/ledger/reconciliation
curl -fsS -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8081/api/v1/operations/payments/summary
```

The ledger check compares every materialized account balance with signed journal entries and checks processed payments against their journal and outcome outbox. The summary reports pending/completed/rejected counts, pending intents older than 60 seconds, unpublished events, unpublished events with a recorded publication failure, and the oldest pending age in seconds. These are read-only snapshots of independent databases; a stale intent is an investigation signal, not evidence of a failed financial effect. Neither endpoint repairs data or replays events. Both require the operations scope; they remain local-demo endpoints.

The E2E CI scenario also stops the actual Kafka container, accepts a new payment while the broker is down, verifies its unpublished event and pending status, restarts Kafka on the same volume, and asserts that the original event settles once. See the checkpoint for the actual test result. The test deliberately interrupts infrastructure and must only run on a fresh disposable stack.

Inspect a specific payment using its UUID (replace PAYMENT_ID with the returned ID):

```sh
curl -fsS -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8081/api/v1/payments/PAYMENT_ID
curl -i -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8082/api/v1/operations/ledger/payments/PAYMENT_ID
```

The processor returns its own durable outcome, original amount and accounts, journal ID or rejection reason, outcome event ID and publication timestamp. HTTP 404 means that the processor did not observe a committed record at the time of the query; it does not establish financial failure. Compare snapshots from both services manually; no automatic repair or cross-service transaction is introduced.

End-to-End CI now also kills and restarts the processor JVM and stops/restarts the Payment Service PostgreSQL container, checking that a queued request settles once and that a request not durably accepted during database downtime can be retried with the same key. The Python suite owns the JVMs and cleans up its own processes. These additional tests require a fresh disposable stack; see the checkpoint for actual validation.

Additional acceptance scenarios now use a test-classpath-only launcher to halt the processor after the real ledger transaction commits but before the request listener returns, then verify redelivery of the identical Kafka topic/partition/offset without a second journal or outcome. The launcher is not packaged in the production JAR and introduces no public fault endpoint. The suite also stops ledger-db until a request is quarantined in the DLT, restores the database, checks authoritative absence of a financial effect, and republishes the original event only inside the disposable test environment. See the checkpoint for actual CI evidence; no general-purpose replay endpoint is exposed.

See [reconciliation and recovery](docs/architecture/reconciliation-and-recovery.md).

## Read APIs (local demo)

| Service | Endpoint | Optional query parameters |
| --- | --- | --- |
| Payment Service (8081) | GET /api/v1/payments | page, size, status, accountId, from, to |
| Transaction Processor (8082) | GET /api/v1/accounts | page, size |
| Transaction Processor (8082) | GET /api/v1/accounts/{id} | none |
| Transaction Processor (8082) | GET /api/v1/accounts/{id}/statement | page, size, direction, from, to |

Pages start at zero, default size 20, maximum size 100 and maximum page index 10000. Payment status values are PENDING, COMPLETED, REJECTED. Account filters match either source or destination. Statement direction is DEBIT or CREDIT. Date parameters are ISO-8601 instants, with inclusive from and exclusive to; from must precede to. History is sorted by timestamp descending and UUID descending. Payment history returns items/page/size/totalElements/totalPages; accounts and statements return items/page/size/hasNext. Clearing accounts cannot be listed or queried as customer accounts; opening postings remain visible in statements. Monetary fields remain decimal strings.

```sh
curl -fsS -H "Authorization: Bearer $TOKEN" 'http://127.0.0.1:8081/api/v1/payments?status=COMPLETED&page=0&size=20'
curl -fsS -H "Authorization: Bearer $TOKEN" 'http://127.0.0.1:8082/api/v1/accounts'
curl -fsS -H "Authorization: Bearer $TOKEN" 'http://127.0.0.1:8082/api/v1/accounts/44d56a27-c613-448d-8b31-95e4545d5dd9/statement?direction=DEBIT'
```

Payment history uses the authenticated JWT subject as caller scope and uses JPA Specifications. Ledger queries access only the ledger database and use indexed SQL and a repeatable-read transaction for multi-query statements. Pagination is offset-based, not a snapshot across multiple HTTP requests; concurrent inserts may shift page boundaries. Payment history requires payments scope; ledger reads require operations scope. Never expose them publicly without deployment hardening. See [read API design](docs/architecture/read-apis.md).

## Event Monitor read APIs (local demo)

Both services expose GET /api/v1/operations/outbox and GET /api/v1/operations/outbox/{eventId}. Payment Service on 8081 returns request events in the authenticated caller scope; Transaction Processor on 8082 returns outcome events from its own database. Optional list filters: paymentId, state, from, to, page, size. Pagination is zero-based, size 1–100 (default 20), maximum page index 10000, ordered by createdAt and eventId descending. Dates use inclusive from and exclusive to. Responses contain items/page/size/hasNext. Detail returns 404 for missing or out-of-scope event.

Publication states: PENDING (unpublished, no recorded failure), RETRY_PENDING (unpublished, prior recorded failure), PUBLISHED (broker acknowledgement recorded in the outbox). failureCount remains visible after successful publication; nextAttemptAt is null for published events. PUBLISHED is not proof of consumer processing. Event IDs, payment IDs, type, topic, key and timestamps are metadata; raw payloads and DLT records are not exposed. Correlate both services by paymentId, not eventId.

```sh
curl -fsS -H "Authorization: Bearer $TOKEN" 'http://127.0.0.1:8081/api/v1/operations/outbox?state=PUBLISHED'
curl -fsS -H "Authorization: Bearer $TOKEN" 'http://127.0.0.1:8082/api/v1/operations/outbox?state=RETRY_PENDING'
```

Read-only local endpoints. No automatic replay, Kafka browsing, offset mutation or repair. Both require operations scope. Do not expose the APIs publicly without deployment hardening. See [event monitor design](docs/architecture/event-monitor.md).

## Angular operations console

Frontend workspace: frontend/. Angular 21.2.0 standalone components, TypeScript 5.9.3 in strict mode, SCSS, signals, lazy routes, reactive forms, functional interceptors and guards. Node.js 22.16.0 and Vitest are used in Frontend CI.

After starting both local backend services using the configuration above:

```sh
cd frontend
npm ci --no-audit --no-fund
npm start
```

Open http://127.0.0.1:4200 and sign in as local-demo or second-demo with the corresponding password from your local environment. Never put those credentials in frontend source or Angular environment files. The dev server proxies /payment-api/** to Payment Service (8081) and /ledger-api/** to Transaction Processor (8082), stripping the prefix. No backend CORS changes are needed.

The JWT stays in memory, expires automatically, and is discarded on logout or page reload. Operator-only routes are hidden and guarded for payment-only users; backend authorization remains authoritative. Navigation includes Dashboard, Transactions, Accounts & ledger, Event Monitor, Engineering Lab and Infrastructure. Dashboard reads system-wide payment summary, request outbox backlog, ledger reconciliation, customer balances and the current caller's latest five payments directly from the protected APIs. It shows loading, empty and partial failure states, with manual refresh and independently observed snapshots. Transactions supports authenticated payment submission, caller-scoped history, status/account/UTC date filters, pagination and a bounded status watch. Accounts & ledger is an operator-only read interface for customer accounts, authoritative balances and journal statements with debit/credit and UTC date filters, ten rows per page, manual refresh and separate loading/error states. Opening entries have no payment ID; rejected payments do not appear in the journal. Balance and statement are independent snapshots, not a calculated running balance. Event Monitor is an operator-only read interface for independent request and outcome outbox pages, publication state/payment ID/UTC date filters and manual payment investigation. It correlates exact payment IDs across both outboxes, the caller-scoped Payment API projection and the authoritative ledger result. Publication is not settlement; absent and unavailable records are not rejection. Request events are caller-scoped; outcomes and ledger observations are privileged system-wide. No direct broker or DLT access, replay or mutation. Infrastructure is an operator-only diagnostics view: aggregate health, liveness and readiness from both Actuator endpoints, observed browser/proxy round-trip times, durable payment backlog and local ledger reconciliation. Manual refresh makes six probe and two operational reads. Reported DOWN/OUT_OF_SERVICE, generic HTTP errors and absent transport responses are distinct. The local topology is documented configuration, not discovered runtime inventory. No direct Kafka, database, JVM or Kubernetes telemetry or fault controls are exposed. Engineering Lab implements bounded concurrent idempotency, balance contention, asynchronous processing and throughput/latency experiments. It is disabled by default and must only be enabled on a fresh, idle, isolated disposable local stack.

### Run the Engineering Lab

Create a separate disposable environment following the local setup; never reuse persistent/shared data or remove existing volumes to prepare a demo. In the Payment Service terminal, export ENGINEERING_LAB_ENABLED=true before starting the service. Start Transaction Processor and Angular normally. Sign in as local-demo, open Engineering Lab and confirm the disposable environment. The console requires zero payments/backlog, seed balances of BRL 1000.00 and 0.00, and a consistent ledger. Concurrent idempotency sends 12 identical BRL 1.00 requests with one UUID key, at most four in flight, and observes settlement for up to 30 seconds after submission. Verification reads authoritative ledger result, both journal sides, balances, global counts and reconciliation. Expected final balances are 999.00 and 1.00; these are criteria, not precomputed results. Alternatively, Balance Contention sends 100 distinct BRL 100.00 requests, each with a distinct key derived from the run UUID, at most eight in flight. It observes all 100 caller-scoped terminal projections for up to 90 seconds after submission, then checks every authoritative ledger result, both statement sides, balances, counts and reconciliation. Expected: 10 completed, 90 insufficient-funds rejections, 10 journal pairs, source 0.00 and destination 1000.00. Asynchronous Processing sends 20 distinct BRL 5.00 intents with up to four requests in flight, then samples caller-scoped projections and both outbox pages every second for up to 60 seconds. The progress table reports only observed counts for the submitted identities, not simulated phases. Pass requires 20 completed payments, 20 request and 20 outcome publication markers, correlated authoritative ledger results, 20 journal pairs and exact balances 900.00/100.00. Independent snapshots may miss short-lived pending states. Throughput & Latency reuses the verified asynchronous pipeline with a fixed 100 distinct BRL 1.00 workload, eight concurrent submissions and a 90s post-submission observation bound. It reports confirmed HTTP 202 acceptance rate, unconfirmed attempt percentage, mean/P50/P95/P99/max HTTP latency, verified batch completion rate and acceptance-to-terminal projection latency (updatedAt minus createdAt). Percentiles use nearest rank. Terminal rate includes polling delay; projection timing uses local service/database clocks and millisecond resolution in the browser. The experiment requires all 100 financial effects and 200 publication markers verified, balances 900.00/100.00 and consistent reconciliation before reporting verified completion metrics. No production capacity inference. Run only one experiment per fresh disposable stack and tab; do not clear a run reservation to repeat against changed data. A new stack and new tab are required for the next experiment. Run results include actual client-observed request timings and pass/fail/inconclusive/blocked verdict. A sessionStorage run reservation blocks another run in the same tab; leaving or closing a tab does not undo accepted payments. The opt-in enables the console only, not a server-side workload quota or account isolation guarantee. Do not allow other clients during the experiment. No browser restart/reset/replay controls. The Lab also presents a read-only historical resilience evidence panel: broker recovery, payment database recovery, ledger database recovery with controlled DLT replay, commit-window crash/redelivery, and processor backlog recovery. Its nine recorded PASS lines were checked against End-to-End CI #24 (2026-12-16); the exact source revision and CI job are linked. It is not live health or a fresh run, and is not automatically refreshed. Existing E2E fault scenarios remain external and disposable. See [lab design](docs/architecture/engineering-lab.md).

```sh
npm run build
npm test
```

Frontend CI installs pinned direct and transitive dependencies using the committed npm lockfile and npm ci, builds the production bundle, runs Vitest and uploads the build. See the checkpoint for the latest verification result. Transactions generates a UUID idempotency key and saves the exact fictional request to subject-scoped sessionStorage before the POST. An unconfirmed response retains the original payload and key for explicit retry, including after reload of the same tab. No JWT, password or signing key is persisted. The form stays locked while a retry record exists. A valid HTTP 202 response releases the draft. Abandoning the draft does not cancel the payment; inspect history before deliberately using a new key. Storage loss, closing the tab or changing browsers can lose the retry record. Never use real data. A production reverse proxy, live proxy/browser acceptance test and deployment hardening remain pending. See [console architecture](docs/architecture/operations-console.md).

## Continuous integration

JaCoCo 0.8.13 is configured in both Maven services: clean verify generates HTML/XML coverage in target/site/jacoco/ and Backend CI uploads each report as a separate artifact. No coverage gate is enforced yet. Planned quality milestone: analyze each service with SonarScanner for Maven and configure SonarQube quality gates. Evaluate a local Community Build server with its own database and a Jenkins runner with access to it; hosted GitHub Actions require a reachable analysis server or a separately configured cloud alternative. Keep credentials out of the repository. See the development checkpoint for implementation status.

Backend CI builds and tests each service independently. End-to-End CI builds both runnable JARs and starts them on an isolated Compose stack; tests/e2e/payment_flow.py verifies settlement, rejection, duplicate and conflicting messages, DLT and database state. Do not run this scenario against a persistent or shared environment. Infrastructure CI checks the base Compose infrastructure and separately builds the three application images on a disposable runner, checks non-root runtime users and exercises static assets, SPA routes, same-origin health, JWT, idempotent payment, ledger and reconciliation over the Nginx HTTP entrypoint. CI-only volumes are removed on cleanup. See the checkpoint for the actual result; HTTP smoke is not browser execution. Consult [Actions](https://github.com/chmoreira12/payment-engine/actions) for real execution results; see the [development checkpoint](docs/continuity/current-state.md) for the latest observed state.


## Optional distributed tracing

The local [tracing overlay](docs/architecture/tracing.md) adds OpenTelemetry SDK, Collector and Tempo to the existing observability stack. It persists W3C trace context across both durable outboxes and propagates it through Kafka headers without changing the v1 JSON event contract. Follow the linked local setup and inspect CI acceptance before claiming verified end-to-end traces.


## Fixed k6 load test

See [reproducible load testing](docs/architecture/load-testing.md) for the isolated 1000-payment scenario, measured HTTP and completion metrics, and financial acceptance. Use only a disposable local Linux environment or Load CI.


## Experimental low-resource deployment

See [resource profiles](docs/architecture/resource-profiles.md) for the compact and balanced runtime budgets and reproducible load comparison. No VPS sizing guarantee is made until measured on the actual host.


## Hardened local demonstration

See [hardened deployment](docs/architecture/hardened-deployment.md) for the optional loopback-only gateway, private infrastructure ports and deployment prerequisites. Do not expose the demo directly to the Internet.
