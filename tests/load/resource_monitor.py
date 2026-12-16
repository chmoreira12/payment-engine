"""Sample Docker runtime resources without claiming host-wide memory usage."""
import json
import subprocess
import threading
import time

LIMITS = {
    "compact": {"payment-service": 384, "transaction-processor": 384,
                "payments-db": 192, "ledger-db": 192, "kafka": 448, "console": 64},
    "balanced": {"payment-service": 640, "transaction-processor": 640,
                 "payments-db": 320, "ledger-db": 320, "kafka": 768, "console": 64},
}
CPU = {"compact": 0.50, "balanced": 0.75}
MIB = 1024 * 1024


def docker(*args):
    return subprocess.check_output(["docker", *args], text=True, timeout=20)


def bytes_used(value):
    number, unit = value.strip().split() if " " in value.strip() else split_unit(value.strip())
    return float(number) * {"B": 1, "KiB": 1024, "MiB": MIB, "GiB": 1024 * MIB,
                            "kB": 1000, "MB": 1000000, "GB": 1000000000}[unit]


def split_unit(value):
    index = next(i for i, ch in enumerate(value) if ch.isalpha())
    return value[:index], value[index:]


class ResourceMonitor:
    def __init__(self, project, profile, report):
        self.project = project
        self.profile = profile
        self.report = report
        self.samples = []
        self.errors = []
        self.finished = threading.Event()
        self.thread = threading.Thread(target=self.collect, daemon=True)
        self.started = time.monotonic()

    def start(self):
        self.thread.start()

    def containers(self):
        ids = docker("ps", "-aq", "--filter", "label=com.docker.compose.project=" + self.project).split()
        return json.loads(docker("inspect", *ids)) if ids else []

    def collect(self):
        while not self.finished.is_set():
            try:
                containers = self.containers()
                running = {c["Id"]: c["Config"]["Labels"]["com.docker.compose.service"]
                           for c in containers if c["State"]["Running"]}
                if running:
                    data = docker("stats", "--no-stream", "--format", "{{json .}}", *running)
                    sample = {}
                    for line in data.splitlines():
                        row = json.loads(line)
                        service = next(name for cid, name in running.items() if cid.startswith(row["ID"]))
                        if service in LIMITS[self.profile]:
                            sample[service] = {
                                "memory_mib": bytes_used(row["MemUsage"].split("/")[0]) / MIB,
                                "cpu_percent": float(row["CPUPerc"].rstrip("%")),
                            }
                    self.samples.append({"elapsed_seconds": time.monotonic() - self.started,
                                         "services": sample})
            except (subprocess.SubprocessError, ValueError, KeyError, StopIteration) as exc:
                self.errors.append(type(exc).__name__)
            self.finished.wait(3)

    def stop(self):
        self.finished.set()
        if self.thread.is_alive():
            self.thread.join(timeout=45)
        (self.report / "resource-samples.json").write_text(json.dumps(
            {"profile": self.profile, "samples": self.samples, "sample_errors": self.errors}, indent=2))

    def finish(self):
        self.stop()
        expected = LIMITS[self.profile]
        actual = {}
        for c in self.containers():
            name = c["Config"]["Labels"]["com.docker.compose.service"]
            if name not in expected:
                continue
            host = c["HostConfig"]
            state = c["State"]
            assert host["Memory"] == expected[name] * MIB, name
            assert host["MemorySwap"] == host["Memory"], name
            assert host["NanoCpus"] == int((0.25 if name == "console" else CPU[self.profile]) * 1e9), name
            assert state["Running"] and not state["OOMKilled"] and c["RestartCount"] == 0, name
            if "Health" in state:
                assert state["Health"]["Status"] == "healthy", name
            actual[name] = {"limit_mib": expected[name], "restart_count": c["RestartCount"],
                            "oom_killed": state["OOMKilled"]}
        assert set(actual) == set(expected), actual
        complete = [s["services"] for s in self.samples if set(s["services"]) == set(expected)]
        assert complete, "No complete resource sample"
        for name in expected:
            observed = [s["services"][name] for s in self.samples if name in s["services"]]
            actual[name]["sampled_peak_memory_mib"] = max(s["memory_mib"] for s in observed)
            actual[name]["sampled_peak_cpu_percent"] = max(s["cpu_percent"] for s in observed)
        result = {"profile": self.profile, "runtime_limit_mib": sum(expected.values()),
                  "sampled_peak_total_memory_mib": max(sum(v["memory_mib"] for v in s.values()) for s in complete),
                  "complete_samples": len(complete), "services": actual}
        (self.report / "resource-result.json").write_text(json.dumps(result, indent=2))
        print("PASS: resource limits enforced, all runtime containers running without OOM or restart", flush=True)
        print(json.dumps(result), flush=True)
