# Angular operations console

Status: initial implementation. See current-state.md for CI evidence.

## Workspace

Angular 21.2.0, Node.js 22.16.0, TypeScript 5.9.3, RxJS 7.8.2, SCSS and Vitest. Standalone components, strict compiler/template settings, lazy feature routing and functional HTTP interceptor/guards. No UI or chart library chosen. English UI, dark navy/teal visual identity, responsive login and console shell. Angular workspace located in frontend/. Direct versions and npm-generated transitive lockfile pinned. CI requires npm ci; temporary read-only lockfile export removed.

## Authentication and service routing

Use the existing Payment Service POST /api/v1/auth/token contract. Reactive login form sends credentials directly through the local same-origin development proxy; no prefilled passwords, signing keys or secrets in source. TokenResponse parsed into an in-memory signal-based session. JWT payload claims are parsed only for UI navigation and lifetime; signature/authorization remain backend responsibilities. Session cleared on expiry, explicit sign-out and current-session 401; page reload requires reauthentication. No localStorage, sessionStorage, cookie auth or refresh token. No automatic financial request retry. Interceptor attaches bearer only to relative /payment-api/api/v1/ and /ledger-api/api/v1/ URLs, excluding login. It does not send credentials to external URLs.

Proxy /payment-api/** to 127.0.0.1:8081 and /ledger-api/** to 127.0.0.1:8082, removing prefixes. Local only, no changes to CORS. Production deployment requires an equivalent HTTPS reverse proxy, authentication hardening and rate limits per security.md.

## Navigation

Operator: Dashboard, Transactions, Accounts & ledger, Event Monitor, Engineering Lab, Infrastructure. Payment-only user: Transactions. Guards and hidden links improve UX but do not enforce backend access. Dashboard is connected to typed API clients; other modules are marked integration-pending. No mock financial figures or fake health signals. Both services remain independently owned; typed clients compose read models in the frontend without direct database access. Global operator counts must be labeled as global; scoped payment lists are not system-wide.

## Dashboard

Operator-only lazy route. Four read requests in parallel: payment summary, local ledger reconciliation, first five customer accounts and latest five caller-scoped payments. Each request has a 10-second timeout and independently captured failure; one unavailable service does not replace valid responses from another with fabricated zeros. Refresh is manual, bounded to one batch in flight, clears previous snapshots and displays the time of the last refresh attempt. No automatic polling. Global counts and scoped history are labeled explicitly. Reconciliation is local to the ledger database, includes the clearing account in signed totals and cannot prove cross-service integrity. Customer balance cards exclude clearing. Exact monetary strings are formatted without JavaScript Number coercion or rounding. Loading, empty, mismatch and unavailable states are explicit.

## Validation and next work

Frontend CI uses Node 22.16.0, installs from the committed lockfile, builds production output, runs Vitest and uploads build artifacts. Unit tests cover route redirect, session parsing and expiry, internal bearer attachment and logout. No browser acceptance of actual login/proxy/service integration yet. Typed clients and dashboard have HTTP-mocked tests for service paths, filter parameters, precision, partial failure and refresh. Check current CI and add live proxy/browser acceptance. Subsequent transaction creation must preserve the idempotency key on ambiguous retries. Lab must remain bounded and isolated.
