"""Verify the full container stack through its loopback HTTP entrypoint.

Only run against a fresh disposable Compose project. No browser execution.
"""
import json
import os
import re
import time
import urllib.error
import urllib.request
from urllib.parse import urlsplit
import uuid
from pathlib import Path

BASE = "http://127.0.0.1:8080"
A = "44d56a27-c613-448d-8b31-95e4545d5dd9"
B = "ae6a2490-ef7f-4ec8-acaf-789322db9b6d"


def request(path, body=None, token=None, key=None):
    headers = {}
    if token:
        headers["Authorization"] = "Bearer " + token
    if key:
        headers["Idempotency-Key"] = key
    data = None if body is None else json.dumps(body).encode()
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(BASE + path, data=data, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            return response.status, response.headers, response.read()
    except urllib.error.HTTPError as exc:
        return exc.code, exc.headers, exc.read()


def api(path, expected=200, **kwargs):
    status, headers, body = request(path, **kwargs)
    assert status == expected, (path, status)
    assert "json" in headers.get("Content-Type", ""), path
    return json.loads(body)


def main():
    status, headers, index = request("/")
    assert status == 200 and b"<pe-root" in index
    assert "no-store" in headers.get("Cache-Control", "")
    assert request("/transactions")[2] == index
    assets = re.findall(rb'(?:src|href)="([^"]+\.(?:js|css))"', index)
    assert any(path.endswith(b'.js') for path in assets), 'No JavaScript bundle in index'
    for path in assets:
        status, _, asset = request("/" + path.decode().lstrip("/"))
        assert status == 200 and asset and b"<pe-root" not in asset
    assert request("/missing-file.js")[0] == 404
    for prefix in ("/payment-api", "/ledger-api"):
        assert api(prefix + "/actuator/health/readiness")["status"] == "UP"
        assert request(prefix + "/actuator/prometheus")[0] == 404
        assert request(prefix + "/actuator/env")[0] == 404
    assert request("/payment-api/api/v1/payments")[0] == 401
    assert request("/ledger-api/api/v1/accounts")[0] == 401

    token = api("/payment-api/api/v1/auth/token", body={
        "username": "local-demo", "password": os.environ["DEMO_OPERATOR_PASSWORD"],
    })["accessToken"]
    if os.environ.get("HARDENED_GATEWAY") == "true":
        assert request("/payment-api/api/v1/operations/lab/availability", token=token)[0] == 404
    else:
        assert api("/payment-api/api/v1/operations/lab/availability", token=token)["enabled"] is False
    key = str(uuid.uuid4())
    body = {"sourceAccountId": A, "destinationAccountId": B, "amount": "5.00", "currency": "BRL"}
    path = "/payment-api/api/v1/payments"
    status, headers, raw = request(path, body=body, token=token, key=key)
    assert status == 202
    first = json.loads(raw)
    trace_id = headers.get('X-Trace-Id')
    location = urlsplit(headers["Location"])
    assert location.path == path + "/" + first["id"]
    assert not location.netloc or location.netloc == "127.0.0.1:8080"
    repeated = api(path, 202, body=body, token=token, key=key)
    assert first["id"] == repeated["id"]
    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        payment = api(path + "/" + first["id"], token=token)
        if payment["status"] != "PENDING":
            break
        time.sleep(1)
    else:
        raise AssertionError("Terminal projection not observed")
    assert payment["status"] == "COMPLETED" and payment["journalId"]
    ledger = api("/ledger-api/api/v1/operations/ledger/payments/" + first["id"], token=token)
    assert ledger["journalId"] == payment["journalId"] and ledger["status"] == "COMPLETED"
    assert api("/ledger-api/api/v1/accounts/" + A, token=token)["balance"] == "995.00"
    assert api("/ledger-api/api/v1/accounts/" + B, token=token)["balance"] == "5.00"
    assert api("/ledger-api/api/v1/operations/ledger/reconciliation", token=token)["consistent"]
    assert api(path + "?page=0&size=10", token=token)["totalElements"] == 1
    if os.environ.get("TRACE_ID_FILE"):
        assert trace_id and re.fullmatch(r"[0-9a-f]{32}", trace_id) and int(trace_id, 16) != 0
        Path(os.environ["TRACE_ID_FILE"]).write_text(trace_id, encoding="ascii")
    print("PASS: non-root container stack serves Angular assets and deep links; same-origin health, JWT, idempotent payment, ledger and reconciliation verified")


if __name__ == "__main__":
    main()
