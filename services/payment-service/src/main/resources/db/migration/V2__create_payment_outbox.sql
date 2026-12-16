CREATE TABLE payment_outbox (
    event_id UUID PRIMARY KEY,
    payment_id UUID NOT NULL REFERENCES payments(id),
    event_type VARCHAR(64) NOT NULL,
    topic VARCHAR(128) NOT NULL,
    event_key VARCHAR(128) NOT NULL,
    payload JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    published_at TIMESTAMPTZ,
    CONSTRAINT uq_payment_outbox_type UNIQUE (payment_id, event_type)
);

CREATE INDEX ix_payment_outbox_pending
    ON payment_outbox (created_at, event_id)
    WHERE published_at IS NULL;
