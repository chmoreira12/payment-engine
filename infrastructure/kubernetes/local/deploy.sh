#!/usr/bin/env bash
# Fresh local kind cluster only; do not use against an existing namespace.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
context=kind-payment-engine
k() { kubectl --context "$context" "$@"; }

# A pre-existing namespace must not be reused or silently reconfigured.
if k get namespace payment-engine >/dev/null 2>&1; then
  echo "Namespace payment-engine already exists; refusing fresh deployment." >&2
  exit 1
fi
k create -f "$here/namespace.yaml"
python3 "$here/create-secrets.py" | k create -f -
k apply -f "$here/payments-db.yaml" -f "$here/ledger-db.yaml" -f "$here/kafka.yaml"
for stateful in payments-db ledger-db kafka; do
  k -n payment-engine rollout status "statefulset/$stateful" --timeout=300s
done
k create -f "$here/topics-job.yaml"
k -n payment-engine wait --for=condition=complete job/kafka-init --timeout=240s
k apply -f "$here/application-config.yaml" -f "$here/payment-service.yaml" -f "$here/transaction-processor.yaml"
for deployment in payment-service transaction-processor; do
  k -n payment-engine rollout status "deployment/$deployment" --timeout=360s
done
k apply -f "$here/console.yaml"
k -n payment-engine rollout status deployment/console --timeout=180s
k -n payment-engine get pods,svc,pvc
