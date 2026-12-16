CREATE INDEX ix_journal_debit_history ON ledger_journal (debit_account_id, created_at DESC, id DESC);
CREATE INDEX ix_journal_credit_history ON ledger_journal (credit_account_id, created_at DESC, id DESC);
