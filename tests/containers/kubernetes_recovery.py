"""Bounded recovery acceptance on the disposable CI-owned kind cluster.

Run after smoke.py in the same port-forward session. No production fault controls.
"""
import json
import os
import re
import subprocess
import time
import uuid
from concurrent.futures import ThreadPoolExecutor

from smoke import A, B, api

K = ["kubectl", "--context", "kind-payment-engine", "-n", "payment-engine"]
GROUP = "transaction-processor-v1"
TOPIC = "payments.requested.v1"
PAYMENTS = "/payment-api/api/v1/payments"
LEDGER = "/ledger-api/api/v1"


def kubectl(*args, timeout=60):
    return subprocess.check_output(K + list(args), text=True, timeout=timeout)


def eventually(read, predicate, label, seconds=180):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        try:
            value = read()
            if predicate(value):
                return value
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
            # Replacement pods and the broker may temporarily be unavailable.
            pass
        time.sleep(2)
    raise AssertionError("Timed out waiting for " + label)


def pods(app):
    items = json.loads(kubectl("get", "pods", "-l", "app=" + app, "-o", "json"))["items"]
    return [p for p in items if not p["metadata"].get("deletionTimestamp")
            and any(c["type"] == "Ready" and c["status"] == "True"
                    for c in p.get("status", {}).get("conditions", []))]


def kafka_group(*options):
    return kubectl("exec", "kafka-0", "--", "/opt/kafka/bin/kafka-consumer-groups.sh",
                   "--bootstrap-server", "kafka:29092", "--describe", "--group", GROUP,
                   *options, timeout=45)


def parse_members(output):
    """Parse Kafka 4.0 verbose group output by named columns.

    Current and target assignments are distinct. Use only the current one.
    Kafka 4.0 formats it as topic:0,1;other-topic:2, without whitespace.
    """
    result = {}
    header = None
    required = {"GROUP", "CONSUMER-ID", "HOST", "#PARTITIONS", "CURRENT-ASSIGNMENT"}
    for line in output.splitlines():
        columns = line.split()
        if columns and columns[0] == "GROUP":
            header = {name: index for index, name in enumerate(columns)}
            if not required.issubset(header):
                return {}
            continue
        if not columns or columns[0] != GROUP:
            continue
        if header is None or len(columns) != len(header):
            return {}
        def field(name):
            return columns[header[name]]
        count = field("#PARTITIONS")
        if not count.isdigit():
            return {}
        partitions = []
        current = field("CURRENT-ASSIGNMENT")
        if current != "-":
            for assignment in current.split(";"):
                topic, separator, values = assignment.partition(":")
                if not separator or topic != TOPIC or not re.fullmatch(r"\d+(,\d+)*", values):
                    return {}
                partitions.extend(map(int, values.split(",")))
        if len(partitions) != int(count) or len(set(partitions)) != len(partitions):
            return {}
        member = field("CONSUMER-ID")
        if member in result or member == "-" or field("HOST") == "-":
            return {}
        result[member] = {"host": field("HOST").lstrip("/"), "partitions": sorted(partitions)}
    return result


def members():
    return parse_members(kafka_group("--members", "--verbose"))


def assignments(replicas, exclude_member=None):
    def valid(rows):
        if len(rows) != replicas or exclude_member in rows:
            return False
        assigned = [partition for row in rows.values() for partition in row["partitions"]]
        if sorted(assigned) != [0, 1, 2] or not all(row["partitions"] for row in rows.values()):
            return False
        ready = pods("transaction-processor")
        return len(ready) == replicas and {row["host"] for row in rows.values()} == {
            pod["status"]["podIP"] for pod in ready}
    try:
        return eventually(members, valid, f"{replicas} consumers with all three partitions assigned")
    except AssertionError:
        # Keep the raw CLI evidence and Ready pod addresses on failure.
        try:
            print("Kafka member diagnostics:\n" + kafka_group("--members", "--verbose"), flush=True)
            print("Ready processor addresses: " + json.dumps([
                p["status"]["podIP"] for p in pods("transaction-processor")]), flush=True)
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
            print("Member diagnostics unavailable: " + str(exc), flush=True)
        raise


