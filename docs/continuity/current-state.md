# Development handoff

Last updated: 2026-12-16 (America/Sao_Paulo)
Repository: chmoreira12/payment-engine
Branch at checkpoint: main
Latest implementation/test commit: 06b355d1c1e0552d50cf63d7f423b7e6d30593ae
Read [AGENTS.md](../../AGENTS.md) first. Verify actual HEAD, commits, CI and any open work.

## Objective

Small but technically substantial financial payment engine for the owner's Java portfolio: fictional money, real distributed engineering, granular Conventional Commits for study. Not a clone of a bank or real Pix integration.

## Completed

- Architecture, financial invariants and versioned event contracts.
- Java 21 / Spring Boot 4.0.10 / independent Maven services; PostgreSQL 17.6, Kafka 4.0.0 KRaft, Docker Compose, Testcontainers and CI. JaCoCo 0.8.13 reports uploaded.
- Payment intake, durable caller/key idempotency, monetary validation, payment intent and request outbox atomically persisted (19c5495, 7183b9a, 57c4a21, b563331).
- Request outbox relay, bounded send/ack, SKIP LOCKED and fixed retry (c7d1b95, 199a9a8, 5ac2185); quality configuration d80aa27.
- Ledger V1/V2 paired append-only journal and fictional opening postings (14c14c0), durable payment claim, deterministic account locks, transactional settlement and outcome outbox (3f6799f), financial tests (07d4f77).
- 66790693a218a55fc3a0b94e05b7b3b921b84319 — processor request decoder/listener and error handler, bounded Kafka producer settings, loopback bind, provision both DLTs and extend infrastructure CI.
- 56fc39bf17ef1d41139d5ccecbd1314c01e824bc — processor outcome relay, separate scheduler and row locks, same bounded ack/defer policy as request relay.
- 485ac38e9ae0a3bdfe89c0b253f38d973aed0afc — Payment Service V4 projection migration, validated outcome decoder/listener, row-locked terminal state transition, journalId/reasonCode API fields, error handler.
- 90762e6cedf11a61cdd6b3d1b5bf9e6bc866b4ae — tests/e2e/payment_flow.py and .github/workflows/e2e-ci.yml: build and launch both JARs on fresh Compose, validate REST/Kafka/PostgreSQL payment outcomes, duplicates and DLT.

- 7b035db92e26d6ee699070075637d5985e7feffe — E2E CI bounded retry of Maven builds after HTTP 429; guard Compose diagnostics and teardown when infrastructure has not started.

- c8b7a4027dd59647ff222a51ad12c75b29ff7ae4 — E2E broker stop/restart acceptance scenario, durable pending intent, failure_count, stable event identity and single journal assertion.
- 0045e31e8bc34f10d014bb1139d3f72d7bad080c — ledger reconciliation snapshot service/controller and tests for balance drift and missing outcome.
- e709fd8bf9895d015c67cce2f0a12a6c55d69aad — Payment Service operations summary endpoint and stale/backlog integration test.

- 2ceb83d3b512be810448efc6d29c1dfa46cc64da — Python E2E runner owns both JVMs, kills processor before a new request, verifies broker publication and pending state, restarts processor, checks one journal and balances.
- 48fae52fb7c2e89c06d3441d01d9c62d5500bfb9 — Payment Service database outage and same-key retry acceptance test.
- f8f34d78db64f9a111e30b1c6a3052c36fbab863 — read-only per-payment authoritative ledger snapshot and integration test for completed/rejected/missing payment and unpublished outcome.

- cb1c1adce0624d0f4000e6f750148553fb67a7d1 — test-classpath-only CommitWindowHarness invokes real listener and halts JVM after ledger commit before listener return; Python runner observes same Kafka record on restart, one journal and original outcome identity.
- 6326c50e06230269ff9db057fa7f72314ba51f3a — real ledger-db interruption until DLT, authoritative state checks and controlled replay of exact original request in disposable E2E.

- e43e3a7143b4baadb5edc885a098e1b9ca39ef68 — scoped Payment Service history, JPA Specifications, stable sort, bounded pagination, account/status/date filters, V5 history indexes and tests.
- a1db522d2095cc496936b324f7f7411d9357f028 — customer account list/detail, debit/credit statements, bounded pagination, V4 ledger journal indexes and tests.
- e7c3f5375e24c8753f5870c43090f4db53a2dc5c — HTTP E2E read API acceptance checks against final balances and all seven prior payments.

- 54d35039f5423097085a33325c81ac1adccce4d7 — request outbox metadata list/detail, scoped filters and V6 history index, integration test.
- 1b382cab910ada0c9c26491a1b0a71d792966886 — processor outcome outbox metadata list/detail with same contract and V5 history index, integration test.
- 6a7871789a4acf53eff5d2ef06f413916f7c9062 — E2E event metadata correlation, publication state, retry history, pagination and detail acceptance.

- e5a7221b55498fd2de8cae04b2c02413c716fc11 — Spring Security resource server on both services, local RS256 token issuer, BCrypt credentials, permissions, authenticated caller scope, CI-generated keys and adapted tests.
- d5f6b9d33397f6485a6a42d083087e389135f5de — JWT negative validation tests, HTTP acceptance for missing/invalid tokens, forbidden operations, cross-caller payment/outbox isolation and same-key independent callers.

- de84027a05523641968a1dfe7595d0437091478e — Angular 21.2.0 strict standalone workspace, TypeScript 5.9.3, SCSS, Node 22.16.0, Vite dev proxy and Frontend CI with Vitest.
- e0dba4f3deb9f320950a4d20af826535266e0f2a — real login contract, in-memory JWT session and expiry, functional interceptor/guards, reactive form, responsive login and four unit tests.
- e56002e278eea38115362eebd5b01dee50138de5 — responsive role-aware console shell, lazy navigation and explicitly pending module foundations.

