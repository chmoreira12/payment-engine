#!/usr/bin/env bash
# Run after a successful Maven clean verify of the selected service.
set -euo pipefail

case "${1:-}" in
    payment-service|transaction-processor) service="$1" ;;
    *) echo "Usage: $0 payment-service|transaction-processor" >&2; exit 2 ;;
esac
: "${SONAR_TOKEN:?Set a project-scoped analysis token}"
: "${JAVA_HOME:?Set JAVA_HOME to the Java 21 JDK}"
test -x "$JAVA_HOME/bin/javac"
export SONAR_HOST_URL="${SONAR_HOST_URL:-http://127.0.0.1:9000}"
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root/services/$service"

# Never analyze stale/missing binaries or silently omit coverage.
test -d target/classes
test -s target/site/jacoco/jacoco.xml
test -n "$(find target/surefire-reports -name 'TEST-*.xml' -print -quit)"

# The token is read from SONAR_TOKEN, not a command line argument.
# A failed/timed-out quality gate is a failed command.
mvn -B -ntp org.sonarsource.scanner.maven:sonar-maven-plugin:5.2.0.4988:sonar \
    "-Dsonar.projectKey=payment-engine-$service" \
    "-Dsonar.projectName=Payment Engine - $service" \
    -Dsonar.java.jdkHome="$JAVA_HOME" \
    -Dsonar.coverage.jacoco.xmlReportPaths=target/site/jacoco/jacoco.xml \
    -Dsonar.junit.reportPaths=target/surefire-reports \
    -Dsonar.qualitygate.wait=true \
    -Dsonar.qualitygate.timeout=300
