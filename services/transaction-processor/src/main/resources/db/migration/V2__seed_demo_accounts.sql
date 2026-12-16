-- Fictional accounts. Signed balances are credits minus debits.
INSERT INTO accounts (id, name, kind, active, currency)
VALUES ('00000000-0000-4000-8000-000000000001', 'Demo funding clearing', 'CLEARING', true, 'BRL'),
       ('44d56a27-c613-448d-8b31-95e4545d5dd9', 'Demo account A', 'CUSTOMER', true, 'BRL'),
       ('ae6a2490-ef7f-4ec8-acaf-789322db9b6d', 'Demo account B', 'CUSTOMER', true, 'BRL');

INSERT INTO ledger_journal (id, kind, debit_account_id, credit_account_id, amount, currency, created_at)
VALUES ('00000000-0000-4000-8000-000000000002', 'OPENING',
        '00000000-0000-4000-8000-000000000001', '44d56a27-c613-448d-8b31-95e4545d5dd9',
        1000.00, 'BRL', now());

UPDATE accounts SET balance = -1000.00 WHERE id = '00000000-0000-4000-8000-000000000001';
UPDATE accounts SET balance = 1000.00 WHERE id = '44d56a27-c613-448d-8b31-95e4545d5dd9';
