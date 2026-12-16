# Hardened local deployment boundary

Status: verified in Infrastructure CI #18 (49934329384, job 153905760765). This is a restricted single-host demo configuration, not a production payment system or public deployment.

Use compose.hardened.yaml together with compose.yaml and compose.apps.yaml. It removes host port bindings for both PostgreSQL instances and Kafka, keeps the console on 127.0.0.1:8080, forces the engineering lab off, and binds a hardened Nginx configuration read-only. Requires a Compose version supporting !reset. Build images on a capable host; optional compact/balanced and tuned overlays remain separate.

```sh
docker compose -f compose.yaml -f compose.apps.yaml -f compose.hardened.yaml up -d --build --wait --wait-timeout 240 console
# Stop without deleting persistent data:
docker compose -f compose.yaml -f compose.apps.yaml -f compose.hardened.yaml down
```

Do not combine this configuration with development JVMs that depend on published DB/broker ports. Do not publish the console directly to the Internet. No domain, certificate or hosting resource has been provisioned.

## Controls

- Nginx rate limits credential exchange to six requests/minute per immediate network peer with a burst of four, and the canonical payment collection route to ten requests/second with a burst of twenty. Limits are per peer, not per authenticated identity; collection reads also count. HTTP 429 means throttled. These are defense-in-depth controls, not a comprehensive abuse prevention system. A reverse proxy may aggregate all users under one peer; forwarded headers are deliberately not trusted. Review trusted proxy topology and enforce limits at ingress before any public exposure. Alternate paths and distributed clients require additional controls.
- Content Security Policy restricts scripts and connections to same origin, forbids framing and plugins; inline styles are allowed for Angular compatibility. X-Frame-Options, nosniff, referrer and permissions policies are set. Index remains no-store. Source-map URLs, lab namespace and non-allowlisted actuator routes are blocked.
- API JWT authorization remains authoritative. The second demo user cannot read operator endpoints. The two fictional payment accounts remain shared; there is no tenant isolation, public registration, token revocation or real payment integration.
- No telemetry, Jenkins, SonarQube or Kubernetes administration is published by this overlay. Do not expose administrative tools or demo credentials publicly. Credentials and signing keys remain environment supplied; use restricted secret storage and rotate on suspected compromise.

## Acceptance

Infrastructure CI first verifies the original disposable stack, then removes that CI-owned stack and starts a fresh hardened stack with the same images. Smoke and Chromium exercise payment and ledger flow again; targeted checks assert headers, absence of host infrastructure port bindings, role denial, lab/actuator blocks and login throttling. No load benchmark is run through the intentionally rate-limited gateway. The ordinary load profiles are unchanged.

## Before publishing

A trusted TLS ingress, firewall, host resource validation, backup/restore procedure, dependency/security review and access policy still need explicit decisions. A private invitation-only demo is preferable to distributing shared operator credentials. Do not expose arbitrary payment or fault controls to anonymous users. TLS/HSTS, proxy-aware throttling, request limits by identity and stronger identity lifecycle are not supplied by this overlay. No paid resources without owner approval.


Infrastructure CI #17 failed before startup because Maven Central could not resolve the pinned Spring Boot parent; Kubernetes #16 built and tested successfully. The infrastructure workflow now builds images serially with separate persistent BuildKit layer cache scopes and starts with --no-build. A cold cache still depends on external repositories. No security acceptance evidence from #17; rerun pending.

Infrastructure CI #18 passed all hardened smoke, Chromium and boundary tests; cache exports succeeded. Actual host, TLS and public access remain unverified.
