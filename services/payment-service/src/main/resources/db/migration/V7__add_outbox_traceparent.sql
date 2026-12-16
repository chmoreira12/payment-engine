-- Optional W3C trace metadata, not part of the business event contract.
ALTER TABLE payment_outbox ADD COLUMN traceparent VARCHAR(55);
