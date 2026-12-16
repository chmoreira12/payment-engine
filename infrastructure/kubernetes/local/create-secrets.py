"""Emit local-only Kubernetes Secret objects from the environment.

Pipe directly to kubectl create -f -. Do not save or print the output in logs.
Existing Secrets are intentionally not overwritten.
"""
import base64
import json
import os

groups = {
    "payment-db": ["PAYMENTS_DB_PASSWORD"],
    "ledger-db": ["LEDGER_DB_PASSWORD"],
    "payment-auth": ["JWT_PUBLIC_KEY", "JWT_PRIVATE_KEY", "DEMO_OPERATOR_PASSWORD", "DEMO_PAYMENT_PASSWORD"],
    "ledger-auth": ["JWT_PUBLIC_KEY"],
}


def main():
    required = sorted({key for keys in groups.values() for key in keys})
    missing = [key for key in required if not os.environ.get(key)]
    if missing:
        raise SystemExit("Missing environment variables: " + ", ".join(missing))
    items = []
    for name, keys in groups.items():
        items.append({
            "apiVersion": "v1",
            "kind": "Secret",
            "metadata": {"name": name, "namespace": "payment-engine"},
            "type": "Opaque",
            "data": {key: base64.b64encode(os.environ[key].encode()).decode() for key in keys},
        })
    print(json.dumps({"apiVersion": "v1", "kind": "List", "items": items}))


if __name__ == "__main__":
    main()
