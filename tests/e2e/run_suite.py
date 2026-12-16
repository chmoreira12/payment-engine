"""Own the JVM processes for the isolated, disposable End-to-End CI stack."""

import contextlib
import json
import subprocess
import time
import urllib.error
import urllib.request
import uuid

from payment_flow import SOURCE, DESTINATION, db, http, await_status, main as payment_flow


class Service:
    def __init__(self, name, port, log):
        self.name = name
        self.port = port
        self.log = log
        self.process = None

    def start(self):
        assert self.process is None
        with open(self.log, "a", encoding="utf-8") as output:
            self.process = subprocess.Popen(
                ["java", "-jar", f"services/{self.name}/target/{self.name}-0.1.0-SNAPSHOT.jar"],
                stdout=output, stderr=subprocess.STDOUT)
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
                                     headers={"Content-Type": "application/json", "Idempotency-Key": key})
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


if __name__ == "__main__":
    main()
