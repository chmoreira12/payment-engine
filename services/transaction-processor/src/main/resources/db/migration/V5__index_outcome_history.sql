CREATE INDEX ix_outcome_outbox_history ON outcome_outbox (created_at DESC, event_id DESC);
