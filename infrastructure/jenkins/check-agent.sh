#!/usr/bin/env bash
set -euo pipefail

for tool in git java mvn node npm docker; do
    command -v "$tool" >/dev/null || { echo "Missing required tool: $tool" >&2; exit 1; }
done
java -version 2>&1
java -version 2>&1 | grep -Eq 'version "21([."]|$)'
maven_info=$(mvn -version)
printf '%s\n' "$maven_info"
grep -Eq 'Apache Maven 3\.9\.' <<< "$maven_info"
grep -Eq 'Java version: 21([., ]|$)' <<< "$maven_info"
test "$(node -p 'process.versions.node')" = "22.16.0"
node --version
npm --version
# Testcontainers must reach the agent's Docker daemon.
docker info --format '{{.ServerVersion}}'
git --version
