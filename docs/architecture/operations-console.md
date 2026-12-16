# Angular operations console

Status: initial implementation. See current-state.md for CI evidence.

## Workspace

Angular 21.2.0, Node.js 22.16.0, TypeScript 5.9.3, RxJS 7.8.2, SCSS and Vitest. Standalone components, strict compiler/template settings, lazy feature routing and functional HTTP interceptor/guards. No UI or chart library chosen. English UI, dark navy/teal visual identity, responsive login and console shell. Angular workspace located in frontend/. Direct versions and npm-generated transitive lockfile pinned. CI requires npm ci; temporary read-only lockfile export removed.

## Authentication and service routing

Use the existing Payment Service POST /api/v1/auth/token contract. Reactive login form sends credentials directly through the local same-origin development proxy; no prefilled passwords, signing keys or secrets in source. TokenResponse parsed into an in-memory signal-based session. JWT payload claims are parsed only for UI navigation and lifetime; signature/authorization remain backend responsibilities. Session cleared on expiry, explicit sign-out and current-session 401; page reload requires reauthentication. No localStorage/sessionStorage authentication token, cookie auth or refresh token. Transactions uses sessionStorage only for the fictional unconfirmed request body and idempotency key, scoped to the authenticated subject. No automatic financial request retry. Interceptor attaches bearer only to relative /payment-api/api/v1/ and /ledger-api/api/v1/ URLs, excluding login. It does not send credentials to external URLs.

Proxy /payment-api/** to 127.0.0.1:8081 and /ledger-api/** to 127.0.0.1:8082, removing prefixes. Local only, no changes to CORS. Production deployment requires an equivalent HTTPS reverse proxy, authentication hardening and rate limits per security.md.

## Navigation

Operator: Dashboard, Transactions, Accounts & ledger, Event Monitor, Engineering Lab, Infrastructure. Payment-only user: Transactions. Guards and hidden links improve UX but do not enforce backend access. Dashboard, Transactions and Accounts & ledger are connected to typed API clients; other modules are marked integration-pending. No mock financial figures or fake health signals. Both services remain independently owned; typed clients compose read models in the frontend without direct database access. Global operator counts must be labeled as global; scoped payment lists are not system-wide.

## Dashboard

Operator-only lazy route. Four read requests in parallel: payment summary, local ledger reconciliation, first five customer accounts and latest five caller-scoped payments. Each request has a 10-second timeout and independently captured failure; one unavailable service does not replace valid responses from another with fabricated zeros. Refresh is manual, bounded to one batch in flight, clears previous snapshots and displays the time of the last refresh attempt. No automatic polling. Global counts and scoped history are labeled explicitly. Reconciliation is local to the ledger database, includes the clearing account in signed totals and cannot prove cross-service integrity. Customer balance cards exclude clearing. Exact monetary strings are formatted without JavaScript Number coercion or rounding. Loading, empty, mismatch and unavailable states are explicit.

## Transactions

Both payment-enabled users may submit against known fictional account UUIDs, with positive decimal-string BRL amounts. Form validation matches backend decimal syntax and distinct UUID requirement. Use the backend as authoritative for account eligibility and balances. The frontend generates one UUID key per new intent, persists the exact request before dispatch in subject-scoped sessionStorage, and disables editing while acceptance is uncertain. No automatic POST retry. A valid HTTP 202 with ID and status confirms acceptance; retain the original draft on an error or inconclusive response. Retrying sends the same payload and key. Explicit abandonment requires risk acknowledgement, does not cancel an accepted payment, and can cause a new financial effect if a new key is submitted. The draft survives a reload in the same tab but not loss of browser storage; no tokens or credentials are persisted. This is a local fictional demo only.

Payment history is caller-scoped, ten rows per page, with optional status/account and half-open UTC date filters. Superseded reads are cancelled. Details show journal ID or rejection reason when present. A pending payment starts a watch with non-overlapping GET calls on a two-second interval, at most 30 seconds, cancelled on terminal result, error, selection change or destruction. Timeout leaves the last observed status unchanged; another manual watch is possible. No claim of financial failure from a transport error.

## Accounts & ledger

Operator-only lazy route; uses only the Transaction Processor via LedgerApi. List customer accounts ten per page with hasNext. Selecting one reads its authoritative balance and journal independently. Journal entries expose debit/credit, opening/payment kind, amount, currency, time, journal ID, optional payment ID and counterparty. Opening postings may refer to an internal clearing account; no clearing account detail is exposed. Rejected payments do not produce entries. Do not compute balances from partial or filtered statements; display the account endpoint decimal string directly. Each read has a 10-second timeout, explicit loading/empty/error state and cancellation of superseded requests. Selection resets statement filters; manual refresh preserves applied filters and page, and clears stale results. Filter direction and half-open UTC dates, with validation of reversed ranges, and paginate ten entries at a time. Balance and statement are separate observations, not an atomic snapshot across requests. No mutation or new library.

## Validation and next work

Frontend CI uses Node 22.16.0, installs from the committed lockfile, builds production output, runs Vitest and uploads build artifacts. Unit tests cover route redirect, session parsing and expiry, internal bearer attachment and logout. No browser acceptance of actual login/proxy/service integration yet. Typed clients and dashboard have HTTP-mocked tests for service paths, filter parameters, precision, partial failure and refresh. Check current CI and add live proxy/browser acceptance. Transaction tests cover exact decimal request, draft persistence/isolation, ambiguous retry with identical key/payload, filter parameters and terminal watch. Live proxy/browser acceptance is pending; an attempt to add a separate workflow was blocked by the editing tool. Accounts tests cover API paths, direction/date filters, pagination, decimal display, selection cancellation, refresh and independent failures. See checkpoint for CI evidence. Lab must remain bounded and isolated.
