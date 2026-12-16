CREATE TABLE accounts (
    id UUID PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    kind VARCHAR(16) NOT NULL CHECK (kind IN ('CUSTOMER', 'CLEARING')),
    active BOOLEAN NOT NULL,
    currency VARCHAR(3) NOT NULL CHECK (currency = 'BRL'),
    balance NUMERIC(19,2) NOT NULL DEFAULT 0,
    CONSTRAINT ck_account_balance CHECK (kind = 'CLEARING' OR balance >= 0),
    CONSTRAINT uq_account_currency UNIQUE (id, currency)
);

-- One immutable journal row represents exactly two equal and opposite postings.
CREATE TABLE ledger_journal (
    id UUID PRIMARY KEY,
    payment_id UUID UNIQUE,
    kind VARCHAR(16) NOT NULL CHECK (kind IN ('OPENING', 'PAYMENT')),
    debit_account_id UUID NOT NULL,
    credit_account_id UUID NOT NULL,
    amount NUMERIC(19,2) NOT NULL CHECK (amount > 0),
    currency VARCHAR(3) NOT NULL CHECK (currency = 'BRL'),
    created_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT ck_journal_accounts CHECK (debit_account_id <> credit_account_id),
    CONSTRAINT ck_journal_reference CHECK (
        (kind = 'OPENING' AND payment_id IS NULL) OR
        (kind = 'PAYMENT' AND payment_id IS NOT NULL)
    ),
    FOREIGN KEY (debit_account_id, currency) REFERENCES accounts(id, currency),
    FOREIGN KEY (credit_account_id, currency) REFERENCES accounts(id, currency)
);

CREATE VIEW ledger_entries AS
    SELECT id AS journal_id, payment_id, debit_account_id AS account_id,
           'DEBIT' AS direction, amount, currency, created_at FROM ledger_journal
    UNION ALL
    SELECT id AS journal_id, payment_id, credit_account_id AS account_id,
           'CREDIT' AS direction, amount, currency, created_at FROM ledger_journal;

CREATE FUNCTION reject_journal_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Ledger journal is append-only';
END;
$$;

CREATE TRIGGER ledger_journal_immutable
    BEFORE UPDATE OR DELETE ON ledger_journal
    FOR EACH ROW EXECUTE FUNCTION reject_journal_mutation();
