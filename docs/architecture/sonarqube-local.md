# Local SonarQube and quality policy

Status: initial SonarQube CI #1 (49812226101) verified both real analyses and baseline gates. Payment coverage 69.1% (1101 ncloc), processor 67.1% (971 ncloc); both 0.0% duplication and zero security hotspots. Both gates OK with no applicable conditions on the first analysis; new-code enforcement not verified. Jenkins execution deferred to owner's local test.

## Scope

Run self-managed SonarQube Community Build locally, not a paid hosted service. Keep the Sonar database completely separate from the financial databases. The official pinned image is sonarqube:26.12.0.136340-community; PostgreSQL 17.6 is supported. The scanner is SonarScanner for Maven 5.2.0.4988, with JDK 21 and a project-scoped token. The two backend projects are analyzed independently; Community Build analyzes the main branch, not paid branch/PR features. Angular remains covered by its unit tests and JUnit reports; it is not part of these two Sonar projects. No production runtime dependency on SonarQube.

## Start the local server

Docker, sufficient local CPU/RAM, persistent disk and Linux kernel prerequisites are required. Check the [Linux prerequisites](https://docs.sonarsource.com/sonarqube-community-build/server-installation/pre-installation/linux) and [host requirements](https://docs.sonarsource.com/sonarqube-community-build/server-installation/server-host-requirements). On a dedicated Linux development host, if below the required limit, adjust vm.max_map_count to at least 524288 (the setting is host-wide; do not lower a higher existing value). Check fs.file-max >= 131072 and process limits as described in the official docs. The Compose service sets nofile 131072 and nproc 8192. Do not disable Elasticsearch bootstrap checks to force startup. Avoid running full load experiments simultaneously on limited hardware.

From repository root, create a separate ignored environment file only for a fresh local instance; do not overwrite an existing password or reuse financial credentials:

```sh
umask 077
printf 'SONAR_DB_PASSWORD=%s\n' "$(openssl rand -hex 24)" > infrastructure/sonarqube/.env
docker compose --env-file infrastructure/sonarqube/.env -f infrastructure/sonarqube/compose.yaml up -d
curl -fsS http://127.0.0.1:9000/api/system/status
```

When status is UP, open http://127.0.0.1:9000. On first login change the default administrator password immediately. Keep authentication enabled. Do not expose port 9000 publicly or use the admin password as a scanner credential. The PostgreSQL container is not exposed to the host. Persistent volumes preserve analysis history, configuration and database state.

## Project and token setup

Create two local/manual projects with these keys and main branch name main:

| Project | Project key | Jenkins Secret text credential ID |
| --- | --- | --- |
| Payment Service | payment-engine-payment-service | sonar-payment-service-token |
| Transaction Processor | payment-engine-transaction-processor | sonar-transaction-processor-token |

Select the built-in Sonar way quality gate and a deliberate new-code definition (Previous version for local baseline; review when releasing a new Maven version). Verify the actual gate conditions in the UI. Use an individual project analysis token for each project, with appropriate expiry and Execute Analysis permission. Store tokens in Jenkins Secret text credentials or temporary local environment variables; never commit them, put them on the command line, or print them. Use full Git history for SCM attribution.

## Policy

Use the server's actual Sonar way gate, not a script that guesses status. The intended new-code policy is coverage at least 80%, duplicated lines at most 3%, no new issues as defined by the active quality mode and all new security hotspots reviewed. See [understanding quality gates](https://docs.sonarsource.com/sonarqube-community-build/quality-standards-administration/managing-quality-gates/introduction-to-quality-gates). Inspect actual conditions and active mode on the running version. The default small-change exemption may skip coverage/duplication on small diffs; configure deliberately in the server if stricter behavior is needed. Initial analysis establishes a baseline: new-code metrics may be absent and an OK gate does not prove 80% overall coverage, no existing findings or production security. Review overall issues and coverage separately. Never auto-mark hotspots reviewed or lower thresholds merely to make a failing pipeline green. No hard overall coverage target is imposed yet.

## Run a scan

Use a trusted Java 21/Maven 3.9.x environment with Docker for Testcontainers. Ensure JAVA_HOME points to the JDK. For each service, run Maven verification first:

```sh
mvn -B -ntp -f services/payment-service/pom.xml clean verify
# Export this project's token as SONAR_TOKEN securely (not in shell history).
bash infrastructure/sonarqube/scan-service.sh payment-service
unset SONAR_TOKEN

mvn -B -ntp -f services/transaction-processor/pom.xml clean verify
# Export the other project's token as SONAR_TOKEN securely.
bash infrastructure/sonarqube/scan-service.sh transaction-processor
unset SONAR_TOKEN
```

The script requires target/classes, nonempty JaCoCo XML and Surefire reports, uses the pinned scanner and waits up to 300s for the actual server gate. Nonzero scanner/gate exit fails the caller. Use only freshly verified outputs. SONAR_HOST_URL defaults to loopback. No additional Maven runtime dependency or application code changes. Jenkins runs the same script after verification with RUN_SONAR=true (default); configure the two Secret text credentials and JAVA_HOME on the trusted host agent. A verification-only run is explicitly labeled and not a gate pass. No Sonar webhook/plugin is required because the scanner waits directly.

## Independent CI

SonarQube CI runs for Sonar configuration changes on main and manual dispatch, not every push or arbitrary PR. It uses a fresh isolated runner with full checkout, real Maven verify, loopback SonarQube and separate database. It changes the initial admin password only on that disposable server, creates separate projects and analysis tokens, masks random credentials, runs both analyses, collects actual scanner exit codes, quality gate status/conditions and overall coverage/duplication/lines/hotspots from the Web API in JSON. A scanner failure or non-OK gate fails CI. It archives evidence (no credentials) and removes only its own temporary volumes. This establishes actual baseline analysis, not persistent new-code history or a Jenkins execution. The persistent local server is used for ongoing new-code quality decisions; hosted CI cannot reach the owner's loopback server. No public tunnel required. CI execution and actual measures must be checked before asserting success.

Stop local SonarQube with docker compose --env-file infrastructure/sonarqube/.env -f infrastructure/sonarqube/compose.yaml down. Do not add -v unless deliberately discarding all local history and database data.
