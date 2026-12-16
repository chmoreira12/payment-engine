CREATE INDEX ix_payment_outbox_history ON payment_outbox (created_at DESC, event_id DESC);
