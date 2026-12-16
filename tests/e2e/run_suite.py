"""Own the JVM processes for the isolated, disposable End-to-End CI stack."""

import contextlib
from datetime import datetime
from math import ceil
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
import json
import os
import tempfile
import zipfile
from pathlib import Path
import subprocess
import time
import urllib.error
import urllib.request
import uuid

from payment_flow import (SOURCE, DESTINATION, REQUEST_TOPIC, db, http, await_status,
                          produce, auth_headers, login, main as payment_flow)


class Service:
    def __init__(self, name, port, log):
        self.name = name
        self.port = port
        self.log = log
        self.process = None

    def launch(self, command=None):
        assert self.process is None
        if command is None:
            command = ["java", "-jar", f"services/{self.name}/target/{self.name}-0.1.0-SNAPSHOT.jar"]
        with open(self.log, "a", encoding="utf-8") as output:
            env = os.environ.copy()
            if self.name == "transaction-processor":
                for name in ("JWT_PRIVATE_KEY", "DEMO_OPERATOR_PASSWORD", "DEMO_PAYMENT_PASSWORD"):
                    env.pop(name, None)
            self.process = subprocess.Popen(command, stdout=output, stderr=subprocess.STDOUT, env=env)

    def start(self, command=None):
        self.launch(command)
        self.await_health()

    def await_health(self):
        deadline = time.monotonic() + 90
        while time.monotonic() < deadline:
            if self.process.poll() is not None:
                raise AssertionError(f"{self.name} exited during startup")
            try:
                with urllib.request.urlopen(
                        f"http://127.0.0.1:{self.port}/actuator/health", timeout=3) as response:
                    if response.status == 200:
                        return
            except (OSError, urllib.error.URLError):
                pass
            time.sleep(1)
        raise AssertionError(f"{self.name} did not become healthy")

    def stop(self, abrupt=False):
        process = self.process
        if process is None:
            return
        try:
            if process.poll() is None:
                if abrupt:
                    process.kill()
                else:
                    process.terminate()
                try:
                    process.wait(timeout=15)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait(timeout=10)
        finally:
            self.process = None


def processor_recovery(processor):
    # Kill the actual JVM before delivering a new request; this tests downtime
    # and restart, not a precisely timed crash between DB commit and Kafka ack.
    processor.stop(abrupt=True)
    body = {"sourceAccountId": SOURCE, "destinationAccountId": DESTINATION,
            "amount": "25.00", "currency": "BRL"}
    status, pending = http("/api/v1/payments", body, "processor-outage-" + str(uuid.uuid4()))
    assert status == 202 and pending["status"] == "PENDING", pending
    payment_id = str(uuid.UUID(pending["id"]))
    deadline = time.monotonic() + 45
    while time.monotonic() < deadline:
        if db("payments-db", f"SELECT published_at IS NOT NULL FROM payment_outbox WHERE payment_id = '{payment_id}'") == "t":
            break
        time.sleep(0.5)
    else:
        raise AssertionError("Request was not published while processor was down")
    assert db("ledger-db", f"SELECT count(*) FROM processed_payments WHERE payment_id = '{payment_id}'") == "0"
    assert http("/api/v1/payments/" + payment_id)[1]["status"] == "PENDING"
    print("PASS: request remains pending after processor JVM termination", flush=True)

    processor.start()
    assert await_status(payment_id, "COMPLETED")["journalId"]
    assert db("ledger-db", f"SELECT count(*) FROM ledger_journal WHERE payment_id = '{payment_id}'") == "1"
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{SOURCE}'") == "425.00"
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{DESTINATION}'") == "575.00"
    print("PASS: restarted processor consumes queued request and settles once", flush=True)


