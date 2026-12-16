-- Optional W3C trace metadata, not part of the business event contract.
ALTER TABLE outcome_outbox ADD COLUMN traceparent VARCHAR(55);
