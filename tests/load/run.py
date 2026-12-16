"""Run a fixed k6 workload against a fresh, isolated Linux Compose stack.

The runner never resets an existing project. No arbitrary target URL is accepted.
"""
import json
import os
from pathlib import Path
import subprocess
import time
import uuid
from resource_monitor import ResourceMonitor
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[2]
A = "44d56a27-c613-448d-8b31-95e4545d5dd9"
B = "ae6a2490-ef7f-4ec8-acaf-789322db9b6d"
BASE = "http://127.0.0.1:8080"
COUNT = 1000
IMAGE = "grafana/k6:0.57.0"


def command(args, **kwargs):
    return subprocess.run(args, cwd=ROOT, check=True, text=True, **kwargs)


def api(path, token=None, body=None, key=None, expected=200):
    headers = {}
    if token:
        headers["Authorization"] = "Bearer " + token
    if key:
        headers["Idempotency-Key"] = key
    data = None if body is None else json.dumps(body).encode()
    if data is not None:
        headers["Content-Type"] = "application/json"
    with urlopen(Request(BASE + path, data=data, headers=headers), timeout=20) as response:
        assert response.status == expected, (path, response.status)
        return json.load(response)


def main():
    assert os.environ.get("LOAD_DISPOSABLE_CONFIRM") == "true", "Explicit disposable-stack consent required"
    run_id = uuid.uuid4().hex
    project = "payment-load-" + run_id[:12]
    compose = ["docker", "compose", "-p", project, "-f", "compose.yaml", "-f", "compose.apps.yaml"]
    profile = os.environ.get('LOAD_RESOURCE_PROFILE', 'baseline')
    assert profile in ('baseline', 'compact', 'balanced'), 'Unknown resource profile'
    if profile != 'baseline':
        compose += ['-f', f'compose.resources-{profile}.yaml']
    scheduler = os.environ.get('LOAD_OUTBOX_MODE', 'default')
    assert scheduler in ('default', 'tuned'), 'Unknown outbox mode'
    if scheduler == 'tuned':
        compose += ['-f', 'compose.outbox-tuned.yaml']
    report = Path(os.environ.get("LOAD_REPORT_DIR", str(ROOT / "load-results"))).resolve()
    report.mkdir(parents=True, exist_ok=True)
    # A unique project name guarantees cleanup targets only this run's resources.
    # Fixed loopback ports intentionally cause startup to fail if another stack uses them.
    def db(service, sql):
        return command(compose + ["exec", "-T", service, "sh", "-ec",
            'PGPASSWORD="$POSTGRES_PASSWORD" psql -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -Atc "$1"',
            "psql", sql], capture_output=True, timeout=30).stdout.strip()

    def rows(service, sql):
        return db(service, sql).splitlines()

    monitor = ResourceMonitor(project, profile, report) if profile != 'baseline' else None
    try:
        if monitor:
            monitor.start()
        prebuilt = os.environ.get("LOAD_PREBUILT_IMAGES", "false")
        assert prebuilt in ("true", "false"), "Invalid prebuilt image flag"
        if prebuilt == "true":
            for image in ("payment-engine/payment-service:local",
                          "payment-engine/transaction-processor:local",
                          "payment-engine/operations-console:local"):
                command(["docker", "image", "inspect", "--format", "{{.Id}}", image], timeout=20)
        build_flag = "--no-build" if prebuilt == "true" else "--build"
        command(compose + ["up", "-d", build_flag, "--wait", "--wait-timeout", "240", "console"], timeout=900)
        token = api("/payment-api/api/v1/auth/token", body={
            "username": "local-demo", "password": os.environ["DEMO_OPERATOR_PASSWORD"],
        })["accessToken"]
        assert db("payments-db", "SELECT count(*) FROM payments") == "0"
        assert db("payments-db", "SELECT count(*) FROM payment_outbox") == "0"
        assert db("ledger-db", "SELECT count(*) FROM processed_payments") == "0"
        assert db("ledger-db", "SELECT count(*) FROM outcome_outbox") == "0"
        assert db("ledger-db", "SELECT count(*) FROM ledger_journal WHERE payment_id IS NOT NULL") == "0"
        assert db("ledger-db", f"SELECT balance FROM accounts WHERE id='{A}'") == "1000.00"
        assert db("ledger-db", f"SELECT balance FROM accounts WHERE id='{B}'") == "0.00"
        assert api("/ledger-api/api/v1/operations/ledger/reconciliation", token)["consistent"]
        command(["docker", "pull", IMAGE], timeout=180)
        env = dict(os.environ, LOAD_TOKEN=token, LOAD_RUN_ID=run_id)
        started = time.monotonic()
        result = subprocess.run(["docker", "run", "--rm", "--network", "host",
            "-e", "LOAD_TOKEN", "-e", "LOAD_RUN_ID",
            "-v", str(ROOT / "tests/load/payments.js") + ":/script.js:ro",
            IMAGE, "run", "--quiet", "/script.js"], cwd=ROOT, env=env,
            text=True, stdout=subprocess.PIPE, timeout=180)
        submission_elapsed = time.monotonic() - started
        (report / "k6-summary.json").write_text(result.stdout, encoding="utf-8")
        assert result.returncode == 0, f"k6 failed: {result.returncode}"
        summary = json.loads(result.stdout)
        metrics = summary["metrics"]
        assert metrics["confirmed_acceptances"]["values"]["count"] == COUNT
        assert metrics["iterations"]["values"]["count"] == COUNT
        deadline = time.monotonic() + 240
        while time.monotonic() < deadline:
            completed = db("payments-db", "SELECT count(*) FROM payments WHERE status='COMPLETED'")
            request_count = db("payments-db", "SELECT count(*) FROM payment_outbox WHERE published_at IS NOT NULL")
            outcome_count = db("ledger-db", "SELECT count(*) FROM outcome_outbox WHERE published_at IS NOT NULL")
            if (completed, request_count, outcome_count) == ("1000", "1000", "1000"):
                break
            time.sleep(2)
        else:
            raise AssertionError("Timed out waiting for all terminal projections and outbox markers")
        observed_elapsed = time.monotonic() - started
        # Verify exact identities, amounts, journal IDs and outcome event IDs across databases.
        payment_rows = rows("payments-db", "SELECT idempotency_key,id,journal_id,outcome_event_id FROM payments "
            f"WHERE status='COMPLETED' AND amount=1.00 AND currency='BRL' AND source_account_id='{A}' AND destination_account_id='{B}'")
        payments = dict((parts[0], tuple(parts[1:])) for parts in map(lambda row: row.split("|"), payment_rows))
        assert set(payments) == {f"load-{run_id}-{i}" for i in range(COUNT)}
        expected = {tuple(value) for value in payments.values()}
        assert len(expected) == COUNT
        ledger_rows = rows("ledger-db", "SELECT p.payment_id,p.journal_id,o.event_id FROM processed_payments p "
            "JOIN ledger_journal j ON j.id=p.journal_id AND j.payment_id=p.payment_id "
            "JOIN outcome_outbox o ON o.payment_id=p.payment_id "
            f"WHERE p.status='COMPLETED' AND p.amount=1.00 AND p.currency='BRL' "
            f"AND p.source_account_id='{A}' AND p.destination_account_id='{B}' "
            f"AND j.kind='PAYMENT' AND j.amount=1.00 AND j.currency='BRL' "
            f"AND j.debit_account_id='{A}' AND j.credit_account_id='{B}' "
            "AND o.event_type='PaymentCompleted' AND o.published_at IS NOT NULL")
        assert {tuple(row.split("|")) for row in ledger_rows} == expected
        assert len(ledger_rows) == COUNT
        body = {"sourceAccountId": A, "destinationAccountId": B, "amount": "1.00", "currency": "BRL"}
        for i in range(10):
            key = f"load-{run_id}-{i}"
            repeated = api("/payment-api/api/v1/payments", token, body, key, 202)
            assert repeated["id"] == payments[key][0] and repeated["status"] == "COMPLETED"
        for service, table in [("payments-db", "payments"), ("payments-db", "payment_outbox"),
                               ("ledger-db", "processed_payments"), ("ledger-db", "outcome_outbox")]:
            assert db(service, f"SELECT count(*) FROM {table}") == "1000", table
        assert db("payments-db", "SELECT count(*) FROM payment_outbox WHERE published_at IS NOT NULL") == "1000"
        assert db("ledger-db", "SELECT count(*) FROM ledger_journal WHERE payment_id IS NOT NULL") == "1000"
        assert db("ledger-db", "SELECT count(*) FROM ledger_entries WHERE payment_id IS NOT NULL") == "2000"
        assert db("ledger-db", f"SELECT balance FROM accounts WHERE id='{A}'") == "0.00"
        assert db("ledger-db", f"SELECT balance FROM accounts WHERE id='{B}'") == "1000.00"
        assert api("/ledger-api/api/v1/operations/ledger/reconciliation", token)["consistent"]
        if monitor:
            monitor.finish()
        evidence = {
            "resource_profile": profile,
            "outbox_mode": scheduler,
            "payments": COUNT, "journal_entries": 2000, "repeat_requests": 10,
            "source_balance": "0.00", "destination_balance": "1000.00",
            "reconciliation": True, "vus": 16,
            "submission_wall_seconds": submission_elapsed,
            "observed_completion_wall_seconds": observed_elapsed,
            "observed_completion_per_second": COUNT / observed_elapsed,
            "http_acceptance_per_second": metrics["confirmed_acceptances"]["values"]["rate"],
            "http_latency_ms": metrics["http_req_duration"]["values"],
            "http_error_rate": metrics["http_req_failed"]["values"]["rate"],
        }
        (report / "verified-result.json").write_text(json.dumps(evidence, indent=2), encoding="utf-8")
        print("PASS: k6 1000 accepted and settled, exact identities, 2000 entries, 10 repeats, drained outboxes, reconciled balances", flush=True)
        print(json.dumps(evidence), flush=True)
    except Exception:
        # Preserve targeted diagnostics before removing the disposable containers.
        # Do not dump docker inspect Config.Env or resolved Compose configuration.
        diagnostics = {}
        for args in (["ps", "-a", "--format", "json"],
                     ["logs", "--no-color", "--tail", "150", "kafka", "kafka-init"]):
            try:
                output = subprocess.run(compose + args, cwd=ROOT, text=True,
                                        stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                        timeout=30, check=False).stdout
                diagnostics[args[0]] = output
                print(output, flush=True)
            except subprocess.SubprocessError as exc:
                diagnostics[args[0]] = type(exc).__name__
        try:
            ids = command(compose + ["ps", "-aq"], capture_output=True, timeout=20).stdout.split()
            if ids:
                states = command(["docker", "inspect", "--format",
                    "{{.Name}} {{.State.Status}} exit={{.State.ExitCode}} oom={{.State.OOMKilled}}",
                    *ids], capture_output=True, timeout=20).stdout
                diagnostics["state"] = states
                print(states, flush=True)
        except subprocess.SubprocessError as exc:
            diagnostics["state"] = type(exc).__name__
        (report / "failure-diagnostics.json").write_text(json.dumps(diagnostics, indent=2))
        raise
    finally:
        try:
            if monitor:
                monitor.stop()
            if monitor:
                command(compose + ["ps", "-a"])
        finally:
            command(compose + ["down", "-v"], timeout=180)


if __name__ == "__main__":
    main()