def payment_database_recovery():
    key = "database-outage-" + str(uuid.uuid4())
    body = {"sourceAccountId": SOURCE, "destinationAccountId": DESTINATION,
            "amount": "25.00", "currency": "BRL"}
    subprocess.run(["docker", "compose", "stop", "-t", "10", "payments-db"],
                   check=True, timeout=30)
    try:
        req = urllib.request.Request("http://127.0.0.1:8081/api/v1/payments",
                                     data=json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json", "Idempotency-Key": key, **auth_headers()})
        try:
            with urllib.request.urlopen(req, timeout=45) as response:
                raise AssertionError(f"Payment unexpectedly accepted during DB outage: {response.status}")
        except urllib.error.HTTPError as exc:
            assert 500 <= exc.code < 600, exc.code
        # A timeout is not an affirmative acceptance either. Inspect the durable
        # database after recovery before deciding whether retry created anything.
        except TimeoutError:
            pass
    finally:
        subprocess.run(["docker", "compose", "up", "-d", "--wait", "--wait-timeout", "120", "payments-db"],
                       check=True, timeout=150)

    assert db("payments-db", f"SELECT count(*) FROM payments WHERE idempotency_key = '{key}'") == "0"
    status, accepted = http("/api/v1/payments", body, key)
    assert status == 202, accepted
    payment_id = str(uuid.UUID(accepted["id"]))
    assert await_status(payment_id, "COMPLETED")["journalId"]
    assert db("payments-db", f"SELECT count(*) FROM payments WHERE idempotency_key = '{key}'") == "1"
    assert db("ledger-db", f"SELECT count(*) FROM ledger_journal WHERE payment_id = '{payment_id}'") == "1"
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{SOURCE}'") == "400.00"
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{DESTINATION}'") == "600.00"
    print("PASS: payment database outage prevents durable acceptance; same key succeeds after recovery", flush=True)


def commit_window_recovery(processor):
    processor.stop()
    body = {"sourceAccountId": SOURCE, "destinationAccountId": DESTINATION,
            "amount": "25.00", "currency": "BRL"}
    status, pending = http("/api/v1/payments", body, "commit-window-" + str(uuid.uuid4()))
    assert status == 202 and pending["status"] == "PENDING", pending
    payment_id = str(uuid.UUID(pending["id"]))

    # Use only compiled test classes plus the exact application dependencies.
    # No fault endpoint or crash flag is added to the production application.
    target = Path("services/transaction-processor/target").resolve()
    with tempfile.TemporaryDirectory(prefix="commit-window-") as temp:
        directory = Path(temp)
        with zipfile.ZipFile(target / "transaction-processor-0.1.0-SNAPSHOT.jar") as archive:
            for entry in archive.namelist():
                if entry.startswith("BOOT-INF/lib/") and entry.endswith(".jar"):
                    archive.extract(entry, directory)
        classpath = os.pathsep.join([str(target / "test-classes"), str(target / "classes"),
                                     str(directory / "BOOT-INF/lib/*")])
        crash_marker = directory / "crash.txt"
        replay_marker = directory / "replay.txt"

        def command(marker, crash):
            return ["java", "-cp", classpath, "io.paymentengine.acceptance.CommitWindowHarness",
                    "--processor.messaging.enabled=false",
                    f"--processor.outbox.scheduler.enabled={str(not crash).lower()}",
                    f"--acceptance.payment-id={payment_id}", f"--acceptance.marker={marker}",
                    f"--acceptance.crash={str(crash).lower()}"]

        processor.launch(command(crash_marker, True))
        assert processor.process.wait(timeout=120) == 73, "Expected deliberate post-commit halt"
        processor.stop()
        original_record = crash_marker.read_text()
        assert db("ledger-db", f"SELECT status FROM processed_payments WHERE payment_id = '{payment_id}'") == "COMPLETED"
        journal = db("ledger-db", f"SELECT id FROM ledger_journal WHERE payment_id = '{payment_id}'")
        event_id = db("ledger-db", f"SELECT event_id FROM outcome_outbox WHERE payment_id = '{payment_id}'")
        assert journal and event_id
        assert db("ledger-db", f"SELECT published_at IS NULL FROM outcome_outbox WHERE payment_id = '{payment_id}'") == "t"
        assert http("/api/v1/payments/" + payment_id)[1]["status"] == "PENDING"
        assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{SOURCE}'") == "375.00"
        print("PASS: JVM halted after real ledger commit and before listener return", flush=True)

        processor.start(command(replay_marker, False))
        deadline = time.monotonic() + 90
        while not replay_marker.exists() and time.monotonic() < deadline:
            time.sleep(0.5)
        assert replay_marker.exists(), "Expected original Kafka record to be redelivered"
        assert replay_marker.read_text() == original_record, "Expected identical topic, partition and offset"
        assert await_status(payment_id, "COMPLETED")["journalId"] == journal
        assert db("ledger-db", f"SELECT count(*) FROM ledger_journal WHERE payment_id = '{payment_id}'") == "1"
        assert db("ledger-db", f"SELECT event_id FROM outcome_outbox WHERE payment_id = '{payment_id}'") == event_id
        assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{SOURCE}'") == "375.00"
        assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{DESTINATION}'") == "625.00"
        print("PASS: identical Kafka record redelivered after commit-window crash; no duplicate posting", flush=True)
        processor.stop()
    processor.start()


def ledger_database_recovery():
    subprocess.run(["docker", "compose", "stop", "-t", "10", "ledger-db"],
                   check=True, timeout=30)
    try:
        body = {"sourceAccountId": SOURCE, "destinationAccountId": DESTINATION,
                "amount": "25.00", "currency": "BRL"}
        status, pending = http("/api/v1/payments", body, "ledger-outage-" + str(uuid.uuid4()))
        assert status == 202 and pending["status"] == "PENDING", pending
        payment_id = str(uuid.UUID(pending["id"]))

        # Two earlier DLT records are intentionally produced by payment_flow.
        # Keep the ledger down until this request exhausts its consumer retries.
        output = subprocess.check_output(
            ["docker", "compose", "exec", "-T", "kafka",
             "/opt/kafka/bin/kafka-console-consumer.sh", "--bootstrap-server", "kafka:29092",
             "--topic", REQUEST_TOPIC + ".dlt", "--from-beginning", "--max-messages", "3",
             "--timeout-ms", "150000"], text=True, timeout=180)
        matches = []
        for line in output.splitlines():
            try:
                event = json.loads(line)
            except json.JSONDecodeError:
                continue
            if isinstance(event, dict) and event.get("paymentId") == payment_id:
                matches.append(line)
        assert len(matches) == 1, "Expected the failed request in DLT"
        original = json.loads(db("payments-db", f"SELECT payload::text FROM payment_outbox WHERE payment_id = '{payment_id}'"))
        assert json.loads(matches[0]) == original
        assert http("/api/v1/payments/" + payment_id)[1]["status"] == "PENDING"
        print("PASS: actual ledger DB outage quarantines original request without business rejection", flush=True)
    finally:
        subprocess.run(["docker", "compose", "up", "-d", "--wait", "--wait-timeout", "120", "ledger-db"],
                       check=True, timeout=150)

    assert db("ledger-db", f"SELECT count(*) FROM processed_payments WHERE payment_id = '{payment_id}'") == "0"
    assert db("ledger-db", f"SELECT count(*) FROM ledger_journal WHERE payment_id = '{payment_id}'") == "0"
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{SOURCE}'") == "375.00"

    # Controlled replay only inside this isolated acceptance test, after
    # checking authoritative state. Preserve the exact original event identity.
    produce(REQUEST_TOPIC, SOURCE, matches[0])
    assert await_status(payment_id, "COMPLETED")["journalId"]
    assert db("ledger-db", f"SELECT count(*) FROM ledger_journal WHERE payment_id = '{payment_id}'") == "1"
    assert db("ledger-db", f"SELECT count(*) FROM outcome_outbox WHERE payment_id = '{payment_id}'") == "1"
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{SOURCE}'") == "350.00"
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{DESTINATION}'") == "650.00"
    print("PASS: verified original DLT request replay after ledger DB recovery settles once", flush=True)


def read_api_acceptance():
    def ledger_get(path):
        with urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:8082" + path, headers=auth_headers()), timeout=10) as response:
            return json.load(response)

    first = http("/api/v1/payments?page=0&size=3")[1]
    second = http("/api/v1/payments?page=1&size=3")[1]
    last = http("/api/v1/payments?page=2&size=3")[1]
    ids = [row["id"] for page in (first, second, last) for row in page["items"]]
    assert len(ids) == len(set(ids)) == 7
    assert first["totalElements"] == 7 and first["totalPages"] == 3
    completed = http("/api/v1/payments?status=COMPLETED&size=100")[1]
    rejected = http("/api/v1/payments?status=REJECTED&size=100")[1]
    assert completed["totalElements"] == 6 and rejected["totalElements"] == 1
    assert http("/api/v1/payments?accountId=" + SOURCE)[1]["totalElements"] == 7

    accounts = ledger_get("/api/v1/accounts?size=20")
    assert {row["id"] for row in accounts["items"]} == {SOURCE, DESTINATION}
    assert ledger_get("/api/v1/accounts/" + SOURCE)["balance"] == "350.00"
    assert ledger_get("/api/v1/accounts/" + DESTINATION)["balance"] == "650.00"
    source = ledger_get("/api/v1/accounts/" + SOURCE + "/statement?direction=DEBIT&size=100")
    destination = ledger_get("/api/v1/accounts/" + DESTINATION + "/statement?direction=CREDIT&size=100")
    assert len(source["items"]) == len(destination["items"]) == 6
    assert {row["journalId"] for row in source["items"]} == {row["journalId"] for row in destination["items"]}
    assert {row["paymentId"] for row in source["items"]} == {row["id"] for row in completed["items"]}
    opening = ledger_get("/api/v1/accounts/" + SOURCE + "/statement?direction=CREDIT")
    assert len(opening["items"]) == 1 and opening["items"][0]["kind"] == "OPENING"
    assert opening["items"][0]["amount"] == "1000.00"
    assert ledger_get("/api/v1/operations/ledger/reconciliation")["consistent"] is True
    for url in ("/api/v1/payments?size=101", "/api/v1/payments?from=2026-01-02T00:00:00Z&to=2026-01-01T00:00:00Z"):
        try:
            http(url)
            raise AssertionError("Invalid pagination/date range was accepted")
        except urllib.error.HTTPError as error:
            assert error.code == 400
    print("PASS: HTTP history pagination and filters, customer balances, ledger statements and reconciliation", flush=True)


def event_monitor_acceptance():
    base = "/api/v1/operations/outbox"

    def ledger_get(path):
        with urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:8082" + path, headers=auth_headers()), timeout=10) as response:
            return json.load(response)

    # A terminal payment can become visible just before its relay marks the
    # outcome published, so poll the durable publication state.
    deadline = time.monotonic() + 30
    while True:
        requests = http(base + "?state=PUBLISHED&size=100")[1]["items"]
        outcomes = ledger_get(base + "?state=PUBLISHED&size=100")["items"]
        if len(requests) == len(outcomes) == 7:
            break
        assert time.monotonic() < deadline, "Expected seven published requests and outcomes"
        time.sleep(0.5)

    assert {row["paymentId"] for row in requests} == {row["paymentId"] for row in outcomes}
    assert {row["eventType"] for row in requests} == {"PaymentRequested"}
    assert sum(row["eventType"] == "PaymentCompleted" for row in outcomes) == 6
    assert sum(row["eventType"] == "PaymentRejected" for row in outcomes) == 1
    assert any(row["failureCount"] > 0 for row in requests), "Broker outage history must remain visible"
    for row in requests + outcomes:
        assert row["state"] == "PUBLISHED" and row["publishedAt"] and row["nextAttemptAt"] is None
        assert "payload" not in row

    payment_id = requests[0]["paymentId"]
    request = http(base + "?paymentId=" + payment_id)[1]["items"][0]
    outcome = ledger_get(base + "?paymentId=" + payment_id)["items"][0]
    assert request["eventKey"] == SOURCE and outcome["eventKey"] == payment_id
    assert http(base + "/" + request["eventId"])[1] == request
    assert ledger_get(base + "/" + outcome["eventId"]) == outcome
    assert http(base + "?size=1")[1]["hasNext"] is True
    assert ledger_get(base + "?size=1")["hasNext"] is True
    assert http(base + "?state=RETRY_PENDING")[1]["items"] == []
    assert ledger_get(base + "?state=PENDING")["items"] == []
    print("PASS: correlated request/outcome outbox metadata, pagination, publication state and retry history", flush=True)


def security_acceptance():
    def exchange(port, path, headers=None, body=None, expected=200):
        request = urllib.request.Request(
            f"http://127.0.0.1:{port}" + path,
            data=None if body is None else json.dumps(body).encode(),
            headers={"Content-Type": "application/json", **(headers or {})})
        try:
            with urllib.request.urlopen(request, timeout=15) as response:
                assert response.status == expected, response.status
                return json.load(response)
        except urllib.error.HTTPError as error:
            assert error.code == expected, (path, error.code, expected)
            return None

    for port, path in ((8081, "/api/v1/payments"), (8082, "/api/v1/accounts"),
                       (8081, "/api/v1/operations/outbox"), (8082, "/api/v1/operations/outbox")):
        exchange(port, path, expected=401)
        exchange(port, path, {"Authorization": "Bearer invalid-token"}, expected=401)
    exchange(8081, "/api/v1/auth/token", body={"username": "local-demo", "password": "invalid"}, expected=401)
    second = {"Authorization": "Bearer " + login("second-demo", os.environ["DEMO_PAYMENT_PASSWORD"])}
    assert exchange(8081, "/api/v1/payments", second)["totalElements"] == 0
    for port, path in ((8081, "/api/v1/operations/payments/summary"),
                       (8081, "/api/v1/operations/outbox"), (8082, "/api/v1/accounts"),
                       (8082, "/api/v1/operations/ledger/reconciliation")):
        exchange(port, path, second, expected=403)

    original = http("/api/v1/payments?status=REJECTED")[1]["items"][0]
    original_id = str(uuid.UUID(original["id"]))
    exchange(8081, "/api/v1/payments/" + original_id, second, expected=404)
    key = db("payments-db", f"SELECT idempotency_key FROM payments WHERE id = '{original_id}'")
    body = {"sourceAccountId": SOURCE, "destinationAccountId": DESTINATION,
            "amount": original["amount"], "currency": "BRL"}
    headers = {**second, "Idempotency-Key": key}
    created = exchange(8081, "/api/v1/payments", headers, body, expected=202)
    repeated = exchange(8081, "/api/v1/payments", headers, body, expected=202)
    assert created["id"] == repeated["id"] and created["id"] != original_id
    second_id = str(uuid.UUID(created["id"]))
    deadline = time.monotonic() + 60
    while True:
        state = exchange(8081, "/api/v1/payments/" + second_id, second)
        if state["status"] == "REJECTED":
            assert state["reasonCode"] == "INSUFFICIENT_FUNDS"
            break
        assert state["status"] == "PENDING" and time.monotonic() < deadline
        time.sleep(0.5)
    exchange(8081, "/api/v1/payments/" + second_id, auth_headers(), expected=404)
    assert http("/api/v1/payments")[1]["totalElements"] == 7
    assert exchange(8081, "/api/v1/payments", second)["totalElements"] == 1
    event_id = db("payments-db", f"SELECT event_id FROM payment_outbox WHERE payment_id = '{second_id}'")
    exchange(8081, "/api/v1/operations/outbox/" + event_id, auth_headers(), expected=404)
    assert exchange(8082, "/api/v1/accounts/" + SOURCE, auth_headers())["balance"] == "350.00"
    print("PASS: JWT login, unauthenticated and forbidden requests, cross-caller isolation and scoped idempotency", flush=True)


def concurrent_idempotency_acceptance():
    # The suite owns this disposable stack. Never run against shared data.
    # The console opt-in is separate from the ordinary authenticated payment API.
    assert http("/api/v1/operations/lab/availability")[1]["enabled"] is False
    auth_headers()  # Warm token before starting concurrent requests.
    source_before = Decimal(db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{SOURCE}'"))
    destination_before = Decimal(db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{DESTINATION}'"))
    count_before = int(db("ledger-db", "SELECT count(*) FROM ledger_journal WHERE kind = 'PAYMENT'"))
    key = "lab-" + str(uuid.uuid4())
    body = {"sourceAccountId": SOURCE, "destinationAccountId": DESTINATION,
            "amount": "1.00", "currency": "BRL"}

    def submit(_):
        started = time.monotonic()
        status, payment = http("/api/v1/payments", body, key)
        assert status == 202
        return str(uuid.UUID(payment["id"])), (time.monotonic() - started) * 1000

    started = time.monotonic()
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(submit, range(12)))
    elapsed = (time.monotonic() - started) * 1000
    ids = {payment_id for payment_id, _ in results}
    assert len(ids) == 1, ids
    payment_id = ids.pop()
    completed = await_status(payment_id, "COMPLETED")
    assert completed["journalId"]
    assert db("payments-db", f"SELECT count(*) FROM payments WHERE caller_scope = 'local-demo' AND idempotency_key = '{key}'") == "1"
    assert db("payments-db", f"SELECT count(*) FROM payment_outbox WHERE payment_id = '{payment_id}'") == "1"
    assert db("ledger-db", f"SELECT count(*) FROM ledger_journal WHERE payment_id = '{payment_id}'") == "1"
    assert db("ledger-db", f"SELECT count(*) FROM ledger_entries WHERE payment_id = '{payment_id}'") == "2"
    assert int(db("ledger-db", "SELECT count(*) FROM ledger_journal WHERE kind = 'PAYMENT'")) == count_before + 1
    assert Decimal(db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{SOURCE}'")) == source_before - Decimal("1.00")
    assert Decimal(db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{DESTINATION}'")) == destination_before + Decimal("1.00")
    with urllib.request.urlopen(urllib.request.Request(
            "http://127.0.0.1:8082/api/v1/operations/ledger/reconciliation",
            headers=auth_headers()), timeout=10) as response:
        assert json.load(response)["consistent"]
    print(f"PASS: concurrent idempotency experiment: 12 HTTP acceptances, 4 workers, one identity, one journal pair; "
          f"submission window {elapsed:.1f} ms, max request {max(ms for _, ms in results):.1f} ms", flush=True)


def balance_contention_acceptance():
    # Restore the seed distribution using a normal, audited payment, not SQL writes.
    # The earlier scenarios remain in the journal; verify only this run's identities.
    source = Decimal(db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{SOURCE}'"))
    destination = Decimal(db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{DESTINATION}'"))
    assert source + destination == Decimal("1000.00") and destination > 0
    _, funding = http("/api/v1/payments", {"sourceAccountId": DESTINATION,
                      "destinationAccountId": SOURCE, "amount": format(destination, ".2f"),
                      "currency": "BRL"}, "lab-funding-" + str(uuid.uuid4()))
    await_status(funding["id"], "COMPLETED")
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{SOURCE}'") == "1000.00"
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{DESTINATION}'") == "0.00"
    count_before = int(db("ledger-db", "SELECT count(*) FROM ledger_journal WHERE kind = 'PAYMENT'"))
    auth_headers()
    prefix = "contention-" + str(uuid.uuid4())
    body = {"sourceAccountId": SOURCE, "destinationAccountId": DESTINATION,
            "amount": "100.00", "currency": "BRL"}

    def submit(index):
        started = time.monotonic()
        status, payment = http("/api/v1/payments", body, f"{prefix}:{index}")
        assert status == 202
        return str(uuid.UUID(payment["id"])), (time.monotonic() - started) * 1000

    started = time.monotonic()
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(submit, range(100)))
    submission_ms = (time.monotonic() - started) * 1000
    ids = {payment_id for payment_id, _ in results}
    assert len(ids) == 100
    # UUIDs above are parsed and canonicalized before use in this test-only SQL.
    where = "payment_id IN (" + ",".join(f"'{value}'" for value in sorted(ids)) + ")"
    deadline = time.monotonic() + 90
    pending = set(ids)
    completed = set()
    rejected = set()
    while pending:
        assert time.monotonic() < deadline, f"{len(pending)} outcomes not observed"
        # Read only the run's IDs, including when older history exists.
        for payment_id in list(pending):
            _, payment = http("/api/v1/payments/" + payment_id)
            if payment["status"] == "PENDING":
                continue
            if payment["status"] == "COMPLETED":
                assert payment["journalId"] and payment["reasonCode"] is None
                completed.add(payment_id)
            else:
                assert payment["status"] == "REJECTED"
                assert payment["reasonCode"] == "INSUFFICIENT_FUNDS" and payment["journalId"] is None
                rejected.add(payment_id)
            pending.remove(payment_id)
        if pending:
            time.sleep(0.5)
    settlement_ms = (time.monotonic() - started) * 1000
    assert len(completed) == 10 and len(rejected) == 90
    assert db("payments-db", f"SELECT count(*) FROM payments WHERE caller_scope = 'local-demo' AND idempotency_key LIKE '{prefix}:%'") == "100"
    assert db("payments-db", f"SELECT count(*) FROM payment_outbox WHERE {where}") == "100"
    assert db("ledger-db", f"SELECT count(*) FROM processed_payments WHERE {where} AND status = 'COMPLETED'") == "10"
    assert db("ledger-db", f"SELECT count(*) FROM processed_payments WHERE {where} AND status = 'REJECTED' AND reason_code = 'INSUFFICIENT_FUNDS'") == "90"
    assert db("ledger-db", f"SELECT count(*) FROM outcome_outbox WHERE {where}") == "100"
    assert db("ledger-db", f"SELECT count(*) FROM ledger_journal WHERE {where}") == "10"
    assert db("ledger-db", f"SELECT count(*) FROM ledger_entries WHERE {where}") == "20"
    journal_ids = set(db("ledger-db", f"SELECT payment_id FROM ledger_journal WHERE {where}").splitlines())
    assert journal_ids == completed
    assert int(db("ledger-db", "SELECT count(*) FROM ledger_journal WHERE kind = 'PAYMENT'")) == count_before + 10
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{SOURCE}'") == "0.00"
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{DESTINATION}'") == "1000.00"
    with urllib.request.urlopen(urllib.request.Request(
            "http://127.0.0.1:8082/api/v1/operations/ledger/reconciliation",
            headers=auth_headers()), timeout=10) as response:
        assert json.load(response)["consistent"]
    print(f"PASS: balance contention: 100 distinct HTTP acceptances, 8 workers, 10 completed, 90 insufficient funds, "
          f"10 journal pairs, balances 0.00/1000.00; submission {submission_ms:.1f} ms, "
          f"terminal observation {settlement_ms:.1f} ms, max HTTP {max(ms for _, ms in results):.1f} ms", flush=True)


def asynchronous_processing_acceptance(processor):
    # Previous contention run leaves B funded. Reverse direction for this run
    # without resetting any durable state or exposing infrastructure controls.
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{SOURCE}'") == "0.00"
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{DESTINATION}'") == "1000.00"
    auth_headers()
    prefix = "async-" + str(uuid.uuid4())
    body = {"sourceAccountId": DESTINATION, "destinationAccountId": SOURCE,
            "amount": "5.00", "currency": "BRL"}
    processor.stop()

    def submit(index):
        status, payment = http("/api/v1/payments", body, f"{prefix}:{index}")
        assert status == 202 and payment["status"] == "PENDING"
        return str(uuid.UUID(payment["id"]))

    started = time.monotonic()
    with ThreadPoolExecutor(max_workers=4) as pool:
        ids = set(pool.map(submit, range(20)))
    assert len(ids) == 20
    where = "payment_id IN (" + ",".join(f"'{value}'" for value in sorted(ids)) + ")"
    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        if db("payments-db", f"SELECT count(*) FROM payment_outbox WHERE {where} AND published_at IS NOT NULL") == "20":
            break
        time.sleep(0.5)
    else:
        raise AssertionError("Not all queued requests were published")
    assert db("ledger-db", f"SELECT count(*) FROM processed_payments WHERE {where}") == "0"
    assert db("ledger-db", f"SELECT count(*) FROM outcome_outbox WHERE {where}") == "0"
    assert db("ledger-db", f"SELECT count(*) FROM ledger_journal WHERE {where}") == "0"
    assert all(http("/api/v1/payments/" + value)[1]["status"] == "PENDING" for value in ids)
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{DESTINATION}'") == "1000.00"
    print("PASS: asynchronous backlog: 20 accepted pending payments, 20 published request events, zero ledger effects while processor stopped", flush=True)

    processor.start()
    deadline = time.monotonic() + 90
    pending = set(ids)
    observed = {}
    while pending and time.monotonic() < deadline:
        for value in list(pending):
            _, row = http("/api/v1/payments/" + value)
            if row["status"] == "PENDING":
                continue
            assert row["status"] == "COMPLETED" and row["journalId"] and row["reasonCode"] is None
            observed[value] = row["journalId"]
            pending.remove(value)
        if pending:
            time.sleep(0.5)
    assert not pending and len(set(observed.values())) == 20
    # A consumer may project an outcome before the relay records its broker ack.
    # Wait for the durable publication markers instead of assuming that ordering.
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        if db("ledger-db", f"SELECT count(*) FROM outcome_outbox WHERE {where} AND published_at IS NOT NULL") == "20":
            break
        time.sleep(0.5)
    else:
        raise AssertionError("Outcome publication markers did not converge")
    for value, journal in observed.items():
        with urllib.request.urlopen(urllib.request.Request(
                "http://127.0.0.1:8082/api/v1/operations/ledger/payments/" + value,
                headers=auth_headers()), timeout=10) as response:
            ledger = json.load(response)
        assert ledger["paymentId"] == value and ledger["journalId"] == journal
        assert ledger["status"] == "COMPLETED" and ledger["amount"] == "5.00"
        assert ledger["sourceAccountId"] == DESTINATION and ledger["destinationAccountId"] == SOURCE
        event_id = str(uuid.UUID(ledger["outcomeEventId"]))
        assert db("ledger-db", f"SELECT count(*) FROM outcome_outbox WHERE payment_id = '{value}' AND event_id = '{event_id}' AND published_at IS NOT NULL") == "1"
    assert db("payments-db", f"SELECT count(*) FROM payment_outbox WHERE {where} AND published_at IS NOT NULL") == "20"
    assert db("ledger-db", f"SELECT count(*) FROM outcome_outbox WHERE {where} AND published_at IS NOT NULL") == "20"
    assert db("ledger-db", f"SELECT count(*) FROM ledger_journal WHERE {where}") == "20"
    assert db("ledger-db", f"SELECT count(*) FROM ledger_entries WHERE {where}") == "40"
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{SOURCE}'") == "100.00"
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{DESTINATION}'") == "900.00"
    with urllib.request.urlopen(urllib.request.Request(
            "http://127.0.0.1:8082/api/v1/operations/ledger/reconciliation",
            headers=auth_headers()), timeout=10) as response:
        assert json.load(response)["consistent"]
    print(f"PASS: asynchronous recovery: 20 completed projections, 20 request and 20 outcome publications, "
          f"20 journal pairs, reconciled balances 100.00/900.00; "
          f"observation including processor restart {(time.monotonic() - started)*1000:.1f} ms", flush=True)


def throughput_acceptance():
    # Fixed healthy-stack workload after the earlier recovery experiments.
    # No fault injection, reset, synthetic timings or production capacity claim.
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{SOURCE}'") == "100.00"
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{DESTINATION}'") == "900.00"
    auth_headers()
    prefix = "throughput-" + str(uuid.uuid4())
    body = {"sourceAccountId": SOURCE, "destinationAccountId": DESTINATION,
            "amount": "1.00", "currency": "BRL"}

    def submit(index):
        sent = time.monotonic()
        status, payment = http("/api/v1/payments", body, f"{prefix}:{index}")
        assert status == 202
        return str(uuid.UUID(payment["id"])), (time.monotonic() - sent) * 1000

    def distribution(values):
        ordered = sorted(values)
        assert len(ordered) == 100 and min(ordered) >= 0
        return {"mean": round(sum(ordered) / len(ordered), 3),
                **{f"p{rank}": round(ordered[ceil(rank * len(ordered) / 100) - 1], 3)
                   for rank in (50, 95, 99)}, "max": round(ordered[-1], 3)}

    started = time.monotonic()
    with ThreadPoolExecutor(max_workers=8) as pool:
        attempts = list(pool.map(submit, range(100)))
        submission_ms = (time.monotonic() - started) * 1000
        ids = {payment_id for payment_id, _ in attempts}
        assert len(ids) == 100
        pending = set(ids)
        completed = {}
        deadline = time.monotonic() + 90
        while pending and time.monotonic() < deadline:
            for row in pool.map(lambda value: http("/api/v1/payments/" + value)[1], list(pending)):
                if row["status"] == "PENDING":
                    continue
                assert row["status"] == "COMPLETED" and row["journalId"] and row["reasonCode"] is None
                completed[row["id"]] = row
                pending.remove(row["id"])
            if pending:
                time.sleep(0.5)
        assert not pending and len({row["journalId"] for row in completed.values()}) == 100
        terminal_ms = (time.monotonic() - started) * 1000
    where = "payment_id IN (" + ",".join(f"'{value}'" for value in sorted(ids)) + ")"
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        if db("ledger-db", f"SELECT count(*) FROM outcome_outbox WHERE {where} AND published_at IS NOT NULL") == "100":
            break
        time.sleep(0.5)
    else:
        raise AssertionError("Outcome publication markers did not converge")
    assert db("payments-db", f"SELECT count(*) FROM payment_outbox WHERE {where} AND published_at IS NOT NULL") == "100"
    assert db("ledger-db", f"SELECT count(*) FROM processed_payments WHERE {where} AND status = 'COMPLETED'") == "100"
    assert db("ledger-db", f"SELECT count(*) FROM ledger_journal WHERE {where}") == "100"
    assert db("ledger-db", f"SELECT count(*) FROM ledger_entries WHERE {where}") == "200"
    assert db("ledger-db", f"SELECT count(*) FROM ledger_journal WHERE {where} AND debit_account_id = '{SOURCE}' AND credit_account_id = '{DESTINATION}' AND amount = 1.00") == "100"
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{SOURCE}'") == "0.00"
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{DESTINATION}'") == "1000.00"
    with urllib.request.urlopen(urllib.request.Request(
            "http://127.0.0.1:8082/api/v1/operations/ledger/reconciliation",
            headers=auth_headers()), timeout=10) as response:
        assert json.load(response)["consistent"]
    projection_ms = [(datetime.fromisoformat(row["updatedAt"].replace("Z", "+00:00")) -
                      datetime.fromisoformat(row["createdAt"].replace("Z", "+00:00"))).total_seconds() * 1000
                     for row in completed.values()]
    result = {"workload": "100 payments, BRL 1.00, eight workers, same source, warm disposable CI stack",
              "accepted": 100, "completed": 100, "unconfirmed": 0, "journal_entries": 200,
              "submission_ms": round(submission_ms, 3), "terminal_observation_ms": round(terminal_ms, 3),
              "accepted_per_second": round(100000 / submission_ms, 3),
              "verified_completed_per_second": round(100000 / terminal_ms, 3),
              "http_ms": distribution([ms for _, ms in attempts]),
              "projection_ms": distribution(projection_ms)}
    print("PASS: throughput and latency " + json.dumps(result, sort_keys=True), flush=True)


def main():
    payment = Service("payment-service", 8081, "payment.log")
    processor = Service("transaction-processor", 8082, "processor.log")
    with contextlib.ExitStack() as cleanup:
        cleanup.callback(payment.stop)
        cleanup.callback(processor.stop)
        payment.start()
        processor.start()
        payment_flow()
        processor_recovery(processor)
        payment_database_recovery()
        commit_window_recovery(processor)
        ledger_database_recovery()
        read_api_acceptance()
        event_monitor_acceptance()
        security_acceptance()
        concurrent_idempotency_acceptance()
        balance_contention_acceptance()
        asynchronous_processing_acceptance(processor)
        throughput_acceptance()


if __name__ == "__main__":
    main()