def scale(replicas):
    kubectl("scale", "deployment/transaction-processor", f"--replicas={replicas}")
    kubectl("rollout", "status", "deployment/transaction-processor", "--timeout=300s", timeout=310)
    group = assignments(replicas)
    print(f"PASS: Kafka group has {replicas} active processor pods; partition assignments "
          + json.dumps([row["partitions"] for row in group.values()]), flush=True)
    return group


def sql(pod, statement):
    # Queries only; credentials stay inside the PostgreSQL container.
    return kubectl("exec", pod, "--", "sh", "-ec",
                   'PGPASSWORD="$POSTGRES_PASSWORD" psql -X -v ON_ERROR_STOP=1 '
                   '-h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "$1"',
                   "sql", statement).strip()


def pvc_identity():
    items = json.loads(kubectl("get", "pvc", "-o", "json"))["items"]
    assert len(items) == 3 and all(p["status"]["phase"] == "Bound" for p in items)
    return {p["metadata"]["name"]: (p["metadata"]["uid"], p["spec"]["volumeName"]) for p in items}


def offsets():
    result = {}
    for line in kafka_group("--offsets").splitlines():
        parts = line.split()
        if len(parts) >= 6 and parts[0] == GROUP and parts[1] == TOPIC:
            if parts[3].isdigit() and parts[4].isdigit() and parts[5] == "0":
                result[int(parts[2])] = (int(parts[3]), int(parts[4]))
            elif parts[3] == "-" and parts[4] == "0":
                # An unused partition may not yet have a committed offset.
                result[int(parts[2])] = (None, 0)
    return result


def settled(token, ids):
    pending = set(ids)
    result = {}
    deadline = time.monotonic() + 90
    with ThreadPoolExecutor(max_workers=4) as pool:
        while pending and time.monotonic() < deadline:
            for row in pool.map(lambda value: api(PAYMENTS + "/" + value, token=token), list(pending)):
                if row["status"] == "PENDING":
                    continue
                assert row["status"] == "COMPLETED" and row["journalId"] and row["reasonCode"] is None
                result[row["id"]] = row["journalId"]
                pending.remove(row["id"])
            if pending:
                time.sleep(1)
    assert not pending and len(set(result.values())) == len(ids)
    return result


def submit(token, count):
    prefix = "k8s-" + str(uuid.uuid4())
    body = {"sourceAccountId": A, "destinationAccountId": B, "amount": "2.00", "currency": "BRL"}

    def send(index):
        key = f"{prefix}:{index}"
        row = api(PAYMENTS, 202, body=body, token=token, key=key)
        return str(uuid.UUID(row["id"])), key

    with ThreadPoolExecutor(max_workers=4) as pool:
        entries = list(pool.map(send, range(count)))
    assert len({payment_id for payment_id, _ in entries}) == count
    return dict(entries), body


def durable_snapshot(token, identities, source, destination):
    assert api(LEDGER + "/accounts/" + A, token=token)["balance"] == source
    assert api(LEDGER + "/accounts/" + B, token=token)["balance"] == destination
    assert api(LEDGER + "/operations/ledger/reconciliation", token=token)["consistent"]
    assert api(PAYMENTS + "?page=0&size=100", token=token)["totalElements"] == len(identities)
    where = "payment_id IN (" + ",".join(f"'{str(uuid.UUID(value))}'" for value in sorted(identities)) + ")"
    for pod, table in [("payments-db-0", "payment_outbox"), ("ledger-db-0", "outcome_outbox")]:
        eventually(lambda: sql(pod, f"SELECT count(*) FROM {table} WHERE {where} AND published_at IS NOT NULL"),
                   lambda value: value == str(len(identities)), f"{table} publication markers", seconds=60)
    assert sql("ledger-db-0", f"SELECT count(*) FROM ledger_journal WHERE {where}") == str(len(identities))
    assert sql("ledger-db-0", f"SELECT count(*) FROM ledger_entries WHERE {where}") == str(2 * len(identities))
    assert sql("ledger-db-0", "SELECT count(*) FROM ledger_journal WHERE kind = 'PAYMENT'") == str(len(identities))
    assert sql("ledger-db-0", "SELECT count(*) FROM processed_payments WHERE status = 'COMPLETED'") == str(len(identities))
    for payment_id, journal_id in identities.items():
        row = api(LEDGER + "/operations/ledger/payments/" + payment_id, token=token)
        assert row["status"] == "COMPLETED" and row["journalId"] == journal_id
    # Preserve exact durable IDs, not only totals.
    return {
        "journals": sql("ledger-db-0", "SELECT payment_id,id FROM ledger_journal WHERE kind = 'PAYMENT' ORDER BY payment_id"),
        "requests": sql("payments-db-0", "SELECT payment_id,event_id FROM payment_outbox ORDER BY payment_id"),
        "outcomes": sql("ledger-db-0", "SELECT payment_id,event_id FROM outcome_outbox ORDER BY payment_id"),
    }


