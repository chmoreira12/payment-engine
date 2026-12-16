# Study roadmap — follow the implementation history

Study on a separate local clone or use git show <commit> and git diff <commit>^ <commit>. Never reset or rewrite main. Historical commits may use older contracts or depend on later fixes; execute the current main checkout for the integrated demo. The links below point to actual commits in chronological learning groups, not an exhaustive history.

| Stage | Commits (short SHA) | What to explain and practice |
| --- | --- | --- |
| 1. Domain and architecture | b432cce, ef61971, 5021a75 | Service ownership, money precision, lifecycle and versioned contracts. Draw the payment sequence without code. |
| 2. Spring foundations | 3a5c3ce, 5007fea, 1a5dbb3, 4121aaa, fc6b725, a4b63b8 | Independent Maven builds, dependency injection, profiles/configuration, persistence, Testcontainers, Kafka KRaft. |
| 3. Payment intake | 19c5495, 7183b9a, 57c4a21, b563331 | JPA constraints, transactional intent/outbox, caller-scoped keys, payload fingerprint, HTTP 202 vs 409. |
| 4. Outbox relay | c7d1b95, 199a9a8 | SKIP LOCKED, broker ack, retry, duplicate publication window and bounded workers. |
| 5. Ledger and concurrency | 14c14c0, 3f6799f, 07d4f77 | Immutable balanced journal, deterministic row locks, atomic balances and durable deduplication. Explain why partitioning alone is insufficient. |
| 6. Event-driven settlement | 6679069, 56fc39b, 485ac38, 90762e6 | Kafka consumer groups, version validation, retries/DLT, outcome projection, at-least-once vs single financial effect. |
| 7. Recovery and reconciliation | c8b7a40, 0045e31, 2ceb83d, 48fae52, cb1c1ad, 6326c50 | Broker/DB failures, crash after commit before ack, read-only audit and controlled replay. |
| 8. Read APIs and security | e43e3a7, a1db522, 54d3503, 1b382ca, e5a7221, d5f6b9d | Pagination, outbox investigation, JWT signature/issuer/audience, scopes and caller isolation. |
| 9. Angular | de84027, e0dba4f, e56002e, 924753a, 90b3742, 6bea9fe, a93fae7, 3a1770a | Typed API clients, RxJS, route guards, session and draft recovery, status polling and real read models. |
| 10. Engineering Lab | 27a7502, 6ae6762, 0c04d8a, 3075850, 813cc6a, b9ec7e8, 7a496cd, 87fd139 | Bounded concurrency and load, insufficient funds, backlog, HTTP acceptance versus verified settlement. |
| 11. Containers | e17beb2, 3f1f953, 01243e0, 0711e8d, b189060 | Multi-stage images, non-root runtime, readiness, proxy and same-origin routing. |
| 12. Kubernetes | af1e51b, 4393752, 06b355d, 4cd8cc0, 93328ca | Deployments, StatefulSets, PVCs, partition assignment and recovery, not HA. |
| 13. Quality and CI | d80aa27, bd8cc0d, 56493b1, dc5a9d1, 2370982, 8796a67 | JaCoCo vs Sonar gates, Jenkins stages and GitHub Actions. Execute Jenkins locally; initial gate is not verified new-code enforcement. |
| 14. Observability | 011d9e3, 7759401, e2d8cba, 0d47796, c8d4754, 866b82f, ca356e4 | Micrometer, Prometheus, Grafana, W3C trace context through durable outboxes, OTLP and Tempo. |
| 15. Performance | 664e7f4, 07f0e02, 7991a4f, ac97fce, 3813610, 46f4cc7, 33eb156, 4728c59 | k6, resource caps, sampled memory, scheduler tuning, shared image artifacts and comparison limits. |
| 16. Browser and gateway | 09d014e, dcf74f5, d7b258e, a23b124, b3aad2f | Chromium acceptance, CSP, throttling, port exposure, build cache and security boundaries. |

## Practice for interviews

For each stage, read the commit diff, trace the relevant production classes and tests, reproduce the expected behavior on an isolated stack, then explain the failure mode and tradeoff in your own words. Compare test evidence with the [financial invariants](../business-rules/payment-processing.md), [event contract](../event-contracts/payment-events-v1.md) and [architecture](../architecture/overview.md).

Be ready to answer: Why are there two databases? Why is HTTP 202 not success of settlement? What happens if Kafka is unavailable after a database commit? What if a consumer crashes before acknowledging? How do concurrent withdrawals avoid a negative balance? Why can a DLT event be misleading? How do you measure acceptance throughput separately from terminal completion? Why does tuned scheduling improve completion while potentially increasing HTTP latency? What are the limitations of one broker, shared demo accounts and an optional local gateway?

For measured evidence use [resource profiles](../architecture/resource-profiles.md) and [release validation](../architecture/release-validation.md). Do not describe this as a real Pix integration, production-grade banking system, exactly-once delivery, or a production performance benchmark. The strongest portfolio story is explaining why a specific guarantee follows from a transaction boundary and a real test.
