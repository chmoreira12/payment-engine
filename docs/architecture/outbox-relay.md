# Request outbox relay

Status: implemented; see the current development checkpoint for CI evidence.

## Decision

Use a bounded scheduled poller and PostgreSQL row locks instead of introducing a CDC connector or a distributed transaction coordinator at this stage. Each worker transaction locks one due unpublished event with FOR UPDATE SKIP LOCKED, publishes the stored JSON and source account key to the configured Kafka topic, waits for broker acknowledgement and records published_at. Multiple replicas can claim different rows. The scheduler invokes the transactional worker through a separate Spring bean, at most ten attempts per tick.

On an unconfirmed acknowledgement, increment failure_count and set next_attempt_at to five seconds later. A future poll retries the original event identity. Interruption or database errors roll back the current transaction. No successful payment status is produced by the relay.

## Consequences and limitations

- Atomic payment intake prevents losing the publication intent; Kafka send and database commit are not atomic together. A successful send followed by rollback or process termination may publish the same event more than once.
- Producer idempotence covers certain broker retries, not independent application-level republish attempts. The future processor must deduplicate durable financial effects by payment ID.
- Row locks and a database connection remain held during the send; timeouts bound the normal broker wait, but throughput is intentionally modest. If measurements justify it, evaluate leases or CDC and document their failure modes.
- Kafka orders records as appended within a partition; parallel workers and deferred retries can reorder payment requests relative to their creation times, even for the same source account. The ledger must protect balances with database locking, not assume chronological arrival.
- Five-second retry is fixed and indefinite for the demo. Alerting, age/backlog metrics, poison-event handling and operational intervention are future work. No production HA or exactly-once guarantee is implied.
- Tests disable the automatic scheduler to control worker execution. Tests use real PostgreSQL/Kafka for publication, simulate missing acknowledgement with a failing publisher, force a database rollback after real broker acknowledgement, and overlap two workers to exercise SKIP LOCKED. A real broker outage and abrupt process termination are still separate acceptance scenarios.

## Configuration

OUTBOX_SCHEDULER_ENABLED defaults to true; OUTBOX_DELAY_MS defaults to 1000. Kafka producer max.block.ms=5000, request.timeout.ms=5000 and delivery.timeout.ms=10000, acknowledgement wait=12 seconds, worker transaction timeout=25 seconds. Topic provisioning remains explicit.
