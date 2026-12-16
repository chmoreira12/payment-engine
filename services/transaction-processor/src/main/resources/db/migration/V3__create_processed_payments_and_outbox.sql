CREATE TABLE processed_payments (
    payment_id UUID PRIMARY KEY,
    source_account_id UUID NOT NULL,
    destination_account_id UUID NOT NULL,
    amount NUMERIC(19,2) NOT NULL CHECK (amount > 0),
    currency VARCHAR(3) NOT NULL CHECK (currency = 'BRL'),
    status VARCHAR(16) NOT NULL,
    journal_id UUID UNIQUE REFERENCES ledger_journal(id),
    reason_code VARCHAR(40),
    processed_at TIMESTAMPTZ,
    CHECK (source_account_id <> destination_account_id),
    CHECK (
        (status = 'PROCESSING' AND journal_id IS NULL AND reason_code IS NULL AND processed_at IS NULL)
        OR (status = 'COMPLETED' AND journal_id IS NOT NULL AND reason_code IS NULL AND processed_at IS NOT NULL)
        OR (status = 'REJECTED' AND journal_id IS NULL AND reason_code IS NOT NULL AND processed_at IS NOT NULL)
    ),
    CHECK (reason_code IN ('ACCOUNT_NOT_FOUND', 'ACCOUNT_INACTIVE', 'CURRENCY_MISMATCH',
                           'INSUFFICIENT_FUNDS', 'BALANCE_LIMIT_EXCEEDED', 'ACCOUNT_NOT_ELIGIBLE'))
);

ALTER TABLE ledger_journal ADD CONSTRAINT fk_journal_payment
    FOREIGN KEY (payment_id) REFERENCES processed_payments(payment_id);

CREATE TABLE outcome_outbox (
    event_id UUID PRIMARY KEY,
    payment_id UUID NOT NULL UNIQUE REFERENCES processed_payments(payment_id),
    event_type VARCHAR(64) NOT NULL CHECK (event_type IN ('PaymentCompleted', 'PaymentRejected')),
    topic VARCHAR(128) NOT NULL,
    event_key VARCHAR(128) NOT NULL,
    payload JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    published_at TIMESTAMPTZ,
    failure_count BIGINT NOT NULL DEFAULT 0 CHECK (failure_count >= 0),
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX ix_outcome_outbox_due
    ON outcome_outbox (next_attempt_at, created_at, event_id)
    WHERE published_at IS NULL;
