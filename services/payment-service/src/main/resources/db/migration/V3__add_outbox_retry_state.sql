ALTER TABLE payment_outbox
    ADD COLUMN failure_count BIGINT NOT NULL DEFAULT 0 CHECK (failure_count >= 0),
    ADD COLUMN next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now();

DROP INDEX ix_payment_outbox_pending;

CREATE INDEX ix_payment_outbox_due
    ON payment_outbox (next_attempt_at, created_at, event_id)
    WHERE published_at IS NULL;
