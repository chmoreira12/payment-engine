# Event Monitor read model

Status: implemented, CI evidence in current-state.md.

Each service reads its own outbox. Both expose the same read-only endpoint paths, GET /api/v1/operations/outbox and GET /api/v1/operations/outbox/{eventId}. Request queries join the local payments table to enforce caller scope (authenticated JWT subject). Processor outcome queries are operations-wide and are restricted to the operations scope. No shared database, synchronous interservice dependency or common runtime module.

## Metadata

Each row returns eventId, paymentId, eventType, topic, eventKey, createdAt, publishedAt, failureCount, nextAttemptAt and state. State derives from persisted publication timestamp and failed attempt count:
- PENDING: unpublished, zero recorded failures.
- RETRY_PENDING: unpublished, at least one recorded failure. It may be due now or scheduled for later.
- PUBLISHED: publisher acknowledgement has been recorded durably. This does not establish consumer processing, offset commit or final payment state.

Do not reset failureCount after a successful retry; it is historical. A published row has no nextAttemptAt in the response. The row represents one durable event identity, not every Kafka record or publication attempt. Payload and exception details are intentionally omitted. DLT messages are not represented by these endpoints.

List filters: paymentId, state, from inclusive/to exclusive (ISO-8601 instants), page 0–10000, size 1–100 default 20. Sort by createdAt/eventId descending; return items/page/size/hasNext using size+1. Invalid ranges return 400, absent event detail returns 404. Pagination across requests is not a consistent snapshot. Each service has its own history index. All dynamic user values are bound SQL parameters; state selects fixed predicates.

## Acceptance

Integration tests inspect persisted pending/retry/published metadata and scope, with automatic scheduling disabled. Full E2E checks seven published request events and seven correlated outcomes after the resilience suite (six completions and one rejection), retained failure history, matching detail, pagination, no raw payload, no remaining pending events. These checks are not a broker audit or replay capability. No real customer data or public endpoint is authorized; both services require operations scope for these endpoints and bind to loopback by default.

The Angular Event Monitor now queries exact paymentId observations independently from the paginated lists, displaying both outboxes and the scoped payment projection alongside the authoritative ledger result. It distinguishes empty metadata, 404 and unavailable observations; no cross-service atomicity or automatic reconciliation verdict is implied. See operations-console.md and the checkpoint for frontend implementation and validation. Keep authorization and deployment restrictions in place; operational DLT inspection/replay, automated reconciliation, metrics and broker offsets are separate future features.
