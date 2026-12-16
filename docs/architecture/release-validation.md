# Portfolio release validation checklist

This is an evidence checklist, not a production certification. No hosting, domain, paid service or public exposure is authorized by this document.

## Current evidence (2026-12-16)

- Backend #36, E2E #32, Kubernetes #14, Infrastructure #14 passed after signed apt retry changes.
- Infrastructure #13 passed actual protected metrics, connected tracing and Grafana queries.
- Load #4 passed all default profiles. Load #5 and #6 together verified both tuned profiles; #6 compact/default failed before workload due to Maven Central HTTP 429. Shared-image Load CI #7 passed all five cases; see resource-profiles.md for actual measurements.
- SonarQube #1 established initial coverage/duplication baseline; new-code gate enforcement remains unverified.
- Frontend component tests, actual Chromium and hardened gateway acceptance passed (Infrastructure CI #18). Jenkins runtime verification remains owner-deferred.

## Before public deployment

1. Check latest successful builds and financial acceptance on the release candidate, including both tuned profiles or explicitly retain default scheduling. Record exact commits, run IDs and observed metrics; never substitute historical results for current execution.
2. Run a real-browser login, payment submission, status projection and ledger/reconciliation acceptance against an isolated stack; review console errors and responsive layout.
3. Review authorization, secrets, network bindings, rate limiting, HTTPS, dependency/security findings and operational exposure. Public demo must not expose fault injection, arbitrary load generators, unrestricted operator credentials, database/broker ports or telemetry administration. Use fictional data only. Choose demo access policy before publishing.
4. Produce local operation and study instructions, including startup/stop without deleting volumes, failure recovery, reconciliation and tracing. Clearly distinguish implemented, verified and deferred items.
5. Select hosting only after owner approval. Validate actual host memory including OS/Docker, disk, CPU, restart recovery, TLS and access controls with prebuilt images. Compact runtime budgets are not a guarantee for a 2 GiB VPS. Optional tooling may require separate capacity.
6. Run owner-deferred Jenkins locally and record result; review Sonar new-code quality policy and remaining coverage. Authorized operational replay, automated cross-service reconciliation and alerting remain future scope unless explicitly included.

Keep a release decision record with evidence and outstanding limitations. Do not claim production readiness or real payment network integration.

## Browser acceptance implementation

Infrastructure CI runs pinned Python Playwright 1.51.0 with Chromium after the existing disposable smoke, metrics and trace checks. It starts at a protected deep link, logs in through the UI, verifies the dashboard reconciliation, submits BRL 7.00 through Angular, verifies the actual HTTP 202, terminal projection, history and both account statements (following smoke.py's BRL 5.00 transfer, expected balances 988.00 and 12.00), then signs out and checks the guarded route. Uncaught page errors fail the test. Desktop viewport only; responsive visual review and public access policy still pending. No credentials or browser traces are persisted. Verified in Infrastructure CI #16 and #18.


Infrastructure CI #16 (49878193564, job 153706358170) passed actual Chromium login, protected routes, submission, terminal projection, debit/credit statements, balances, reconciliation and logout. The hardened gateway overlay and additional browser/security acceptance passed Infrastructure CI #18. TLS ingress, access policy and actual host remain undecided.

## Local delivery evidence — 2026-12-16

Infrastructure CI #18 (49934329384, job 153905760765) verified serial Buildx builds, all three cache exports, original and hardened HTTP smoke and Chromium flows, actual metrics, Grafana/Tempo connected traces, hardened headers, no infrastructure host port bindings, role denial, blocked lab/actuator paths and login throttling. Kubernetes #16 (49880533010) verified local deployment and recovery. Load #7 (49876006374) verified all five workloads; Backend #36 and E2E #32 passed their applicable changes. These are component/workflow-specific results, not one monolithic release run. No new-code Sonar acceptance, actual VPS or public ingress verification.

The [local operations handbook](../guides/local-operations.md) and [study roadmap](../guides/study-roadmap.md) now provide owner-facing instructions. Actual execution on the owner's workstation and Jenkins remain outstanding. Responsive visual review, external dependency/image security review, TLS, ingress access policy, actual host sizing, backups and public deployment remain open. Recommended release posture: private, invitation-only demonstration initially; never distribute the operator credentials publicly. No hosting has been purchased.
