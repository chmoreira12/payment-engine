# Read APIs

Status: implemented; see current-state.md for validation.

Payment Service exposes GET /api/v1/payments, scoped to the authenticated JWT subject, with optional status, accountId (source or destination), from and to. Uses JPA Specifications and a PageRequest sorted by createdAt and id descending, with database indexes for scoped and scoped-status history. Returns explicit DTOs, not serialized entities. No caller-controlled scope. Authentication supplies the subject; the caller cannot override it.

Transaction Processor exposes GET /api/v1/accounts, GET /api/v1/accounts/{id}, GET /api/v1/accounts/{id}/statement. Reads its own accounts and journal; no shared database. Clearing accounts are excluded from customer account access. Statement uses parameterized UNION ALL of debit and credit sides, includes journal/payment IDs, kind, counterparty, direction, exact decimal amount and timestamp. Opening posting has no payment ID. Rejected payments have no journal and are visible in payment history, not statements. Indexes cover debit/credit account and creation order. Account existence and statement query share a read-only repeatable-read transaction. Account listing is ordered by UUID; statements by timestamp and journal ID descending.

Page index starts at zero (maximum 10000), size defaults to 20 (maximum 100); invalid ranges produce 400. Dates are ISO-8601 instants and half-open [from,to). Payment page has totals; ledger pages use size+1 to report hasNext without a count query. No consistent snapshot across independent HTTP page requests; use cursor pagination if workload demands it. No financial mutation or replay endpoint introduced. Authenticated local demo only: payment history requires payments scope, ledger reads require operations scope.

HTTP acceptance checks seven payments (six completed, one rejected), customer balances BRL 350.00/650.00, paired journal identities, opening credit, pagination/filter counts, invalid query rejection and reconciliation after the complete resilience suite. Tests in CI use disposable infrastructure. Do not claim results before CI evidence.
