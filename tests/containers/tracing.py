"""Verify one real end-to-end trace in the disposable CI stack."""
import base64
import json
import os
import time
import urllib.request
from pathlib import Path

TEMPO = "http://127.0.0.1:3200"
GRAFANA = "http://127.0.0.1:3000"


def get_json(url, headers=None):
    with urllib.request.urlopen(
            urllib.request.Request(url, headers=headers or {"Accept": "application/json"}),
            timeout=10) as response:
        return json.load(response)


def spans_by_name(trace):
    rows = []
    for batch in trace.get("batches", trace.get("resourceSpans", [])):
        attrs = batch["resource"]["attributes"]
        service = next(a["value"]["stringValue"] for a in attrs if a["key"] == "service.name")
        for scope in batch.get("scopeSpans", []):
            rows.extend((service, span) for span in scope["spans"])
    return rows


def verify_chain(rows):
    expected = [
        ("payment-service", "payment.submit"),
        ("payment-service", "outbox.publish"),
        ("transaction-processor", "ledger.process"),
        ("transaction-processor", "outbox.publish"),
        ("payment-service", "payment.outcome.apply"),
    ]
    parents = [None]
    for service, name in expected:
        matches = [s for owner, s in rows if owner == service and s["name"] == name
                   and (parents[-1] is None or s.get("parentSpanId") == parents[-1])]
        if len(matches) != 1:
            return False
        span = matches[0]
        if span.get("status", {}).get("code") in (2, "STATUS_CODE_ERROR"):
            return False
        if parents[-1] is None and span.get("parentSpanId") not in (None, "", "0000000000000000"):
            return False
        parents.append(span["spanId"])
    return len(set(parents[1:])) == 5


def main():
    assert os.environ.get("GITHUB_ACTIONS") == "true", "Disposable CI stack required"
    trace_id = Path(os.environ["TRACE_ID_FILE"]).read_text(encoding="ascii").strip()
    deadline = time.monotonic() + 120
    rows = []
    while time.monotonic() < deadline:
        try:
            rows = spans_by_name(get_json(TEMPO + "/api/traces/" + trace_id))
            if verify_chain(rows):
                break
        except (OSError, ValueError, KeyError, StopIteration):
            pass
        time.sleep(3)
    else:
        raise AssertionError("Expected five connected spans; observed " +
                             str([(service, span.get("name")) for service, span in rows]))
    print("PASS: one actual Tempo trace spans both services and both durable outbox boundaries", flush=True)
    credential = base64.b64encode(("admin:" + os.environ["GRAFANA_ADMIN_PASSWORD"]).encode()).decode()
    headers = {"Authorization": "Basic " + credential, "Accept": "application/json"}
    ds = get_json(GRAFANA + "/api/datasources/uid/payment-engine-tempo", headers)
    assert ds["type"] == "tempo" and ds["url"] == "http://tempo:3200"
    trace = get_json(GRAFANA + "/api/datasources/proxy/uid/payment-engine-tempo/api/traces/" + trace_id, headers)
    assert verify_chain(spans_by_name(trace))
    print("PASS: Grafana provisioned Tempo datasource returns the same connected trace", flush=True)


if __name__ == "__main__":
    main()
