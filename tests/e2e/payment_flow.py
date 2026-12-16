"""Run only against a fresh, isolated demo stack (as created by End-to-End CI)."""

import json
import os
import subprocess
import time
import urllib.request
import uuid
from datetime import datetime, timezone

SOURCE = "44d56a27-c613-448d-8b31-95e4545d5dd9"
DESTINATION = "ae6a2490-ef7f-4ec8-acaf-789322db9b6d"
BASE = "http://127.0.0.1:8081"
REQUEST_TOPIC = "payments.requested.v1"
OUTCOME_TOPIC = "payments.outcomes.v1"


_access_token = None


def login(username="local-demo", password=None):
    if password is None:
        password = os.environ["DEMO_OPERATOR_PASSWORD"]
    req = urllib.request.Request(BASE + "/api/v1/auth/token",
                                 data=json.dumps({"username": username, "password": password}).encode(),
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=10) as response:
        return json.load(response)["accessToken"]


def auth_headers():
    global _access_token
    if _access_token is None:
        _access_token = login()
    return {"Authorization": "Bearer " + _access_token}


def http(path, body=None, key=None):
    headers = {"Content-Type": "application/json", **auth_headers()}
    if key:
        headers["Idempotency-Key"] = key
    req = urllib.request.Request(BASE + path,
                                 data=None if body is None else json.dumps(body).encode(),
                                 headers=headers)
    with urllib.request.urlopen(req, timeout=10) as response:
        return response.status, json.load(response)


def await_status(payment_id, expected):
    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        _, payment = http("/api/v1/payments/" + payment_id)
        if payment["status"] == expected:
            return payment
        assert payment["status"] == "PENDING", payment
        time.sleep(0.5)
    raise AssertionError(f"Payment {payment_id} did not reach {expected}")


def db(service, sql):
    return subprocess.check_output(
        ["docker", "compose", "exec", "-T", service, "sh", "-ec",
         'PGPASSWORD="$POSTGRES_PASSWORD" psql -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -v ON_ERROR_STOP=1 -c "$1"',
         "psql", sql], text=True, timeout=20).strip()


def produce(topic, key, value):
    subprocess.run(
        ["docker", "compose", "exec", "-T", "kafka",
         "/opt/kafka/bin/kafka-console-producer.sh", "--bootstrap-server", "kafka:29092",
         "--topic", topic, "--property", "parse.key=true", "--property", "key.separator=|"],
        input=key + "|" + value + "\n", text=True, check=True, timeout=30)


def dlt_records(topic, count):
    output = subprocess.check_output(
        ["docker", "compose", "exec", "-T", "kafka",
         "/opt/kafka/bin/kafka-console-consumer.sh", "--bootstrap-server", "kafka:29092",
         "--topic", topic, "--from-beginning", "--max-messages", str(count),
         "--timeout-ms", "45000"], text=True, timeout=60)
    return output.splitlines()


def request_event(payment_id, amount):
    return json.dumps({"eventId": str(uuid.uuid4()), "eventType": "PaymentRequested",
                       "schemaVersion": 1,
                       "occurredAt": datetime.now(timezone.utc).isoformat(),
                       "paymentId": payment_id,
                       "payload": {"sourceAccountId": SOURCE, "destinationAccountId": DESTINATION,
                                   "amount": amount, "currency": "BRL"}})


