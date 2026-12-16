CREATE TABLE payments (
    id UUID PRIMARY KEY,
    caller_scope VARCHAR(100) NOT NULL,
    idempotency_key VARCHAR(128) NOT NULL,
    request_fingerprint VARCHAR(64) NOT NULL,
    source_account_id UUID NOT NULL,
    destination_account_id UUID NOT NULL,
    amount NUMERIC(19,2) NOT NULL CHECK (amount > 0),
    currency VARCHAR(3) NOT NULL CHECK (currency = 'BRL'),
    status VARCHAR(16) NOT NULL CHECK (status IN ('PENDING', 'COMPLETED', 'REJECTED')),
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT uq_payments_caller_key UNIQUE (caller_scope, idempotency_key),
    CONSTRAINT ck_payments_distinct_accounts CHECK (source_account_id <> destination_account_id),
    CONSTRAINT ck_payments_fingerprint CHECK (request_fingerprint ~ '^[0-9a-f]{64}$')
);

CREATE INDEX ix_payments_status_created_at ON payments (status, created_at);
