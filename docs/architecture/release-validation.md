# Portfolio release validation checklist

This is an evidence checklist, not a production certification. No hosting, domain, paid service or public exposure is authorized by this document.

## Current evidence (2026-12-16)

- Backend #35, E2E #31, Kubernetes #13 passed on scheduler configuration changes.
- Infrastructure #13 passed actual protected metrics, connected tracing and Grafana queries.
- Load #4 passed baseline, compact and balanced resource profiles. Load #5 passed four cases; balanced tuned failed in Ubuntu package acquisition before workload. Dockerfile retry fix and new matrix run pending.
- SonarQube #1 established initial coverage/duplication baseline; new-code gate enforcement remains unverified.
- Frontend component tests and container static asset/API smoke are verified; real-browser acceptance still outstanding. Jenkins runtime verification remains deferred to owner.

## Before public deployment

1. Check latest successful builds and financial acceptance on the release candidate, including both tuned profiles or explicitly retain default scheduling. Record exact commits, run IDs and observed metrics; never substitute historical results for current execution.
2. Run a real-browser login, payment submission, status projection and ledger/reconciliation acceptance against an isolated stack; review console errors and responsive layout.
3. Review authorization, secrets, network bindings, rate limiting, HTTPS, dependency/security findings and operational exposure. Public demo must not expose fault injection, arbitrary load generators, unrestricted operator credentials, database/broker ports or telemetry administration. Use fictional data only. Choose demo access policy before publishing.
4. Produce local operation and study instructions, including startup/stop without deleting volumes, failure recovery, reconciliation and tracing. Clearly distinguish implemented, verified and deferred items.
5. Select hosting only after owner approval. Validate actual host memory including OS/Docker, disk, CPU, restart recovery, TLS and access controls with prebuilt images. Compact runtime budgets are not a guarantee for a 2 GiB VPS. Optional tooling may require separate capacity.
6. Run owner-deferred Jenkins locally and record result; review Sonar new-code quality policy and remaining coverage. Authorized operational replay, automated cross-service reconciliation and alerting remain future scope unless explicitly included.

Keep a release decision record with evidence and outstanding limitations. Do not claim production readiness or real payment network integration.
