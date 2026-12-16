# Experimental resource profiles

The baseline Load CI #1 (49821441058, job 153504619790) passed 1000 payments, 2000 ledger entries, 10 same-key repeats, zero HTTP errors and reconciled balances. Measured 224.51 HTTP acceptances/s, mean 70.58ms, P50 53.93ms, P95 114.20ms, P99 853.06ms, submission wall 4.76s, observed completion wall 112.58s (8.88/s). These are runner-specific observations, not production capacity.

## Runtime budgets

| Container | Compact MiB | Balanced MiB |
| --- | ---: | ---: |
| Payment Service | 384 | 640 |
| Transaction Processor | 384 | 640 |
| Payments PostgreSQL | 128 | 320 |
| Ledger PostgreSQL | 128 | 320 |
| Kafka | 576 | 768 |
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

## First constrained results and compact adjustment

Load CI #3 (49823403093) passed baseline and balanced; compact failed at Kafka startup (exit 1 before k6). The original cleanup did not preserve broker logs, so the precise cause is not established. Balanced job 153511723735 measured 1190.983 MiB simultaneous sampled peak across six runtime containers, zero final OOM/restarts, 1000 completed, 2000 entries, 10 repeats and reconciliation true. HTTP acceptance 72.20/s, P95 386.54ms, P99 2143.49ms, observed completion 121.31s. Baseline job 153511723285 measured 361.92 HTTP acceptances/s, P95 69.47ms and observed completion 108.53s.

The adjusted compact profile moves 64 MiB from each PostgreSQL container to Kafka (448 to 576 MiB), increases Kafka heap from 192 to 256 MiB and reduces internal offsets and transaction topic partition defaults to five for a fresh disposable broker. Business topics remain unchanged. Do not apply internal-topic defaults as an in-place repartitioning procedure. Runtime sum remains 1664 MiB; the smaller database budgets require validation. The runner now captures targeted Kafka logs and exit/OOM state before cleanup, without dumping container environment variables. These are hypotheses and diagnostic improvements, not proof of the original root cause.

## Revised compact acceptance

Load CI #4 (49868698031) passed all three profiles. Each completed 1000 payments, 2000 entries, ten repeated requests and reconciliation with zero HTTP errors. Both constrained profiles passed enforced limits and final health/OOM/restart checks.

| Metric | Baseline | Compact | Balanced |
| --- | ---: | ---: | ---: |
| HTTP acceptances/s | 281.64 | 43.29 | 61.84 |
| HTTP P95 ms | 83.98 | 512.73 | 394.68 |
| Observed completion wall s | 109.07 | 132.95 | 124.68 |
| Sampled simultaneous peak MiB | Not measured | 1123.476 | 1194.748 |

Compact job 153672779533; balanced job 153672779255; baseline job 153672778602. Compact is a viable candidate for actual 2 GiB host validation, not proof of host-wide capacity. The 384 MiB theoretical margin at configured limits excludes transient init, OS, Docker and optional tools. No hosting purchased.

## Separate relay scheduling experiment

The default remains 10 attempts per tick and 1000 ms fixed delay. The optional compose.outbox-tuned.yaml overlay uses 25 attempts and 250 ms. Every attempt still uses its own transaction and existing acknowledgement/retry semantics. The new bound accepts 1–100 attempts. Unit tests cover the bound, empty queue and unexpected exception. Load CI compares default and tuned on compact and balanced with identical financial criteria; no claimed improvement until measurements are available.

To reproduce, set LOAD_OUTBOX_MODE=tuned in addition to the existing resource profile variables. Reports identify both configurations.

Status: compact and balanced default profiles verified; tuned comparison pending.


## First tuning comparison (Load CI #5)

Backend #35, E2E #31 and Kubernetes #13 passed. Four of five load cases passed. Balanced tuned failed before workload execution: Ubuntu security package index size mismatch (4660965 versus 4660961 bytes), consistent with a mirror sync. No financial or tuned-balanced runtime result exists for that case. Both Dockerfiles now retry signed package index refresh and curl installation up to three times with bounded download retries and backoff; integrity checks remain enabled. Load CI now triggers on Dockerfile changes.

| Metric | Compact default | Compact tuned |
| --- | ---: | ---: |
| Observed completion wall s | 132.089 | 56.713 |
| Observed completions/s | 7.571 | 17.633 |
| HTTP acceptances/s | 55.500 | 38.606 |
| HTTP P95 ms | 489.228 | 617.470 |
| Sampled simultaneous peak MiB | 1184.802 | 1123.146 |

Jobs 153681907917 and 153681908770 both verified 1000 settled, 2000 entries, ten repeats, zero HTTP errors, reconciled balances and final no OOM/restarts. Observed completion wall time decreased 57.1%, with a slower HTTP intake. Separate runners and single observations limit causal inference; default remains unchanged. Await the full five-case rerun before declaring tuning accepted.

## Second tuning comparison (Load CI #6)

Load #6 (49873779069) passed baseline/default, balanced/default, compact/tuned and balanced/tuned. Compact/default job 153690726853 failed before workload: Maven Central HTTP 429 for Spring Boot parent 4.0.10, exhausting existing retry attempts. Backend #36, E2E #32, Infrastructure #14 and Kubernetes #14 passed.

| Metric | Compact tuned | Balanced default | Balanced tuned |
| --- | ---: | ---: | ---: |
| Observed completion wall s | 57.212 | 117.715 | 30.769 |
| HTTP acceptances/s | 42.685 | 81.318 | 84.854 |
| HTTP P95 ms | 588.399 | 303.843 | 298.813 |
| Sampled simultaneous peak MiB | 1189.355 | 1199.583 | 1103.898 |

Jobs 153690726873, 153690727171 and 153690726994 respectively. All passed financial and runtime acceptance. Compact tuned repeated its improvement versus the #5 default, balanced tuned reduced observed wall time 73.9% versus #6 default; independent runner samples, not production guarantees. Default scheduling remains unchanged.

Load CI now builds all three application images once (serial Compose build), saves them as a compressed short-retention artifact, and each matrix job imports the same images and runs with --no-build. This reduces redundant dependency acquisition and improves comparability; it cannot eliminate upstream outages. Local runner still builds by default; LOAD_PREBUILT_IMAGES=true is optional and requires the three local image tags. Full new matrix acceptance pending.

## Shared-image acceptance (Load CI #7)

Load CI #7 (49876006374) succeeded: build-images job 153698675109 and all five independent workloads passed using the shared application image artifact. Each verified 1000 completed, 2000 payment entries, ten repeats, drained outboxes, reconciled balances and zero HTTP errors. Constrained jobs passed enforced limits and final health/OOM/restart checks.

| Case | Job | Completion wall s | HTTP acceptances/s | HTTP P95 ms | Sampled peak MiB |
| --- | --- | ---: | ---: | ---: | ---: |
| Baseline/default | 153699476545 | 113.274 | 210.882 | 135.290 | Not measured |
| Compact/default | 153699476634 | 121.273 | 71.613 | 393.026 | 1125.057 |
| Compact/tuned | 153699476526 | 51.913 | 42.673 | 597.451 | 1158.102 |
| Balanced/default | 153699476476 | 118.397 | 87.086 | 293.080 | 1202.401 |
| Balanced/tuned | 153699476778 | 40.052 | 60.289 | 414.006 | 1127.756 |

Both tuned workloads verified, with observed completion wall reductions of 57.2% and 66.2%; HTTP intake latency increased. Default unchanged, tuned remains opt-in. Measurements are runner-specific and do not establish actual VPS capacity or production SLAs.
