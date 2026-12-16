# Container deployment — local development decision

Status: verified in Infrastructure CI #4 and #5 (actual application-image build and HTTP smoke) and End-to-End CI #25. Chromium browser execution passed in Infrastructure CI #16 and #18. See the development checkpoint.

## Decision

Preserve the existing compose.yaml infrastructure-only mode and the host JVM/Angular development workflow. Use compose.apps.yaml as an explicit overlay for all three applications. Each service has an independent build context and image, so the same artifacts can later be deployed separately in Kubernetes. No shared financial database, credentials in build layers, or broker/control API changes.

| Image | Build | Runtime |
| --- | --- | --- |
| Payment Service | maven:3.9.11-eclipse-temurin-21 | eclipse-temurin:21.0.13.1_2-jre-jammy |
| Transaction Processor | maven:3.9.11-eclipse-temurin-21 | eclipse-temurin:21.0.13.1_2-jre-jammy |
| Operations Console | node:22.16.0-bookworm-slim | nginx:1.28.0-alpine |

Specific version tags are selected from Docker Hub image listings, not immutable digests. CI must verify the actual pulls and build. Maven dependency resolution and packaging retry at most three times with 15s/30s backoff and -U; the final failure remains a build failure. This addresses observed transient Maven Central HTTP 429, not permanent build errors. Maven packages runnable JARs with tests skipped during image build; Backend CI separately runs verification with Testcontainers. Angular uses the committed npm lockfile and copies only the browser production output. The runtime Java image includes curl for readiness checks; apt package versions are not digest-locked. Image scanning, refresh policy and digest locking remain future hardening.

## Startup and connectivity

Use the existing README credential generation without overwriting any existing .env or changing database passwords behind persistent volumes.

```sh
docker compose -f compose.yaml -f compose.apps.yaml up -d --build --wait --wait-timeout 240 console
docker compose -f compose.yaml -f compose.apps.yaml ps -a
```

The overlay uses internal service DNS and ports: payments-db:5432/payments, ledger-db:5432/ledger, kafka:29092, payment-service:8081 and transaction-processor:8082. Base PostgreSQL and Kafka health checks and topic initializer must succeed before the application containers start. The console waits for both application readiness probes. Only its port 8080 is published (127.0.0.1:8080); the original database/broker loopback mappings remain available for local tooling. Do not run host JVMs against the same demo database/consumer groups concurrently.

Nginx serves Angular static assets and SPA deep links; missing JS/CSS returns 404 and index.html is no-store. Same-origin API paths /payment-api/ and /ledger-api/ strip their prefix, forward authentication and idempotency headers, and return backend errors rather than the SPA shell. Relative payment Location is rewritten to the public prefix. Upstream retries are disabled. Nginx resolves service names at startup, so restart console if backend containers are recreated with changed IPs. The /healthz endpoint checks only Nginx; Spring Actuator readiness is not proof of all dependency health.

## Runtime boundaries

Java runtime UID/GID 10001, Nginx UID/GID 101; application root filesystems read-only with writable /tmp tmpfs, capabilities dropped and no-new-privileges. Build contexts allowlist source/build inputs. Secrets come from local .env at runtime only. Processor receives public JWT key and ledger DB password, not private signing key or demo login passwords. Console receives neither. The existing base infrastructure and application containers share the local Compose network; this is not production network isolation. The local demo uses plaintext and environment variables visible to authorized Docker administrators. Optional hardened loopback gateway is verified; TLS, external secret management, least-privilege DB grants, broker ACLs and image scanning remain outstanding. ENGINEERING_LAB_ENABLED remains false by default; no public fault controls.

Stop with docker compose -f compose.yaml -f compose.apps.yaml down. Do not add -v unless intentionally deleting a confirmed disposable environment. Use a separate project/ports for another isolated stack.

## Validation

Infrastructure CI retains its infrastructure-only smoke job and adds application-images on a separate disposable runner. Generate fresh credentials, build all three images, start the complete stack, check runtime UIDs, verify actual static JavaScript, SPA deep link, missing asset, readiness, unauthorized requests, JWT token exchange, proxied Location, duplicate idempotency key, eventual completed payment, exact balances and ledger reconciliation. Smoke uses Python HTTP, not browser JavaScript execution. Separate Chromium acceptance and optional hardened gateway acceptance passed in Infrastructure CI #18; no production capacity claim. Cleanup removes only that CI runner's disposable volumes. See current-state.md for actual CI results.