- d79c6b598b5479940750aae31fba06f8362fba00 — temporary read-only CI export of generated public npm lockfile to bridge connector transfer limits, no repository write permission added.
- a9c9c328d0f3f74900a57cfe90628c3701879d19 — typed PaymentApi/LedgerApi clients, DTO contracts, decimal-string BRL formatter and two tests.
- 924753a7efcb1f2e6bdbb5d6d6bdba3715f3e43b — real dashboard with payment summary, request backlog, ledger reconciliation, first five accounts and caller-scoped latest five payments. Manual refresh, independent error states and component test.
- 8f1b636111871ba7877e1506651d40d01262e872 — committed npm-generated lockfile (577 package entries), require npm ci with npm cache and remove temporary export/artifact steps.

- 90b3742aa631d3dd7dfb59f73c9ef9bb08d501d6 — typed payment creation client, decimal and UUID validation, caller-scoped sessionStorage retry record and tests.
- 6bea9fe3fa503ce8b58bc812daeffc76bd18d639 — Transactions standalone lazy page, payment form, filtered history, detail and bounded status watcher.
- 60775493b09a009f2540782d7444220f88c2a973 — require confirmed HTTP 202 with payment identity/status before clearing retry record; cancel superseded history requests; component tests for ambiguous retry/recreation, filters and terminal watcher.

- 00e111fb83f7a8db2779de4c3ea2c0ca389e025e — typed LedgerApi account detail and statement methods, StatementEntry/Direction models and HTTP contract test.
- a93fae7d11f36ebb44ae3b499ee6ff6f0543b0f9 — operator-only Accounts & ledger lazy route with ten-row account and statement pages, account selection, authoritative balance, journal correlation, direction/UTC date filters, manual refresh, independent error states, cancellation and three component tests.

- cdf95decf8dc0e67d95dbbbe7fca2bd4f8599720 — typed EventApi with separate service prefixes, outbox metadata contracts, parameterized filters and authoritative ledger payment query; HTTP contract test.
- 3a1770af456760c7dc62f9ef2a60d5c917939cb9 — operator-only Event Monitor lazy route, independent outbox pagination/filters/error states, exact payment ID investigation of four observations, cancellation and three component tests.

- 88707c69be1860957e9c1480486f9afd0b9a201e — HealthApi typed observations for both Actuator health/liveness/readiness paths, monotonic client elapsed time, explicit HTTP/transport failure classification and three HTTP-mocked tests.
- 4b012621145f94dbb1eab61d37f26743e9a2d1af — operator-only Infrastructure lazy route, six independent health observations plus payment summary and ledger reconciliation, bounded manual refresh, configured topology and two component tests.

- 4fbd34e4d7f3c9461cdb2476e93edf043ca07f14 — disabled-by-default operator lab availability GET, controlled by ENGINEERING_LAB_ENABLED.
- 27a750236b0d1ea3e87129aa4dae6016651f41be — bounded RxJS idempotency experiment, preflight, one key/12 requests/max four in flight, exact ledger and journal verification, four orchestration tests.
- 7a789547b61e94935060101e7be9b27d8608a5d8 — operator-only Engineering Lab page, explicit consent, per-subject per-tab run reservation, measured attempt timings and verdict.
- 6ae6762ada12585ffd0dba8224144c2ba23d56d7 — real HTTP concurrent acceptance appended to disposable E2E suite: 12 requests/four workers, one identity, one outbox, one journal pair, exact balance delta and reconciliation.

- 0c04d8a297917b1ba9a64edc37849f86c9a0b684 — BalanceContention runner: 100 distinct fixed BRL 100.00 intents, eight concurrent HTTP calls, bounded terminal observation and authoritative verification; four Vitest tests.
- e6f5022ebe8c971ded409763dbb3dcf11fa27a9f — second lab experiment in the existing operator UI, shared opt-in/consent/run reservation, observed counts/balances/terminal timing, same per-attempt table.
- 307585061d02de6311f9a8bb09221efe4df0e25c — disposable E2E contention scenario: restore seed balance distribution through an ordinary reverse transfer, preserve prior journals, submit 100 distinct requests with eight workers, verify exact scoped identities/outboxes/processed results/journal pairs/balances and reconciliation.

- 813cc6a4638cda5ab73f97918b454f79c0cb319c — AsyncProcessing runner: 20 distinct BRL 5.00 intents, four concurrent submissions, observed payment/outbox progress and authoritative verification; three Vitest tests.
- 2c3b50e88acd9d497f49af10a6b6d1a1f7d19536 — third lab option, live observed sample table and counts, shared consent/opt-in/reservation.
- b9ec7e87cce066dd21682fe12240f48f78b99e1a — disposable E2E backlog test: stop owned processor, accept and publish 20 requests without ledger effects, restart and correlate all financial outcomes.
- 3480d75a57b392c302645cd612009fc09d9f48f2 — explicitly wait for all durable outcome publication markers before verification; projection can precede relay's recorded acknowledgement.

- 7a496cdd99248a02c70e6d400feca443a65e3ef7 — reuse bounded async runner for fixed 100-payment throughput workload; calculate nearest-rank distributions and separate HTTP acceptance and verified completion metrics; three additional Vitest tests.
- f48642756b844b4cf5e81c28ed523ec3e5ffa99c — fourth operator lab option, measured acceptance/completion rates and latency table with sample counts, unconfirmed percentage and explicit timing caveats.
- 87fd1399c73971fbc970f4a8e3bf5b3e2d523c5b — healthy-stack E2E throughput experiment, 100 real distinct payments, eight workers; verify terminal identities, publication markers, 100 journal pairs, exact balances and reconciliation before emitting measured JSON.

- b2fd0e4ae74dba3cf988dc05440869df1054bc1c — standalone read-only ResiliencePanel and curated evidence catalog in Engineering Lab; five external scenarios, pinned successful CI job/source SHA, nine recorded PASS lines, explicit limitations and two tests.

