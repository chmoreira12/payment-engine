"""Verify the opt-in demo gateway; only against a disposable local stack."""
import json
import os
import subprocess
from smoke import request, api

FILES = ["docker", "compose", "-f", "compose.yaml", "-f", "compose.apps.yaml",
         "-f", "compose.hardened.yaml"]


def main():
    status, headers, _ = request("/transactions")
    assert status == 200
    for name, value in {
        "X-Frame-Options": "DENY",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
        "Cache-Control": "no-store",
    }.items():
        assert headers.get(name) == value, name
    assert "frame-ancestors 'none'" in headers["Content-Security-Policy"]
    assert "script-src 'self'" in headers["Content-Security-Policy"]
    assert request("/main.js.map")[0] == 404
    for service in ("payments-db", "ledger-db", "kafka", "payment-service", "transaction-processor"):
        cid = subprocess.check_output(FILES + ["ps", "-q", service], text=True).strip()
        bindings = json.loads(subprocess.check_output(
            ["docker", "inspect", "--format", "{{json .HostConfig.PortBindings}}", cid], text=True))
        assert not bindings, service
    token = api("/payment-api/api/v1/auth/token", body={
        "username": "second-demo", "password": os.environ["DEMO_PAYMENT_PASSWORD"],
    })["accessToken"]
    assert request("/ledger-api/api/v1/accounts", token=token)[0] == 403
    assert request("/payment-api/api/v1/operations/payments/summary", token=token)[0] == 403
    for path in ("/payment-api/api/v1/operations/lab", "/payment-api/api/v1/operations/lab/availability",
                 "/payment-api/actuator/prometheus", "/ledger-api/actuator/env"):
        assert request(path, token=token)[0] == 404, path
    # Browser and role checks run first, so throttling cannot obscure their results.
    codes = [request("/payment-api/api/v1/auth/token", body={
        "username": "invalid", "password": "invalid",
    })[0] for _ in range(8)]
    assert set(codes) <= {401, 429} and 429 in codes, codes
    print("PASS: hardened gateway headers, private infrastructure ports, role isolation, blocked lab and actuator routes, login throttling", flush=True)


if __name__ == "__main__":
    main()