def replace_pod(app, name):
    previous = next(p for p in pods(app) if p["metadata"]["name"] == name)
    uid = previous["metadata"]["uid"]
    kubectl("delete", "pod", name, "--wait=true", "--timeout=120s", timeout=130)
    return uid


def main():
    # This deliberately mutates workload replicas and replaces pods only on the
    # CI-owned, fresh kind cluster after the one-payment smoke test.
    assert os.environ.get("GITHUB_ACTIONS") == "true", "CI-owned disposable cluster required"
    token = api("/payment-api/api/v1/auth/token", body={
        "username": "local-demo", "password": os.environ["DEMO_OPERATOR_PASSWORD"],
    })["accessToken"]
    first = api(PAYMENTS + "?page=0&size=10", token=token)
    assert first["totalElements"] == 1 and len(first["items"]) == 1
    original = first["items"][0]
    assert original["status"] == "COMPLETED" and original["amount"] == "5.00"
    identities = {original["id"]: original["journalId"]}
    volumes = pvc_identity()
    durable_snapshot(token, identities, "995.00", "5.00")
    assignments(1)
    scale(2)
    group = scale(3)

    entries, body = submit(token, 12)
    identities.update(settled(token, entries))
    durable_snapshot(token, identities, "971.00", "29.00")

    # Replace an actual member with a known partition assignment.
    member, assignment = next(iter(group.items()))
    victim = next(p for p in pods("transaction-processor") if p["status"]["podIP"] == assignment["host"])
    old_uid = replace_pod("transaction-processor", victim["metadata"]["name"])
    eventually(lambda: pods("transaction-processor"),
               lambda rows: len(rows) == 3 and old_uid not in {p["metadata"]["uid"] for p in rows},
               "replacement processor pod")
    assignments(3, exclude_member=member)
    print("PASS: processor pod replaced; old consumer removed and all three partitions reassigned", flush=True)

    more, _ = submit(token, 8)
    identities.update(settled(token, more))
    for payment_id, key in entries.items():
        assert api(PAYMENTS, 202, body=body, token=token, key=key)["id"] == payment_id
    snapshot = durable_snapshot(token, identities, "955.00", "45.00")
    scale(1)
    before_offsets = eventually(offsets, lambda rows: len(rows) == 3 and
                                sum(v[1] for v in rows.values()) == len(identities),
                                "drained request group")
    print("PASS: 20 new distinct payments and 12 repeated keys settle without duplicate effects across scaling and pod replacement", flush=True)

    # Restart the two databases and broker sequentially while the workload is idle.
    for app in ("payments-db", "ledger-db", "kafka"):
        name = app + "-0"
        old = replace_pod(app, name)
        eventually(lambda: pods(app),
                   lambda rows: len(rows) == 1 and rows[0]["metadata"]["name"] == name
                   and rows[0]["metadata"]["uid"] != old,
                   f"replacement {name}", seconds=300)
        assert pvc_identity() == volumes
    assignments(1)
    after_offsets = eventually(offsets, lambda rows: rows == before_offsets, "persisted Kafka offsets")
    assert after_offsets == before_offsets
    assert durable_snapshot(token, identities, "955.00", "45.00") == snapshot
    print("PASS: PostgreSQL and Kafka pods replaced with identical PVC identities, journal/outbox IDs and Kafka offsets", flush=True)

    final, _ = submit(token, 1)
    identities.update(settled(token, final))
    durable_snapshot(token, identities, "953.00", "47.00")
    print("PASS: payment after stateful recovery; 22 total completed payments, 44 ledger entries, balances 953.00/47.00 and consistent reconciliation", flush=True)


if __name__ == "__main__":
    main()
