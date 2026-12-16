# Angular operations console

Status: initial implementation. See current-state.md for CI evidence.

## Workspace

Angular 21.2.0, Node.js 22.16.0, TypeScript 5.9.3, RxJS 7.8.2, SCSS and Vitest. Standalone components, strict compiler/template settings, lazy feature routing and functional HTTP interceptor/guards. No UI or chart library chosen. English UI, dark navy/teal visual identity, responsive login and console shell. Angular workspace located in frontend/. Direct versions pinned; CI currently generates a lockfile artifact when absent. Commit the generated lockfile and enforce npm ci as next build housekeeping action.

## Authentication and service routing

Use the existing Payment Service POST /api/v1/auth/token contract. Reactive login form sends credentials directly through the local same-origin development proxy; no prefilled passwords, signing keys or secrets in source. TokenResponse parsed into an in-memory signal-based session. JWT payload claims are parsed only for UI navigation and lifetime; signature/authorization remain backend responsibilities. Session cleared on expiry, explicit sign-out and current-session 401; page reload requires reauthentication. No localStorage, sessionStorage, cookie auth or refresh token. No automatic financial request retry. Interceptor attaches bearer only to relative /payment-api/api/v1/ and /ledger-api/api/v1/ URLs, excluding login. It does not send credentials to external URLs.

Proxy /payment-api/** to 127.0.0.1:8081 and /ledger-api/** to 127.0.0.1:8082, removing prefixes. Local only, no changes to CORS. Production deployment requires an equivalent HTTPS reverse proxy, authentication hardening and rate limits per security.md.

## Navigation

Operator: Dashboard, Transactions, Accounts & ledger, Event Monitor, Engineering Lab, Infrastructure. Payment-only user: Transactions. Guards and hidden links improve UX but do not enforce backend access. Modules are marked integration-pending; no mock financial figures or fake health signals. Both services remain independently owned; future typed API clients compose read models in the frontend without direct database access. Global operator counts must be labeled as global; scoped payment lists are not system-wide.

## Validation and next work

Frontend CI uses Node 22.16.0, installs dependencies, builds production output, runs Vitest and uploads build/lockfile artifacts. Unit tests cover route redirect, session parsing and expiry, internal bearer attachment and logout. No browser acceptance of actual login/proxy/service integration yet. Add typed clients and live dashboard after checking current CI and committing lockfile. Subsequent transaction creation must preserve the idempotency key on ambiguous retries. Lab must remain bounded and isolated.
