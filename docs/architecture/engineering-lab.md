# Engineering Lab — first experiment

Status: implemented; actual validation evidence in current-state.md.

## Scope and isolation

Use only a fresh, idle, disposable local stack with fictional balances. Start Payment Service with ENGINEERING_LAB_ENABLED=true (false by default). GET /api/v1/operations/lab/availability requires operations scope and exposes only the boolean. This enables the console experiment, not a special payment API, backend request quota, cross-tab lock or isolation guarantee. Do not run concurrent clients. Preflight observations are independent and cannot establish an atomic snapshot. No public exposure, fault controls, reset, new account, shared database or automatic replay.

## Concurrent idempotency

Require explicit operator acknowledgement and a fresh preflight: zero payment counts and unpublished requests, A=1000.00, B=0.00, active BRL accounts and consistent ledger. Reserve one UUID key in caller-scoped sessionStorage before dispatch. No automatic retry; same key and exact decimal body for all 12 POSTs, bounded mergeMap concurrency four. Store only the run identity, no JWT/credentials. A reservation prevents another run in that tab; closing/reloading does not undo durable payments. A page reload loses the report but keeps the reservation within the tab. Inspect Transactions and Event Monitor for recovery. Do not clear persistent volumes to rerun.

Observe terminal projection with non-overlapping reads every two seconds for at most 30 seconds after submission. Require 12 confirmed HTTP 202 identities, all equal; one completed projection and authoritative ledger result matching journal ID; one debit and one credit journal statement entry for the payment; balances 999.00 and 1.00; one completed system-wide payment, no pending/rejected and consistent local reconciliation. Exact decimal strings, no floating point monetary calculations. A differing identity or observed financial mismatch fails; incomplete HTTP or verification evidence is inconclusive. A disabled/non-fresh preflight blocks before dispatch. Client-measured submission window and per-attempt duration include proxy/network latency and are not benchmark results.

## Validation

Angular tests use mocked responses to exercise disabled/non-fresh preflight, bounded concurrency, same key, successful verification and ambiguous acceptance. The existing disposable E2E suite additionally submits 12 real authenticated HTTP requests with four workers after the earlier scenarios, verifies exactly one payment/outbox/journal and two ledger entries, balance deltas and reconciliation. This verifies the backend scenario, not the browser or fresh-stack UI flow. The flag remains disabled during this E2E test because it uses ordinary authenticated payment APIs. See actual CI results in checkpoint. Distinct payment contention, throughput/latency measurements, live browser acceptance and controlled external outage experiments remain separate milestones.
