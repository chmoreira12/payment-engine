# API security — local demo

Status: implemented, verification evidence in current-state.md.

## Authentication

The Payment Service exposes POST /api/v1/auth/token with JSON username/password and issues a signed RS256 JWT on successful authentication. Two fixed fictional accounts are initialized from distinct environment passwords and encoded with BCrypt in memory. No persisted user registration, default credentials or credential logging. The operator username local-demo deliberately preserves the existing demo scope; second-demo exercises isolation. Use generated 16–72 UTF-8 byte passwords, not real credentials.

The issuer holds a PKCS#8 RSA private key and X.509 public key encoded as base64 DER. The processor receives only the public verification key. Both services require at least 2048-bit RSA, verify RS256 signature, issuer payment-engine, audience payment-engine-api, required expiration, timestamp validity and one of the two known subjects. Tokens expire after 900 seconds (Spring's timestamp validator allows its normal clock skew). Scopes derive from the authenticated server-side account; no client-controlled claims. The token response disables caching. Credentials and keys are supplied through environment configuration; test keys and passwords are generated for each isolated run. Never commit or display secrets.

## Authorization

| Endpoint | Access |
| --- | --- |
| GET /actuator/health, /health/liveness, /health/readiness under actuator | Anonymous minimal health |
| POST /api/v1/auth/token (Payment Service) | Anonymous credential exchange |
| POST /api/v1/payments and GET /api/v1/payments or /{id} | payments |
| GET /api/v1/operations/** on either service | operations |
| GET /api/v1/accounts and descendants on processor | operations |
| Other routes and methods | Denied |

local-demo has payments and operations; second-demo has payments only. Payment creation, idempotency key, list, find and request outbox read scope derive from the authenticated subject, not a header or query. Missing/out-of-scope payment or request event returns 404. Operations summary and processor ledger/outbox queries are deliberately system-wide privileged views. Both payment users may submit against the shared fictional accounts; no per-account ownership or financial tenant isolation is claimed.

Stateless Spring Security resource servers accept explicit Authorization: Bearer only, no cookie session, form login or HTTP Basic. CSRF is disabled for the bearer-only API; do not add cookie authentication without reconsidering CSRF. No cross-origin browser access enabled; Angular should use a same-origin development/deployment proxy. Return 401 for missing/invalid token or invalid login and 403 for insufficient permission. Error dispatch allowed for standard HTTP error responses.

## Limits and validation

Loopback-only local demo. No public deployment: TLS, external identity provider/OIDC, refresh/revocation, secret storage/rotation, production network isolation, Kafka ACLs and account ownership policy are not implemented. Optional local gateway throttling and removal of infrastructure host port bindings are verified. JWTs remain usable until expiry; do not persist tokens in browser localStorage. Do not transmit real data or credentials over unencrypted HTTP. The custom demo token exchange is not a standards-compliant OAuth authorization server. Separate private/public keys preserve issuer boundary, but a compromised issuer can mint tokens. Future deployment needs HTTPS, rate limits, secure identity and key lifecycle. General replay/fault endpoints are not exposed.

Backend CI generates RSA key pairs and passwords at runtime for Testcontainers tests. E2E CI masks generated private key/passwords and strips signing/login secrets from the processor subprocess environment. Tests check real login, missing/invalid JWT, tampered signature, expiration, wrong issuer/audience, role denial, cross-caller isolation and reuse of the same idempotency key by distinct subjects. The full prior resilience suite remains in place. See checkpoint for actual CI status.


An optional [hardened local deployment boundary](hardened-deployment.md) adds gateway security headers, login throttling and removes host infrastructure ports. It remains loopback-only; public TLS/identity/access policy are outstanding. Infrastructure CI #18 verified hardened boundary and Chromium acceptance.
