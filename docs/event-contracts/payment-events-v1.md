# Payment events v1

Status: proposed contract. Examples use fictional identifiers.

## Topics and consumers

| Topic | Producer | Consumer group | Key |
| --- | --- | --- | --- |
| payments.requested.v1 | payment-service | transaction-processor-v1 | sourceAccountId |
| payments.outcomes.v1 | transaction-processor | payment-service-v1 | paymentId |

The development baseline uses three partitions per primary and .dlt topic, one broker, and replication factor one. The .dlt topics are payments.requested.v1.dlt and payments.outcomes.v1.dlt; failed records retain their original key and value. These are local demonstration settings, not production durability settings. Use UTF-8 JSON. Topic provisioning must be explicit. DLT records are operational artifacts and must not trigger automatic financial reposting.

## Envelope

All events contain eventId (UUID), eventType, schemaVersion (integer), occurredAt (UTC ISO-8601 timestamp), paymentId (UUID) and payload. Use paymentId as the business correlation identifier. Event IDs remain stable across outbox publication retries. Propagate trace context through Kafka headers separately.

### PaymentRequested

```json
{
  "eventId": "10a9ce21-5b2e-4f1c-92a2-8bc203ad23f0",
  "eventType": "PaymentRequested",
  "schemaVersion": 1,
  "occurredAt": "2026-12-15T20:00:00Z",
  "paymentId": "06fc98f4-7297-4895-99df-d095cb89ab9b",
  "payload": {
    "sourceAccountId": "44d56a27-c613-448d-8b31-95e4545d5dd9",
    "destinationAccountId": "ae6a2490-ef7f-4ec8-acaf-789322db9b6d",
    "amount": "500.00",
    "currency": "BRL"
  }
}
```

### PaymentCompleted

```json
{
  "eventId": "f5214f22-d38d-4928-b746-159be4d27c87",
  "eventType": "PaymentCompleted",
  "schemaVersion": 1,
  "occurredAt": "2026-12-15T20:00:01Z",
  "paymentId": "06fc98f4-7297-4895-99df-d095cb89ab9b",
  "payload": {
    "journalId": "87c1f2c5-e215-4822-8a74-4ff6c8528758"
  }
}
```

### PaymentRejected

Same envelope with eventType PaymentRejected and payload containing reasonCode. Initial codes: ACCOUNT_NOT_FOUND, ACCOUNT_INACTIVE, CURRENCY_MISMATCH, INSUFFICIENT_FUNDS, BALANCE_LIMIT_EXCEEDED, ACCOUNT_NOT_ELIGIBLE (a system clearing account is not a customer payment account). Structural contract failures are technical errors, not business rejections.

## Consumption rules

- Validate the envelope, event type, schema version, identifiers and payload before processing.
- Use durable database uniqueness and atomic transactions for deduplication. Kafka producer idempotence alone does not guarantee a single financial effect.
- Acknowledge only after the local transaction commits. Redelivery is expected and must be safe.
- Retry transient infrastructure errors with bounded backoff. Quarantine malformed or unsupported events. Confirm DLT publication before acknowledging a recovered record.
- Replaying a failed event requires preserving the original payment identity and checking durable processing state. Never synthesize a new payment ID merely to bypass deduplication.
- Do not regress terminal payment states on late or duplicate outcomes. Conflicting outcomes require investigation.

## Evolution

Version 1 contracts will be backed by producer and consumer tests. Additive optional fields can be introduced compatibly; breaking changes require a new contract version and an explicit migration strategy. No production or regulatory interoperability is implied.
