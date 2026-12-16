FROM maven:3.9.11-eclipse-temurin-21 AS build
WORKDIR /build
COPY pom.xml .
RUN for attempt in 1 2 3; do \
        if mvn -B -ntp -U dependency:go-offline; then exit 0; fi; \
        if [ "$attempt" -eq 3 ]; then exit 1; fi; \
        sleep "$((attempt * 15))"; \
    done
COPY src src
RUN for attempt in 1 2 3; do \
        if mvn -B -ntp -U -DskipTests package; then exit 0; fi; \
        if [ "$attempt" -eq 3 ]; then exit 1; fi; \
        sleep "$((attempt * 15))"; \
    done

FROM eclipse-temurin:21.0.13.1_2-jre-jammy
# Refresh signed indexes on each bounded retry; never bypass package integrity checks.
RUN set -eu; \
    for attempt in 1 2 3; do \
        rm -rf /var/lib/apt/lists/*; \
        if apt-get -o Acquire::Retries=2 -o Acquire::http::Timeout=30 -o APT::Update::Error-Mode=any update \
            && apt-get -o Acquire::Retries=2 -o Acquire::http::Timeout=30 install -y --no-install-recommends curl; then \
            break; \
        fi; \
        if [ "$attempt" -eq 3 ]; then exit 1; fi; \
        sleep "$((attempt * 15))"; \
    done \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 app \
    && useradd --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin app
WORKDIR /app
COPY --from=build /build/target/transaction-processor-0.1.0-SNAPSHOT.jar /app/application.jar
USER 10001:10001
ENV SERVER_ADDRESS=0.0.0.0
EXPOSE 8082
HEALTHCHECK --interval=10s --timeout=5s --start-period=60s --retries=12 \
    CMD curl -fsS --max-time 4 http://127.0.0.1:8082/actuator/health/readiness || exit 1
ENTRYPOINT ["java", "-jar", "/app/application.jar"]