- e17beb2b134936bd446956a7993924bbb7114e94 — independent multi-stage Java Dockerfiles, non-root JRE runtimes and readiness health checks, context allowlists.
- 3f1f95324c789468c43e616a762fb06286ef3e86 — Angular lockfile-based production build and non-root Nginx runtime, SPA and same-origin API routing.
- 01243e06811470926b5ae13e6fd645011ae4277a — optional compose.apps.yaml overlay, service-specific runtime credentials, startup health dependencies, read-only application filesystems, tmpfs and loopback console.
- 0711e8d1576c73f28fb81c9b1d03439978d505c8 — separate application-images job in existing Infrastructure CI and full-stack HTTP smoke script.
- b189060f1da018128ecbacd3a7c6e091a7c7bb0d — preserve externally valid payment Location through proxy and require actual JavaScript assets in smoke.

- af1e51be31f95dfa9d3a6281592671f478432115 — local kind cluster configuration, namespace, independent PostgreSQL StatefulSets and headless Services, single Kafka KRaft StatefulSet, three volume claim templates and topic provisioning Job.
- 43937527010720670c30a8ce976056fc12eeecac — three application Deployments/ClusterIP Services, ConfigMap, separated runtime Secrets generator, non-root/read-only runtime and /tmp emptyDir, resource requests/limits and probes.
- 06b355d1c1e0552d50cf63d7f423b7e6d30593ae — fresh-cluster deploy script and Kubernetes CI: pinned kind binary/checksum and node image digest, local image import, rollout and bound PVC/UID checks, reuse of HTTP container smoke through port-forward, disposable cleanup.

## Decisions and operational limits