def broker_recovery():
    # Only the disposable CI stack may be deliberately interrupted.
    subprocess.run(["docker", "compose", "stop", "-t", "10", "kafka"],
                   check=True, timeout=30)
    try:
        body = {"sourceAccountId": SOURCE, "destinationAccountId": DESTINATION,
                "amount": "50.00", "currency": "BRL"}
        status, payment = http("/api/v1/payments", body, "outage-" + str(uuid.uuid4()))
        assert status == 202 and payment["status"] == "PENDING", payment
        payment_id = str(uuid.UUID(payment["id"]))
        deadline = time.monotonic() + 60
        while time.monotonic() < deadline:
            failures = db("payments-db", f"SELECT failure_count FROM payment_outbox WHERE payment_id = '{payment_id}'")
            if int(failures) > 0:
                break
            time.sleep(1)
        else:
            raise AssertionError("Relay did not observe broker outage")
        assert db("payments-db", f"SELECT published_at IS NULL FROM payment_outbox WHERE payment_id = '{payment_id}'") == "t"
        assert http("/api/v1/payments/" + payment_id)[1]["status"] == "PENDING"
        assert db("ledger-db", f"SELECT count(*) FROM processed_payments WHERE payment_id = '{payment_id}'") == "0"
        assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{SOURCE}'") == "500.00"
        event_id = db("payments-db", f"SELECT event_id FROM payment_outbox WHERE payment_id = '{payment_id}'")
        print("PASS: actual broker outage preserves pending payment and unpublished event", flush=True)
    finally:
        subprocess.run(["docker", "compose", "up", "-d", "--wait", "--wait-timeout", "180", "kafka"],
                       check=True, timeout=210)

    completed = await_status(payment_id, "COMPLETED")
    assert completed["journalId"]
    assert db("payments-db", f"SELECT event_id FROM payment_outbox WHERE payment_id = '{payment_id}'") == event_id
    assert db("payments-db", f"SELECT published_at IS NOT NULL FROM payment_outbox WHERE payment_id = '{payment_id}'") == "t"
    assert db("ledger-db", f"SELECT count(*) FROM ledger_journal WHERE payment_id = '{payment_id}'") == "1"
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{SOURCE}'") == "450.00"
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{DESTINATION}'") == "550.00"
    print("PASS: broker restart recovers original event and settles once", flush=True)


def main():
    assert db("ledger-db", "SELECT count(*) FROM processed_payments") == "0", "Requires fresh demo stack"
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{SOURCE}'") == "1000.00"
    body = {"sourceAccountId": SOURCE, "destinationAccountId": DESTINATION,
            "amount": "500.00", "currency": "BRL"}
    key = "e2e-" + str(uuid.uuid4())
    status, payment = http("/api/v1/payments", body, key)
    assert status == 202, payment
    payment_id = str(uuid.UUID(payment["id"]))
    completed = await_status(payment_id, "COMPLETED")
    assert completed["journalId"], completed
    _, repeated = http("/api/v1/payments", body, key)
    assert repeated["id"] == payment_id, repeated

    # Same payment identity, different event identity: must not post again.
    produce(REQUEST_TOPIC, SOURCE, request_event(payment_id, "500.00"))
    # Conflicting immutable fields and malformed JSON must be quarantined.
    conflict = request_event(payment_id, "501.00")
    produce(REQUEST_TOPIC, SOURCE, conflict)
    produce(REQUEST_TOPIC, SOURCE, "not-json")
    quarantined = dlt_records(REQUEST_TOPIC + ".dlt", 2)
    assert any("501.00" in line for line in quarantined), quarantined
    assert "not-json" in quarantined, quarantined

    original = db("ledger-db",
                  f"SELECT payload::text FROM outcome_outbox WHERE payment_id = '{payment_id}'")
    produce(OUTCOME_TOPIC, payment_id, original)
    conflicting_outcome = json.loads(original)
    conflicting_outcome["eventId"] = str(uuid.uuid4())
    conflicting_outcome["eventType"] = "PaymentRejected"
    conflicting_outcome["payload"] = {"reasonCode": "INSUFFICIENT_FUNDS"}
    produce(OUTCOME_TOPIC, payment_id, json.dumps(conflicting_outcome))
    assert any("PaymentRejected" in line for line in dlt_records(OUTCOME_TOPIC + ".dlt", 1))
    assert await_status(payment_id, "COMPLETED") == completed

    body["amount"] = "501.00"
    status, rejected = http("/api/v1/payments", body, "e2e-" + str(uuid.uuid4()))
    assert status == 202
    rejected_id = str(uuid.UUID(rejected["id"]))
    rejected = await_status(rejected_id, "REJECTED")
    assert rejected["reasonCode"] == "INSUFFICIENT_FUNDS", rejected

    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{SOURCE}'") == "500.00"
    assert db("ledger-db", f"SELECT balance FROM accounts WHERE id = '{DESTINATION}'") == "500.00"
    assert db("ledger-db", f"SELECT count(*) FROM ledger_entries WHERE payment_id = '{payment_id}'") == "2"
    assert db("ledger-db", f"SELECT count(*) FROM ledger_journal WHERE payment_id = '{rejected_id}'") == "0"
    assert db("ledger-db", "SELECT count(*) FROM processed_payments") == "2"
    assert db("ledger-db", "SELECT count(*) FROM outcome_outbox") == "2"
    assert db("payments-db", "SELECT count(*) FROM payments") == "2"
    print("PASS: end-to-end settlement, insufficient funds, duplicates, conflicts and DLT", flush=True)
    broker_recovery()


if __name__ == "__main__":
    main()
