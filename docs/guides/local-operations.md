# Local operations guide

## 1. Choose a mode

Use a Linux workstation with Docker Engine, Compose v2 (including !reset for hardened mode), Git and OpenSSL. Build images on a machine with sufficient resources; the constrained profiles limit runtime containers only. Keep the system loopback-only and use fictional funds.

| Mode | Compose files after compose.yaml | Purpose |
| --- | --- | --- |
| Development infrastructure | None | Host JVMs and Angular development server |
| Full stack | compose.apps.yaml | Recommended first demonstration |
| Hardened | compose.apps.yaml, compose.hardened.yaml | Restricted local gateway, no host DB/broker ports |
| Compact / balanced | compose.apps.yaml, compose.resources-compact.yaml or compose.resources-balanced.yaml | Resource-constrained experiment |
| Tuned relay | Add compose.outbox-tuned.yaml | Optional faster terminal convergence |
| Observability | compose.apps.yaml, compose.observability.yaml, optionally compose.tracing.yaml | Metrics and connected traces, separate resource requirements |

Do not combine development host JVMs with the running full-stack services against the same database and consumer groups. Do not expose any of these modes directly to the Internet.

## 2. First launch

Clone https://github.com/chmoreira12/payment-engine.git and enter the repository. Check the current commit with git rev-parse HEAD. Generate a new local .env only if it does not already exist. These commands use GNU base64:

```bash
(
  set -eu
  umask 077
  test ! -e .env || { echo "Existing .env preserved"; exit 1; }
  keyfile=$(mktemp)
  trap 'rm -f "$keyfile"' EXIT
  openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$keyfile"
  set -C
  {
    printf 'PAYMENTS_DB_PASSWORD=%s\n' "$(openssl rand -hex 24)"
    printf 'LEDGER_DB_PASSWORD=%s\n' "$(openssl rand -hex 24)"
    printf 'DEMO_OPERATOR_PASSWORD=%s\n' "$(openssl rand -hex 24)"
    printf 'DEMO_PAYMENT_PASSWORD=%s\n' "$(openssl rand -hex 24)"
    printf 'JWT_PRIVATE_KEY=%s\n' "$(openssl pkcs8 -topk8 -nocrypt -in "$keyfile" -outform DER | base64 -w0)"
    printf 'JWT_PUBLIC_KEY=%s\n' "$(openssl pkey -in "$keyfile" -pubout -outform DER | base64 -w0)"
  } > .env
)
docker compose -f compose.yaml -f compose.apps.yaml up -d --build --wait --wait-timeout 240 console
docker compose -f compose.yaml -f compose.apps.yaml ps -a
```

Open http://127.0.0.1:8080. Sign in as local-demo using DEMO_OPERATOR_PASSWORD from your local .env (do not share it). The second-demo account uses DEMO_PAYMENT_PASSWORD and has payments-only access. Never paste keys or passwords into logs, screenshots or commits. Existing volume data requires its original database credentials.

## 3. Demonstrate one payment

On a fresh stack, account A starts with BRL 1000.00 and B with 0.00. In Transactions, choose Demo A to B and submit BRL 5.00. A valid request receives HTTP 202; watch for COMPLETED and a journal ID. On Accounts & ledger verify balances BRL 995.00 and 5.00 and the corresponding debit/credit entries. Dashboard reconciliation should report a consistent snapshot. On a used stack, compare before/after values rather than expecting initial balances. Inspect Event Monitor to correlate request/outcome event IDs and payment ID. Never treat HTTP 202 as settlement.

## 4. Stop and inspect

```bash
docker compose -f compose.yaml -f compose.apps.yaml logs --tail 100 payment-service transaction-processor kafka
docker compose -f compose.yaml -f compose.apps.yaml down
```

Use exactly the overlay combination used at startup. Do not add -v: that deletes the fictional financial history. Restart the console after backend container replacement if DNS resolution is stale. Check both backend readiness endpoints separately; console /healthz only measures Nginx availability.

## 5. Investigate a pending payment

1. Preserve the original payment ID and idempotency key; do not issue a new key merely because a response was lost.
2. Check application readiness, Kafka and database health. Inspect payment status and the request outbox publication metadata.
3. Inspect authoritative processor ledger outcome and outcome outbox metadata using Event Monitor. A DLT record is not proof that settlement failed.
4. Check reconciliation and the actual journal. If the processor committed but the projection is pending, investigate outcome delivery; never manually post an extra debit or credit.
5. Restore unavailable dependencies and observe retries. Authorized operational replay is not implemented. Use the CI-owned recovery suites for fault demonstrations, not manual destructive experiments on a retained database.

## 6. Optional tools and verification

- [Hardened gateway](../architecture/hardened-deployment.md): append the hardened overlay; no public ingress or TLS yet.
- [Resource profiles](../architecture/resource-profiles.md): use prebuilt images for actual small-host experiments; no host-wide memory guarantee.
- [Load testing](../architecture/load-testing.md): fresh isolated stack only; fixed 1000-payment workload consumes the seed balance.
- [Metrics](../architecture/observability.md) and [tracing](../architecture/tracing.md): optional local tooling, separate credentials and capacity.
- [Kubernetes](../architecture/kubernetes-local.md), [Jenkins](../architecture/jenkins-local.md), [SonarQube](../architecture/sonarqube-local.md): independent local demonstrations. Jenkins actual execution remains owner-deferred.

For host development and Maven/Angular unit/integration commands, see the root README. For CI evidence and remaining release constraints see [release validation](../architecture/release-validation.md). No hosting purchase or public exposure is authorized by this guide.