- Separate service-owned databases and ports 8081/8082. No shared tables. HTTP JWT authentication/authorization verified. Both services and broker ports loopback-bound in local demo.
- Payment API uses authenticated JWT subject as scope (preserves existing local-demo records), ASCII key 1–128, canonical SHA-256, BigDecimal/NUMERIC(19,2), distinct UUIDs, positive decimal string BRL. 202 means accepted, not settled. Repeated request may return current terminal status.
- Ledger signed credits-minus-debits; clearing account offsets opening funds, cannot be used in customer transfers. One immutable journal row represents two balanced sides; view projects entries. Ordinary UPDATE/DELETE blocked, owner/DDL/TRUNCATE not a tamper-proof boundary. Idempotency by payment ID and immutable request comparison; locks in Java UUID order; journal, balances, processed payment and outcome atomic.
- Both relays use FOR UPDATE SKIP LOCKED, one row/transaction, bounded Kafka send, mark published after ack, defer 5 seconds if unconfirmed. May republish after ack/rollback; no exactly-once delivery or chronological ordering guarantee. Code duplicated intentionally across service boundaries for now; do not introduce runtime coupling.
- Kafka topics: payments.requested.v1 (source account key, transaction-processor-v1), payments.outcomes.v1 (payment ID key, payment-service-v1), both .dlt equivalents; three partitions, replication one, explicit provisioning. Re-run kafka-init for existing stacks. Consumer uses record ack, no auto-commit, service transaction commits before listener returns.
- Consumer error handlers: retryable errors two retries, fixed 1s; malformed/unsupported events and identity conflicts nonretryable, DLT publish confirmation required. No automatic replay. DLT does not prove funds did not move. Read-only ledger reconciliation and pending intent indicators verified. Real Kafka stop/restart recovery verified. JVM termination before new request and Payment Service DB interruption verified. Precisely timed post-commit/pre-listener-return halt and ledger DB outage/DLT replay verified. General authorized replay and alerting pending.
- Outcome projection row lock, only PENDING -> terminal, exact duplicate event ignored, different terminal event ID/status/journal/reason quarantined. Unique outcome event ID. Unknown payment classified invalid. API shows journalId/reasonCode; no cross-service DB reads.
- Ledger reconciliation uses one SQL statement/MVCC snapshot, signed journal sum per account, debit/credit totals and processed-payment/journal/outbox consistency. It detects drift but does not repair data. Payment summary counts stale intents older than 60s, unpublished and previously failed unpublished events and oldest pending age; independent DB snapshots, not a cross-service reconciliation guarantee. Endpoints require operations scope and remain local-only. SQL aggregates scan local demo data; do not claim scalable production monitoring.
- Processor per-payment GET exposes a durable single-database snapshot including instruction, result and outcome publication metadata. Missing record is HTTP 404 (not observed), not a rejection. Compare against Payment Service GET manually. No synchronous service dependency, shared DB, automated cross-service comparison or replay.
- CommitWindowHarness lives in processor src/test/java outside the production component-scan package; E2E extracts dependencies from the built JAR and uses target/classes plus target/test-classes. It disables the normal request listener and delegates to it from a test listener with the same consumer group. Crash-mode disables outcome relay; restart observes identical Kafka topic/partition/offset. No new production fault mechanism. Ledger DB test waits for DLT, verifies original event and durable absence of a financial effect, then replays it with original key/identity only inside the isolated CI.
- Read APIs: payment history scoped by callerScope, JPA Specifications and indexed sort; ledger account list/detail and statements use only the processor database, customer accounts only, decimal strings. Zero-based offset pages max index 10000 and max size 100; date from inclusive/to exclusive; stable timestamp/UUID sort. History includes totals; accounts/statements use size+1 and hasNext. Separate page requests may shift under concurrent writes. Payment history requires payments scope; processor ledger reads require operations scope; local only. Event metadata listing and detail implemented on both services; see validation below.
- Event Monitor read API: GET /api/v1/operations/outbox and /{eventId} on both ports. Payment requests scoped by caller; processor outcomes are local operations-wide data. Optional paymentId/state/date filters, bounded offset pagination. PENDING/RETRY_PENDING/PUBLISHED are publication metadata, not financial or Kafka delivery status. Failure count survives publication; next attempt null when published. No payloads, DLT records, direct Kafka browsing or mutation. Independent snapshots; correlate by payment ID. Operations scope required on both event endpoints; request metadata remains caller-scoped.
- Security: RS256 JWT issuer Payment Service only; processor receives public verification key only. Required base64 DER JWT_PRIVATE_KEY (PKCS#8) and JWT_PUBLIC_KEY (X.509), distinct 16–72 UTF-8 byte DEMO_OPERATOR_PASSWORD and DEMO_PAYMENT_PASSWORD, BCrypt in-memory accounts local-demo (payments+operations) and second-demo (payments only). Tokens expire in 900s; issuer payment-engine, audience payment-engine-api, allowed subjects, signature and timestamp validation. Stateless bearer only, no cookies or Basic auth; CSRF disabled for this explicit bearer-only API. Minimal health probes public, other routes deny by default. No refresh/revocation, rate limiting, account ownership, TLS, IdP, Kafka ACLs or production key management; do not publicly deploy. Operator global summaries/outcomes are intentionally privileged; payment history and request outbox remain caller-scoped. Both payment-enabled users may submit against shared fictional accounts; this is not tenant-level account isolation.
- Angular frontend is an operations console, not a bank UI. Dark navy/teal identity, standalone and strict TS, lazy routes, responsive shell; no chart/UI library yet. Development proxy uses separate prefixes and rewrites to the existing service paths. Token only in memory; decoded claims guide UI, never substitute for backend authorization. Expiry, logout and 401 clear the current session; reload requires login. Operator routes guarded; payment-only users see Transactions. Dashboard, Transactions, Accounts & ledger, Event Monitor and Infrastructure read actual service contracts; Engineering Lab remains a placeholder explicitly marked integration-pending. No signing secrets or credentials in frontend. No real browser-to-backend validation yet. Local npm registry DNS unavailable; recovered generated lockfile from CI read-only log export, checked root dependencies, expected size, JSON structure, 577 entries and public npm registry origins. CI and downloaded artifact reported matching SHA-256 db878b75b150f5a2a4f68c93caaee73b9cda004abac1364db3a511983ec9d7c6. Lockfile committed; temporary logging removed and npm ci required. No elevated workflow permissions.
- Dashboard requests four independent snapshots concurrently (10s per HTTP request). Each response has its own success/failure state; previous results cleared on refresh, no fabricated fallback metrics. Operator global counts are distinct from scoped history. Reconciliation includes clearing and only checks local ledger; account list excludes clearing and is limited to first five. Exact monetary strings formatted without Number conversion; no chart library. No automatic polling or financial mutation. Last refresh attempt is a client timestamp, not atomic cross-service consistency. Browser-to-live-backend acceptance still pending.
- Transactions: both authorized demo users can submit, inspect their own payment history and use known fictional seed UUIDs in either direction. Amount stays a decimal string; backend is authoritative. Generate UUID key and persist exact payload before sending; caller-scoped sessionStorage retains fictional metadata on ambiguous response/reload within same tab. No auth token or password stored. Storage failure prevents sending a new request. Explicit retry reuses key and locked payload; explicit abandonment requires acknowledgement and is not cancellation. Browser/tab storage loss can lose the record. HTTP 202 with identity/status clears draft; PENDING is not settlement. Watch uses non-overlapping GET requests every two seconds for at most 30 seconds, ends on terminal state/error/destruction; manual watch can resume. History uses ten rows, status/account/date filters (UTC, exclusive end), bounded offset pagination and cancellation of superseded reads. No new dependency.
- Accounts & ledger uses read-only Transaction Processor endpoints. Accounts list excludes clearing; opening entries show their clearing counterparty and null payment ID. Exact BRL strings are formatted without floating point; no balance computed from filtered/partial history. Account and journal reads are independent snapshots. Selection resets statement filters/page and cancels previous detail/statement requests; refresh preserves applied filters/page and clears stale results. Missing/error responses are distinct from zero or empty data. No new dependency or backend change.
- Event Monitor: separate request (caller scope) and outcome (operator system-wide) lists, ten rows per page, payment ID/publication state/half-open UTC filters, manual refresh, cancellation of superseded reads. Exact payment investigation ignores list filters and fetches both outboxes, scoped Payment API projection and authoritative ledger result concurrently. Displays event IDs, topics, Kafka keys, timestamps, failure counts and next retry. Distinguishes available, 404 and unavailable observations; independent snapshots cannot prove atomic cross-service state. Published does not prove consumer commit; pending projection can coexist with completed ledger. No raw payload, broker browsing, DLT access, replay, mutation, fabricated metrics or new dependency.
- Infrastructure: six existing anonymous minimal Actuator probes via same-origin service prefixes (5s each), protected summary and reconciliation (10s each). One manual batch in flight, previous snapshots cleared on refresh, errors isolated, elapsed time is browser/proxy round trip, not server processing duration. HTTP 503 with structured DOWN/OUT_OF_SERVICE is a reported health state; generic HTTP errors are unverified, transport errors have no response. Default readiness/liveness do not prove dependency health. Local topology is static documented Compose configuration, not discovered runtime inventory. Outbox backlog is not Kafka lag; local reconciliation is not a cross-service audit. No direct broker/database/JVM/Kubernetes metrics, fault controls or new dependency/backend change.
- Engineering Lab first experiment requires explicit backend opt-in (default false), operator, fresh idle isolated stack, zero payments/backlog, seed balances 1000/0 and consistent ledger. One fixed BRL 1.00 intent, 12 HTTP attempts, concurrency four, same key, no auto retry. Reserve key before dispatch in subject-scoped sessionStorage; no new run in same tab. Preflight is not an atomic isolation guarantee; ordinary payment API remains available and no server-wide workload cap exists. No other clients allowed. Closing tab/storage loss loses run record, not durable payments. Observe terminal projection within 30s after submission, then verify exact ledger result, debit and credit entries, balances, global count and reconciliation. Partial acceptance or unavailable observation is inconclusive, not business rejection. Timings are HTTP client/proxy observations, not load benchmarks. No automatic reset, public fault controls or new dependency.
- Balance Contention shares the first lab's fresh-stack preflight and one-run per-tab reservation. Same fixed source/destination, 100 unique run-derived keys, BRL 100.00 per intent, at most eight POSTs in flight, no automatic retry. Poll a single bounded caller-scoped history page for exact terminal identities, 90s after submissions; then read each authoritative ledger result (eight concurrent, 60s bound) and both statement sides, balances, global counts and reconciliation. Pass requires 10 completed, 90 INSUFFICIENT_FUNDS with no journal, ten distinct balanced journal pairs, 0.00/1000.00 and consistent ledger. Missing evidence is inconclusive. Terminal observation timing includes polling delay, not exact settlement timestamps. UI preflight is not atomic isolation or a server quota; no other clients, no reset or arbitrary controls. Each experiment needs a fresh disposable stack and new tab. E2E runs after prior scenarios and rebalances via an audited reverse payment instead of deleting historical state, so it validates real backend behavior, not the exact fresh-stack browser flow.
- Asynchronous Processing shares fresh-stack preflight and one-run reservation; 20 distinct keys, BRL 5.00 A→B, four concurrent POSTs, no automatic retries. After submissions, sample exact submitted IDs using three parallel reads (payment history, request/outcome outboxes) every second with non-overlapping polls, 60s observation bound. Display actual pending/completed/rejected and publication counts, not simulated transitions or Kafka offsets. Independent snapshots can miss intermediate states. Verify all 20 completed projections, distinct journal/event identities, expected topics/keys, both recorded broker acknowledgements, authoritative outcome identity, journal sides, balances 900.00/100.00, global counts and reconciliation. Incomplete evidence is inconclusive; invariant mismatch fails. No fault controls. The disposable E2E stops only its owned processor after contention, uses reverse direction B→A because prior run leaves B funded, verifies 20 published pending requests with zero ledger effects, restarts and checks 20 completed, 40 publication markers, 40 ledger entries and balances A=100.00/B=900.00. Not the browser flow, not a throughput benchmark.
- Throughput & Latency: fixed 100 BRL 1.00 A→B intents, eight concurrent POSTs, same opt-in/preflight/reservation, no retry. Reuse async observation/verification with 90s bound and eight concurrent authoritative queries; all 100 payments and both outbox sets/journal sides must match. Browser fresh-stack balances 900.00/100.00; E2E runs warm after previous scenarios from 100.00/900.00 to 0.00/1000.00 without reset. Same-source partition and small workload are not a multi-partition capacity benchmark. HTTP latency distribution excludes unconfirmed attempts (separately reported); nearest-rank mean/P50/P95/P99/max, sample counts, monotonic submission duration; terminal batch rate uses first observed complete projection sample, includes poll delay, exposed only after full verification. Projection latency is updatedAt-createdAt, not isolated ledger/broker latency, and depends on local clock alignment; invalid/negative sample invalidates distribution. Larger 1000-payment reproducible workload remains a separate load-test milestone, no new dependency.
- Resilience panel is historical, not live telemetry: manually curated E2E #24 evidence at commit 87fd1399c73971fbc970f4a8e3bf5b3e2d523c5b, job 153414747805, date 2026-12-16 UTC. All nine stored PASS lines checked against fetched original job logs; five scenarios, explicit interruption/durable state/recovery/limitations, linked pinned source and job. No fetch from GitHub in the browser, dynamic status, fault/reset/replay buttons, new dependencies or backend changes. Evidence remains pinned even if a later run fails; update only after verifying logs. CI log retention may limit original log availability.
- Container deployment: preserve base compose.yaml and host Maven/Angular workflow; optional compose.apps.yaml adds three independently built local images. Java build maven:3.9.11-eclipse-temurin-21, runtime eclipse-temurin:21.0.13.1_2-jre-jammy with curl and UID/GID 10001; frontend node:22.16.0-bookworm-slim build/npm ci, nginx:1.28.0-alpine runtime UID/GID 101. Version tags selected from published image listings, not digest-locked; actual pull/build pending CI, OS package versions not pinned, no vulnerability scan yet. No secret build arguments/files; payment gets signing key/login credentials, processor only verification key and own DB password. Runtime-only SERVER_ADDRESS=0.0.0.0 inside containers, unchanged loopback JVM default. Application containers read-only + /tmp tmpfs, drop all capabilities and no-new-privileges; shared local Compose network, not network policy isolation. Only console exposed for apps at 127.0.0.1:8080; existing base DB/Kafka loopback ports remain. Nginx strips API prefixes, preserves public payment Location, no upstream retry, SPA fallback and missing JS/CSS 404, index no-store. Static upstream DNS requires restarting console after backend recreation; healthz is Nginx-only. No TLS/production key management or public deployment. Details in container-deployment.md.
- Kubernetes local profile: kind v0.33.0, pinned kindest/node v1.35.8 digest from official release, single control-plane node, dedicated context kind-payment-engine/namespace payment-engine. Postgres 17.6 StatefulSets each 1Gi PVC and separate service/DB password; Kafka 4.0.0 combined KRaft one broker/controller with 2Gi PVC, stable pod DNS, four explicit topics/three partitions/replication one. Default storage class required. No Kafka or DB host ports. App Deployments start with one replica each, RollingUpdate surge1/unavailable0, local imported images imagePullPolicy Never, ClusterIP DNS names matching Nginx config. ConfigMap for nonsecret settings, four runtime-generated Secrets (payment-db, ledger-db, payment-auth, ledger-auth), no secrets committed; Kubernetes base64 is not encryption. Payment private key/passwords absent from processor/console. Application pods non-root UID/GID, read-only rootfs, /tmp emptyDir, drop capabilities, no service account token, startup/readiness/liveness probes, bounded CPU/memory. Stateful infrastructure uses separate startup/readiness probes, not the same restrictive app security context. No Ingress, NodePort, LoadBalancer, public access, HPA, NetworkPolicy or HA claim. Console via loopback port-forward only. Script refuses an existing namespace and does not automatically delete cluster/data. Cluster deletion destroys local data; isolated CI cleanup only. Actual deployment verification pending CI; scaling, pod replacement/persistence tests and production hardening separate milestones.
- Test scopes isolate automatic listener/scheduler behavior; full-flow CI starts them enabled. No load metrics invented. JaCoCo reports exist; coverage percentages not measured. SonarQube Community Build with separate DB and two project keys planned, not installed; local Jenkins integration preferred. No public deployment decision.

## Actual validation

- Initial infrastructure run 49684592834 failed at Kafka startup; fixed volume configuration and added logs/masking, rerun 49684812948 passed. Prior backend CI #7 49685584779 passed payment intake tests.
- Outbox tests had AssertJ compile ambiguity in CI #9/#10; fix 5ac2185 validated by #11 49686475682, 10 payment tests + 2 processor tests, no failures/errors/skips, both JaCoCo artifacts uploaded.
- Ledger CI #14 49687561620 completed success, both jobs passed; processor log reports 10 tests, zero failures/errors/skips. Includes 100 distinct requests with 12 concurrent workers, asserts 10 completed and 90 insufficient-funds rejections, balanced entries, duplicates, opposite directions and rollback.
- Request consumer: Infrastructure CI #3, run 49688428100: completed, conclusion success (https://github.com/chmoreira12/payment-engine/actions/runs/49688428100); Backend CI #15, run 49688428152: completed, conclusion success (https://github.com/chmoreira12/payment-engine/actions/runs/49688428152)
- Outcome relay: Backend CI #16, run 49688459637: completed, conclusion success (https://github.com/chmoreira12/payment-engine/actions/runs/49688459637)
- Outcome projection: Backend CI #17, run 49688521685: completed, conclusion success (https://github.com/chmoreira12/payment-engine/actions/runs/49688521685)
- Latest full-flow and backend CI: End-to-End CI #1, run 49688600087: completed, conclusion failure (https://github.com/chmoreira12/payment-engine/actions/runs/49688600087)
- E2E #1 failed before service startup due Maven Central HTTP 429 and pre-start diagnostics/cleanup. Workflow fix 7b035db validated by E2E #2 run 49688795983 (https://github.com/chmoreira12/payment-engine/actions/runs/49688795983): success, log confirms settlement, insufficient funds, duplicate requests/outcomes, conflicts and DLT with both applications healthy.
- E2E #3 (49689171900), #4 (49689228473), #5 (49689268100), Backend #18 (49689228492) and #19 (49689268036) all completed successfully. #19 logs: 11 payment + 12 processor tests, zero failures/errors/skips, both JaCoCo artifacts uploaded. #5 logs explicitly confirm actual Kafka outage preserved the pending payment/unpublished event and restart recovered original event and settled once.
- E2E #6 (49689778783), #7 (49689801892), #8 (49689866600) and Backend #20 (49689866537) completed successfully. #20 logs: 11 payment + 13 processor tests, zero failures/errors/skips, both JaCoCo artifacts uploaded. #8 logs explicitly confirm processor JVM restart consumes queued payment once, and payments DB outage permits safe same-key retry after recovery.
- Backend CI #21 (49691027932), E2E #9 (49691026040) and E2E #10 (49691061444) completed successfully. Backend logs: 11 payment + 13 processor tests, zero failures/errors/skips, both JaCoCo artifacts uploaded. E2E #10 logs confirm halt after real ledger commit before listener return, identical topic/partition/offset redelivery without duplicate posting, actual ledger DB outage with original request quarantined, and controlled original DLT event replay settling once.
- Backend #22 (49692185060), #23 (49692248516), E2E #11 (49692185092), #12 (49692248612), #13 (49692292517) completed successfully. Backend #23: 12 payment + 14 processor tests, zero failures/errors/skips, both JaCoCo artifacts uploaded. E2E #13 logs confirm HTTP history pagination, filters, customer balances, statements and reconciliation along with resilience scenarios.
- Backend #24 (49693440358), #25 (49693484575), E2E #14 (49693440184), #15 (49693484609), #16 (49693512990) all completed successfully. #25 logs: 13 payment + 15 processor tests, zero failures/errors/skips, both JaCoCo artifacts. #16 logs explicitly confirm correlated request/outcome metadata, pagination, publication state and retry history.
- Backend #26 (49695032957), #27 (49695115238), E2E #17 (49695032874), #18 (49695115590) completed successfully. #27 logs: 14 payment + 15 processor tests, zero failures/errors/skips; JaCoCo artifacts. #18 confirms real JWT login, invalid/unauthenticated and forbidden requests, cross-caller isolation and scoped idempotency plus prior resilience suite.
- Frontend scaffold: Frontend CI #1, run 49696442433: completed, conclusion success (https://github.com/chmoreira12/payment-engine/actions/runs/49696442433); production build and 1 Vitest test passed, build artifact 16953355704 and generated lockfile artifact 16952767802.
- Frontend auth: Frontend CI #2, run 49696557609: completed, conclusion success (https://github.com/chmoreira12/payment-engine/actions/runs/49696557609); production build and 4 Vitest tests passed, build artifact 16952163090 and lockfile artifact 16953835264.
- Console shell: Frontend CI #3 (49696668436) completed success, production build and 4 Vitest tests passed.
- Lockfile export: Frontend CI #4, run 49697055706: completed, conclusion success (https://github.com/chmoreira12/payment-engine/actions/runs/49697055706); recovered complete JSON from job 153084829806.
- Typed clients: Frontend CI #5, run 49697105230: completed, conclusion success (https://github.com/chmoreira12/payment-engine/actions/runs/49697105230); production build and 6 Vitest tests passed (job 153085001586).
- Dashboard: Frontend CI #6, run 49697210722: completed, conclusion success (https://github.com/chmoreira12/payment-engine/actions/runs/49697210722)
- Pinned installation: Frontend CI #7 (49697272606) completed success, npm ci, production build and 7 Vitest tests passed (job 153085573273).
- Transactions foundations: Frontend CI #8 (49697640329) success.
- Transactions page: Frontend CI #9 (49697766558) success, production build and 10 Vitest tests passed.
- Transactions component acceptance: Frontend CI #10 (49697852397): completed, success. Tests  13 passed (13).
- Ledger API clients: Frontend CI #11 (49698411473) completed success. Tests  14 passed (14).
- Accounts & ledger page: Frontend CI #12 (49698532611): completed success; production build and 17 Vitest tests passed (7 files, job 153089770805)
- EventApi: Frontend CI #13 (49699451068) completed success; production build and 18 Vitest tests passed (8 files, job 153092887768).
- Event Monitor: Frontend CI #14 (49699596867): completed success; production build and 21 Vitest tests passed (9 files, job 153093381346).
- HealthApi: Frontend CI #15 (49699950467) completed success; production build and 24 Vitest tests passed (10 files, job 153094543471).
- Infrastructure page: Frontend CI #16 (49700067036): completed, success. Tests  26 passed (26).
- Lab availability: End-to-End CI #19 (49700392399): completed, success; Backend CI #28 (49700392287): completed, success.
- Idempotency runner: Frontend CI #17 (49700498010): completed, success.
- Lab UI: Frontend CI #18 (49700596665): completed, success.
- Frontend test evidence: 49700498010: Tests  30 passed (30); 49700596665: Tests  30 passed (30).
- Concurrent HTTP E2E acceptance: End-to-End CI #20 (49700659088): completed success; actual log: 12 HTTP acceptances, 4 workers, one identity, one journal pair, submission window 48.5 ms, max HTTP 22.7 ms (job 153096895605), prior resilience checks passed. Backend #28: 14+15 tests, zero failures/errors/skips, both JaCoCo artifacts.
- Balance contention runner: Frontend CI #19 (49790384919): completed, success.
- Balance contention UI: Frontend CI #20 (49790465438): completed, success.
- Balance contention real HTTP E2E: End-to-End CI #21 (49790531834): completed success; job 153396640863 logs 100 acceptances, 8 workers, 10 completed, 90 insufficient-funds, 10 journal pairs, balances 0.00/1000.00; submission 233.5 ms, terminal observation 11663.8 ms, max HTTP 29.7 ms; prior scenarios passed.
- New test evidence: 49790384919: Tests  34 passed (34); 49790465438: Tests  34 passed (34).
- Async runner: Frontend CI #21 (49792649151): completed, success; 37 Vitest tests passed (job 153403908319).
- Async UI: Frontend CI #22 (49792715344): completed, success; 37 Vitest tests passed (job 153404142251).
- Async backlog/recovery E2E: End-to-End CI #22 (49792808796): completed success (job 153404459786).
- Outcome marker convergence E2E: End-to-End CI #23 (49792883899): completed success (job 153404714980); actual log: 20 pending and published requests with processor stopped, zero ledger effects; then 20 completed, 20 request + 20 outcome publications, 20 journal pairs, reconciled balances 100.00/900.00, observation including restart 16005.7 ms. All earlier resilience scenarios passed.
- Throughput runner and metrics: Frontend CI #23 (49795641039): completed, success; 40 Vitest tests passed (job 153414236900).
- Throughput UI: Frontend CI #24 (49795722016): completed success; 40 Vitest tests passed (job 153414515817).
- Throughput E2E: End-to-End CI #24 (49795786319): completed success, job 153414747805; 100 accepted/completed, zero unconfirmed, 200 journal entries, consistent reconciliation. Actual measured JSON: submission_ms=149.627, terminal_observation_ms=11732.112, accepted_per_second=668.327, verified_completed_per_second=8.524; HTTP mean/P50/P95/P99/max ms=11.464/10.943/17.941/18.978/20.343; projection mean/P50/P95/P99/max ms=6604.486/6118.878/11417.540/11445.172/11449.595. Warm disposable CI stack, eight workers, same source. All prior scenarios passed; not production capacity.
- Resilience evidence: all nine archived log strings match the fetched original E2E #24 job. Frontend CI #25 (49797550770): completed, success. Tests  42 passed (42); job 153420878971.
- Container CI: Backend #29 and Frontend #26/#27 passed. End-to-End CI #25 (49798883287) completed success (job 153425515145), all previous scenarios passed. Infrastructure CI #4 (49799118962) and #5 (49799225768) completed success, including application-images jobs 153426333566/153426706338: actual non-root container stack served Angular assets/deep links and verified same-origin health, JWT, idempotent payment, ledger and reconciliation. Latest smoke also asserted public Location and actual JS bundle. No Docker run in chat. Browser JavaScript acceptance remains pending.
- Kubernetes CI: Kubernetes CI #1 (49800693478): in_progress, pending Actual cluster creation, rollout, persistent storage and HTTP flow must be verified from completed CI; no local cluster run in chat.
- Attempt to add a live Angular proxy acceptance workflow was blocked by the editing tool; no workflow or test script was committed. Live proxy/browser validation remains pending.
- Maven/Docker not run directly in chat; inspect latest CI before asserting new features verified. Engineering Lab validation as recorded above; observed HTTP timings are scenario measurements, not benchmark or coverage percentages.

## Running

README has exact commands. Local Kubernetes: build the Compose application images, create kind cluster payment-engine with infrastructure/kubernetes/local/kind.yaml, load all three :local images, export trusted local credentials, bash infrastructure/kubernetes/local/deploy.sh, port-forward service/console 8080:8080 in kind-payment-engine. See kubernetes-local.md; no destructive cleanup on existing data. Full container mode: docker compose -f compose.yaml -f compose.apps.yaml up -d --build --wait --wait-timeout 240 console; open http://127.0.0.1:8080. Stop with the same -f arguments and down (no -v). Copy .env.example to .env and set distinct local passwords, docker compose up -d --wait payments-db ledger-db kafka, docker compose run --rm --no-deps kafka-init (including existing installations). Generate RSA keys and two distinct demo passwords per README, export .env and run both Maven spring-boot:run commands in separate terminals; unset signing key and demo passwords in processor terminal. Login at POST /api/v1/auth/token and send Authorization: Bearer for protected APIs. New POST returns 202; poll GET Location for eventual terminal status. Seed A BRL 1000, B zero, persistent volumes retain changes. Do not reset them unintentionally. End-to-end suite is for disposable stacks only; run_suite.py owns JVMs, stops/restarts Kafka, processor, payments-db and ledger-db, and uses a test-only launcher for the commit window. Local GET /api/v1/operations/ledger/reconciliation on 8082 and /api/v1/operations/payments/summary on 8081 provide read-only diagnostics. GET /api/v1/operations/ledger/payments/{paymentId} on 8082 provides authoritative per-payment state. New GET /api/v1/payments history (8081), GET /api/v1/accounts, /{id}, /{id}/statement (8082) as documented in README. Both services now expose GET /api/v1/operations/outbox and /{eventId}. Start Angular with cd frontend; npm ci; npm start; visit http://127.0.0.1:4200 after starting both authenticated services.

## Next concrete action

1. Inspect Kubernetes CI for 06b355d1c1e0552d50cf63d7f423b7e6d30593ae; verify actual image import, StatefulSets/PVCs, topic job, application rollouts, non-root UID and HTTP smoke; fix any actual failures. Then validate processor scale-out and controlled pod replacement with durable state preserved before proceeding to Jenkins. No production or browser acceptance claim.
2. Live proxy/browser acceptance remains pending; previous tool blocked workflow creation. Verify via permitted local/CI workflow before claiming browser integration. General authorized DLT replay, automated cross-service reconciliation and alerting remain later work; no public fault controls.
3. Continue Kubernetes, Jenkins, SonarQube/quality gates, Prometheus/Grafana/tracing, measured load tests and deployment documentation. Maintain granular commits and this checkpoint.

## Roadmap

- [x] Architecture, Java/Maven, Compose, PostgreSQL, Kafka, integration CI
- [x] Payment intake and request idempotency
- [x] Request outbox relay
- [x] Ledger, durable financial idempotency and concurrency (CI passed)
- [x] Kafka request/outcome consumers, outcome relay and projection (E2E #2 passed)
- [x] DLT for malformed/conflicting records (E2E #2 passed)
- [x] Real Kafka outage recovery, read-only reconciliation and backlog (CI passed)
- [x] Processor JVM and payment DB outage recovery, per-payment lookup (CI passed)
- [x] Precisely timed commit/ack crash, ledger DB outage and test-only original-event replay (E2E passed)
- [ ] Authorized operational replay and automated cross-service reconciliation
- [x] Payment history, accounts and statements (CI passed)
- [x] Event metadata APIs (CI passed)
- [x] Spring Security/JWT (CI passed)
- [x] Angular foundation/login/role-aware shell (CI passed)
- [x] Committed npm lockfile and reproducible CI install (CI passed)
- [x] API-backed dashboard (build and unit tests passed)
- [x] Transactions (build and 13 frontend tests passed)
- [ ] Live proxy/browser acceptance
- [x] Accounts & ledger (build and unit tests passed)
- [x] Event Monitor (build and unit tests passed)
- [x] Infrastructure (implemented; component CI evidence above)
- [x] Engineering Lab concurrent idempotency (backend E2E and Angular tests passed)
- [x] Engineering Lab balance contention (backend E2E and Angular tests passed)
- [x] Engineering Lab asynchronous processing (Angular and backend E2E passed)
- [x] Engineering Lab throughput/latency (Angular and backend E2E passed)
- [x] Engineering Lab presentation of external fault tests (historical evidence, CI status above)
- [x] JaCoCo reports and CI artifacts
- [ ] SonarQube and quality gates
- [x] Application containerization and full-stack Compose (Infrastructure CI #4/#5 and E2E #25 passed)
- [ ] Local Kubernetes baseline (implemented; CI status above)
- [ ] Kubernetes scale-out and pod recovery, Jenkins and observability
- [ ] Reproducible load tests, final validation and deployment docs

Public hosting, budget and deployment environment undecided. Never commit secrets or real financial data. Follow AGENTS.md.

## References

- [Architecture](../architecture/overview.md)
- [Business rules](../business-rules/payment-processing.md)
- [Event contracts](../event-contracts/payment-events-v1.md)
- [Ledger design](../architecture/financial-ledger.md)
- [Relay design](../architecture/outbox-relay.md)
- [Kafka flow](../architecture/kafka-payment-flow.md)
- [Reconciliation and recovery](../architecture/reconciliation-and-recovery.md)
- [Read APIs](../architecture/read-apis.md)
- [Event Monitor](../architecture/event-monitor.md)
- [Security](../architecture/security.md)
- [Operations console](../architecture/operations-console.md)
- [Container deployment](../architecture/container-deployment.md)
- [Local Kubernetes](../architecture/kubernetes-local.md)
