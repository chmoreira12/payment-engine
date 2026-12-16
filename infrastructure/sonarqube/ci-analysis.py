"""Analyze both backends on a fresh, CI-owned loopback SonarQube instance."""
import base64
import json
import os
import secrets
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

BASE = "http://127.0.0.1:9000"
SERVICES = ("payment-service", "transaction-processor")
ROOT = Path(__file__).resolve().parents[2]


def api(path, password=None, fields=None):
    headers = {}
    if password is not None:
        credential = base64.b64encode(("admin:" + password).encode()).decode()
        headers["Authorization"] = "Basic " + credential
    data = None if fields is None else urllib.parse.urlencode(fields).encode()
    if data is not None:
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    req = urllib.request.Request(BASE + path, data=data, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=20) as response:
            raw = response.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        raise RuntimeError(f"{path.split('?')[0]} returned HTTP {exc.code}") from None


def wait_for_server():
    deadline = time.monotonic() + 300
    while time.monotonic() < deadline:
        try:
            if api("/api/system/status").get("status") == "UP":
                print("SonarQube is UP", flush=True)
                return
        except (OSError, RuntimeError, ValueError):
            pass
        time.sleep(5)
    raise RuntimeError("SonarQube did not become UP")


def main():
    if os.environ.get("GITHUB_ACTIONS") != "true":
        raise SystemExit("Only run on a fresh CI-owned SonarQube instance")
    wait_for_server()
    password = secrets.token_urlsafe(32)
    print("::add-mask::" + password, flush=True)
    # Fresh server only. Never reset a configured local or remote instance.
    api("/api/users/change_password", "admin", {
        "login": "admin", "previousPassword": "admin", "password": password,
    })
    report_dir = ROOT / "sonar-ci-results"
    report_dir.mkdir(exist_ok=True)
    failed = False
    for service in SERVICES:
        key = "payment-engine-" + service
        api("/api/projects/create", password, {"project": key, "name": "Payment Engine - " + service,
                                               "mainBranch": "main"})
        token = api("/api/user_tokens/generate", password, {
            "name": key + "-ci", "type": "PROJECT_ANALYSIS_TOKEN", "projectKey": key,
        })["token"]
        print("::add-mask::" + token, flush=True)
        env = dict(os.environ, SONAR_TOKEN=token, SONAR_HOST_URL=BASE)
        result = subprocess.run(["bash", str(ROOT / "infrastructure/sonarqube/scan-service.sh"), service],
                                cwd=ROOT, env=env, check=False, timeout=900)
        evidence = {"project": key, "scannerExitCode": result.returncode}
        try:
            params = urllib.parse.urlencode({"projectKey": key})
            evidence["qualityGate"] = api("/api/qualitygates/project_status?" + params, password)["projectStatus"]
            params = urllib.parse.urlencode({
                "component": key,
                "metricKeys": "coverage,duplicated_lines_density,ncloc,security_hotspots,security_hotspots_reviewed",
            })
            evidence["measures"] = api("/api/measures/component?" + params, password)["component"]["measures"]
        except (OSError, RuntimeError, KeyError, ValueError) as exc:
            evidence["reportError"] = str(exc)
        (report_dir / (service + ".json")).write_text(json.dumps(evidence, indent=2) + "\n")
        print(json.dumps(evidence), flush=True)
        status = evidence.get("qualityGate", {}).get("status")
        if result.returncode != 0 or status != "OK" or "reportError" in evidence:
            failed = True
    if failed:
        raise SystemExit("One or more SonarQube analyses or quality gates did not pass")


if __name__ == "__main__":
    main()
