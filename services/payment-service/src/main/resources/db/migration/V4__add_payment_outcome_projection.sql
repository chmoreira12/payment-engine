ALTER TABLE payments
    ADD COLUMN journal_id UUID,
    ADD COLUMN reason_code VARCHAR(40),
    ADD COLUMN outcome_event_id UUID UNIQUE;

ALTER TABLE payments ADD CONSTRAINT ck_payment_outcome CHECK (
    (status = 'PENDING' AND journal_id IS NULL AND reason_code IS NULL AND outcome_event_id IS NULL)
    OR (status = 'COMPLETED' AND journal_id IS NOT NULL AND reason_code IS NULL AND outcome_event_id IS NOT NULL)
    OR (status = 'REJECTED' AND journal_id IS NULL AND reason_code IS NOT NULL AND outcome_event_id IS NOT NULL)
);
