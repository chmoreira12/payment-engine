"""Verify actual scrape data and dashboard provisioning after disposable smoke."""
import base64
import json
import os
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request

COMPOSE = ["docker", "compose", "-f", "compose.yaml", "-f", "compose.apps.yaml",
           "-f", "compose.observability.yaml"]
PROM = "http://127.0.0.1:9090"
GRAFANA = "http://127.0.0.1:3000"


def get_json(url, headers=None):
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers or {}), timeout=15) as response:
        return json.load(response)


def eventually(read, valid, label, seconds=120):
    deadline = time.monotonic() + seconds
    last = None
    while time.monotonic() < deadline:
        try:
            last = read()
            if valid(last):
                return last
        except (OSError, ValueError, KeyError):
            pass
        time.sleep(3)
    raise AssertionError(f"Timed out waiting for {label}; last result: {last}")


def query(expression):
    params = urllib.parse.urlencode({"query": expression})
    response = get_json(PROM + "/api/v1/query?" + params)
    assert response["status"] == "success"
    return response["data"]["result"]


def single(expression, expected=None):
    def valid(rows):
        if len(rows) != 1:
            return False
        value = float(rows[0]["value"][1])
        return value == expected if expected is not None else value > 0
    eventually(lambda: query(expression), valid, expression)


def verify_security():
    for service, port in [("payment-service", 8081), ("transaction-processor", 8082)]:
        # Password expanded only within the target container.
        path = f"http://127.0.0.1:{port}/actuator/prometheus"
        def status(args):
            return subprocess.check_output(COMPOSE + ["exec", "-T", service, "sh", "-ec",
                'curl -sS --max-time 15 -o /dev/null -w "%{http_code}" ' + args + ' "$1"',
                "curl", path], text=True, timeout=25).strip()
        assert status("") == "401"
        assert status("-u metrics:invalid") == "401"
        assert status('-u "metrics:$METRICS_SCRAPE_PASSWORD"') == "200"
    print("PASS: both direct Prometheus endpoints require dedicated scrape credentials", flush=True)


def main():
    assert os.environ.get("GITHUB_ACTIONS") == "true", "Disposable CI stack required"
    verify_security()
    single("sum(up{job=~\"payment-service|transaction-processor\"})", 2)
    single('payment_engine_payments{status="completed"}', 1)
    single('payment_engine_payments{status="pending"}', 0)
    single('payment_engine_payments{status="rejected"}', 0)
    single('payment_engine_processed{status="completed"}', 1)
    single("sum(payment_engine_outbox_unpublished)", 0)
    single("sum(payment_engine_snapshot_available)", 2)
    single("payment_engine_ledger_consistent", 1)
    single("payment_engine_ledger_balance_mismatches", 0)
    single("payment_engine_ledger_inconsistent_payments", 0)
    single('sum(jvm_memory_used_bytes{area="heap"})')
    single("sum(http_server_requests_seconds_count)")
    single("sum(http_server_requests_seconds_bucket)")
    single("count(hikaricp_connections_active)")
    print("PASS: actual Prometheus scrapes, payment/ledger/outbox gauges, JVM, HTTP histogram and JDBC pool verified", flush=True)

    credential = base64.b64encode(("admin:" + os.environ["GRAFANA_ADMIN_PASSWORD"]).encode()).decode()
    headers = {"Authorization": "Basic " + credential}
    eventually(lambda: get_json(GRAFANA + "/api/health"), lambda result: result["database"] == "ok",
               "Grafana health")
    ds = eventually(lambda: get_json(GRAFANA + "/api/datasources/uid/payment-engine-prometheus", headers),
                    lambda result: result["url"] == "http://prometheus:9090", "provisioned datasource")
    assert ds["type"] == "prometheus"
    dashboard = eventually(lambda: get_json(GRAFANA + "/api/dashboards/uid/payment-engine-overview", headers),
                           lambda result: len(result["dashboard"]["panels"]) == 16,
                           "provisioned operations dashboard")
    assert dashboard["dashboard"]["title"] == "Payment Engine — Operations"
    params = urllib.parse.urlencode({"query": "sum(up)"})
    proxied = eventually(lambda: get_json(GRAFANA + "/api/datasources/proxy/uid/payment-engine-prometheus/api/v1/query?" + params, headers),
                         lambda result: result["status"] == "success" and
                         float(result["data"]["result"][0]["value"][1]) == 2,
                         "Grafana datasource query")
    assert proxied["status"] == "success"
    print("PASS: Grafana authenticated API, provisioned 16-panel dashboard and actual Prometheus datasource query", flush=True)


if __name__ == "__main__":
    main()
