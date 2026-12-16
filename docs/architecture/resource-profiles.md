# Experimental resource profiles

The baseline Load CI #1 (49821441058, job 153504619790) passed 1000 payments, 2000 ledger entries, 10 same-key repeats, zero HTTP errors and reconciled balances. Measured 224.51 HTTP acceptances/s, mean 70.58ms, P50 53.93ms, P95 114.20ms, P99 853.06ms, submission wall 4.76s, observed completion wall 112.58s (8.88/s). These are runner-specific observations, not production capacity.

## Runtime budgets

| Container | Compact MiB | Balanced MiB |
| --- | ---: | ---: |
| Payment Service | 384 | 640 |
| Transaction Processor | 384 | 640 |
| Payments PostgreSQL | 192 | 320 |
| Ledger PostgreSQL | 192 | 320 |
| Kafka | 448 | 768 |
| Console | 64 | 64 |
| Total | 1664 | 2752 |

Kafka initialization separately has a transient 192 MiB limit. The compact profile targets investigation of a 2 GiB host; balanced targets investigation of 4 GiB. Neither simulates host-wide pressure, CPU contention, disk performance, Docker daemon, kernel, reverse proxy or other services. The load generator and image build run outside runtime budgets. Observability, Jenkins, Sonar and Kubernetes are excluded; use prebuilt application images on a small host. Do not infer a VPS size from container limits alone.

Both profiles set per-container CPU limits, disable additional swap allowance, bound Java heap and direct memory, use SerialGC, reduce Hikari pool and Tomcat threads, bound PostgreSQL connections and buffers, and reduce Kafka heap and thread counts. JVM native memory still needs headroom. These are experimental initial settings, not proven optimal. No change to financial semantics or outbox scheduling; baseline ten attempts per tick and one-second delay remain unchanged to isolate the resource comparison.

## Reproduce

Use the prerequisites and disposable credentials in [load testing](load-testing.md). On a Linux host with the fixed loopback ports free:

```sh
LOAD_DISPOSABLE_CONFIRM=true LOAD_RESOURCE_PROFILE=compact LOAD_REPORT_DIR=/tmp/payment-compact python3 tests/load/run.py
LOAD_DISPOSABLE_CONFIRM=true LOAD_RESOURCE_PROFILE=balanced LOAD_REPORT_DIR=/tmp/payment-balanced python3 tests/load/run.py
```

Load CI matrix runs baseline, compact and balanced independently. The constrained cases verify configured cgroup limits via Docker inspect, sample Docker stats approximately every three seconds through startup and load, require at least one complete sample and verify all six runtime services remain running without OOM/restart at final inspection. Docker stats memory excludes some cache; sampled peaks are not exact maxima. No continuous host-wide stability guarantee. JSON artifacts include resource-samples, resource-result, k6-summary and verified-result when successful. Compare financial correctness and latency first, then sampled memory and CPU. Investigate failures before recommending hosting. Outbox performance tuning is a separate experiment if needed.

Status: profiles and matrix implemented; constrained execution evidence pending.
