CREATE INDEX ix_payments_scope_history ON payments (caller_scope, created_at DESC, id DESC);
CREATE INDEX ix_payments_scope_status_history ON payments (caller_scope, status, created_at DESC, id DESC);
