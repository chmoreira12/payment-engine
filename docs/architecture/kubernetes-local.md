# Local Kubernetes deployment

Status: baseline verified in Kubernetes CI #1; scale-out and stateful recovery verified in Kubernetes CI #4. Check current-state.md for actual execution evidence.

## Decision and scope

Use a fresh, dedicated single-node kind cluster for the portfolio. Keep Compose and host development modes unchanged. Use kind v0.33.0 with Kubernetes v1.35.8 node image pinned by digest from the [official release](https://github.com/kubernetes-sigs/kind/releases/tag/v0.33.0). No registry publication, cloud credentials, public Ingress, autoscaling or production availability guarantee. Docker Engine, compatible kubectl and Python 3 are required.

The namespace is payment-engine. The script explicitly targets context kind-payment-engine and refuses an existing namespace. Do not reuse or destroy a persistent namespace for a demo. Build the three existing application images locally, load them into kind with the commands in README; application imagePullPolicy Never is intentional for this profile. For a new image revision, rebuild, import and explicitly roll out a Deployment in the dedicated environment; do not assume a mutable :local tag updates running pods.

## Workloads

| Workload | Controller | Replicas | Storage | Internal Service |
| --- | --- | ---: | --- | --- |
| Payments DB | StatefulSet | 1 | 1Gi PVC | payments-db:5432 |
| Ledger DB | StatefulSet | 1 | 1Gi PVC | ledger-db:5432 |
| Kafka KRaft | StatefulSet | 1 | 2Gi PVC | kafka:29092 |
| Topic initializer | Job | 1 completion | None | Kafka client |
| Payment Service | Deployment | 1 | /tmp emptyDir | payment-service:8081 |
| Transaction Processor | Deployment | 1 | /tmp emptyDir | transaction-processor:8082 |
| Operations Console | Deployment | 1 | /tmp emptyDir | console:8080 |

Default storage class must support dynamic ReadWriteOnce provisioning. The two PostgreSQL instances own separate databases and credentials. Kafka runs one combined broker/controller; kafka-0.kafka is stable controller DNS, internal broker listener uses kafka:29092, auto-create disabled, four topics explicitly created with three partitions and replication factor one. This does not demonstrate broker HA. The Job runs after infrastructure readiness, then application rollouts occur. Nginx retains the validated same-origin paths and targets stable application Service DNS, not pod IPs. Only access through kubectl port-forward on loopback; no host-facing application/database/broker Services.

## Configuration and security

Source the trusted, generated local .env per README. create-secrets.py emits a Kubernetes List directly into kubectl create; do not save its output or print secret values. Four Opaque Secrets isolate payment/ledger DB passwords and signing/login vs public verification credentials. The payment service receives only payment DB and payment auth; processor receives only ledger DB and verification key; console receives none. Kubernetes Secret base64 is not encryption; cluster administrator access can expose values. A ConfigMap provides nonsecret runtime configuration; Lab disabled by default. Changing a ConfigMap/Secret environment value requires a deliberate rollout. No production secret manager or network policy.

Application pods run non-root, drop all capabilities, use RuntimeDefault seccomp, disallow privilege escalation, do not mount service account tokens, and use read-only root filesystems with writable /tmp. The StatefulSets retain image-specific startup requirements, their own resource limits and persistent storage. Startup probes protect slow startup; readiness gates HTTP routing, liveness detects a nonresponsive process. Default Spring probes do not establish all dependency health; console health is Nginx-only. Requests/limits are initial demo settings, not tuned production capacity. RollingUpdate maxSurge 1/maxUnavailable 0 is a configuration, not proof of zero downtime.

## Inspection and cleanup

```sh
kubectl --context kind-payment-engine -n payment-engine get pods,svc,pvc,jobs
kubectl --context kind-payment-engine -n payment-engine rollout status deployment/payment-service
kubectl --context kind-payment-engine -n payment-engine rollout status deployment/transaction-processor
kubectl --context kind-payment-engine -n payment-engine port-forward --address 127.0.0.1 service/console 8080:8080
```

Stop port-forward with Ctrl+C. Do not delete PVCs to rerun experiments. The kind cluster's local disk is not a backup; deleting the dedicated cluster destroys its data. Only for a confirmed disposable cluster, after inspection, use kind delete cluster --name payment-engine. The deployment script does not automatically perform cleanup or reset an existing namespace.

## Scale-out and recovery acceptance

The baseline manifests keep one replica per application. The additional CI-only tests/containers/kubernetes_recovery.py starts after the existing one-payment smoke and requires the CI-owned disposable environment, fixed context and initial history/balances. It performs bounded changes to that test cluster only. Do not run it against persistent or shared data.

1. Verify the existing processor consumer group, scale to two and three Ready pods, and query Kafka's consumer-group CLI. Match each member host to a Ready pod IP and require unique coverage of request partitions 0, 1 and 2. Three partitions limit useful concurrency for this single-listener group; same-source requests still use a single partition.
2. Submit twelve distinct BRL 2.00 payments with four HTTP workers, verify all terminal journals. Replace one assigned processor pod through normal Kubernetes deletion, confirm its old UID/member are absent and the three partitions are reassigned across Ready pods. Submit eight more distinct payments and repeat the twelve original keys. Verify exact original/new IDs, twenty new journal pairs, both published outbox sets, balances 955.00/45.00 and reconciliation (including the prior smoke payment).
3. Scale processor back to one and observe the drained request group. Replace the two PostgreSQL and Kafka pods sequentially with the workload idle. Confirm changed pod UIDs and identical bound PVC UIDs/volume names, durable journal/outbox IDs, request group committed offsets/log ends and account balances.
4. Submit one final BRL 2.00 payment after recovery; require 22 total completed payments and 44 ledger entries, balances 953.00/47.00 and consistent reconciliation.

Kubernetes CI #4 (run 49805129137, job 153447121477) verified all these assertions: 22 completed payments, 44 entries, no duplicated posting, balances 953.00/47.00 and consistent reconciliation. CI #3 passed baseline HTTP smoke but timed out before scaling because the original parser did not match Kafka 4.0.0 verbose CLI syntax. The correction follows the [Kafka 4.0.0 ConsumerGroupCommand source](https://github.com/apache/kafka/blob/4.0.0/tools/src/main/java/org/apache/kafka/tools/consumer/group/ConsumerGroupCommand.java): named header columns, CURRENT-ASSIGNMENT formatted as topic:0,1,2, separate target assignment and epoch fields. Six parser regression tests run before cluster setup; timeout diagnostics include the raw group output and Ready pod IPs. Real membership, pod IP and partition coverage checks remain mandatory; corrected cluster acceptance passed in CI #4. Test uses normal pod termination, not forced commit-window crash (covered separately by the E2E suite). No artificial traffic benchmark, HPA, production HA, availability guarantee or public restart control. Single-node/single-broker storage and graceful replacement cannot establish resilience to node or disk loss. No data reset, direct SQL mutation or automatic DLT replay.

## Validation

Kubernetes CI verifies the pinned kind binary checksum, builds existing images, creates an isolated cluster, imports images, applies the namespace/Secrets/StatefulSets, waits for rollouts and topic Job, deploys applications, verifies non-root application UIDs and three bound PVCs, then runs tests/containers/smoke.py via the loopback console Service. The smoke verifies static assets, deep links, health endpoints, authentication, idempotent payment and Location, authoritative ledger, exact balances and reconciliation. CI destroys only its own disposable cluster. HTTP smoke is not a browser test. Scale-out, pod replacement and persistence under restart are checked by the additional recovery script after smoke; verify actual CI results. See actual CI evidence in the checkpoint before marking the milestone verified.
