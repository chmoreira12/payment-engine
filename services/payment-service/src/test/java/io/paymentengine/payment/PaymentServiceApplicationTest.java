package io.paymentengine.payment;

import org.junit.jupiter.api.Test;
import io.paymentengine.payment.application.PaymentService;
import io.paymentengine.payment.domain.PaymentCommand;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import java.util.UUID;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.kafka.KafkaContainer;
import org.apache.kafka.clients.admin.Admin;
import org.apache.kafka.clients.admin.AdminClientConfig;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;

@Testcontainers
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "payment.outbox.scheduler.enabled=false")
class PaymentServiceApplicationTest {

    @Container
    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17.6")
            .withDatabaseName("payments")
            .withUsername("payment_app");

    @Container
    static final KafkaContainer kafka = new KafkaContainer("apache/kafka:4.0.0");

    @DynamicPropertySource
    static void infrastructureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
        registry.add("spring.kafka.bootstrap-servers", kafka::getBootstrapServers);
    }

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void connectsToRealPostgresAndKafka() throws Exception {
        assertThat(jdbc.queryForObject("select current_database()", String.class))
                .isEqualTo("payments");
        try (var admin = Admin.create(Map.of(
                AdminClientConfig.BOOTSTRAP_SERVERS_CONFIG, kafka.getBootstrapServers(),
                AdminClientConfig.REQUEST_TIMEOUT_MS_CONFIG, 5000,
                AdminClientConfig.DEFAULT_API_TIMEOUT_MS_CONFIG, 10000))) {
            assertThat(admin.describeCluster().nodes().get(15, TimeUnit.SECONDS))
                    .isNotEmpty();
        }
    }

    @Autowired
    private PaymentService service;

    @Autowired
    private PlatformTransactionManager transactionManager;

    private static final UUID SOURCE = UUID.fromString("44d56a27-c613-448d-8b31-95e4545d5dd9");
    private static final UUID DESTINATION = UUID.fromString("ae6a2490-ef7f-4ec8-acaf-789322db9b6d");

    private String payload(String amountJson) {
        return """
                {"sourceAccountId":"%s","destinationAccountId":"%s","amount":%s,"currency":"BRL"}
                """.formatted(SOURCE, DESTINATION, amountJson);
    }

    private HttpRequest request(String key, String body) {
        return HttpRequest.newBuilder()
                .uri(URI.create("http://localhost:" + port + "/api/v1/payments"))
                .header("Content-Type", "application/json")
                .header("Idempotency-Key", key)
                .timeout(Duration.ofSeconds(30))
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build();
    }

    private long paymentCount(String key) {
        return jdbc.queryForObject("select count(*) from payments where caller_scope = 'local-demo' and idempotency_key = ?", Long.class, key);
    }

    private long outboxCount(String key) {
        return jdbc.queryForObject("""
                select count(*) from payment_outbox o join payments p on p.id = o.payment_id
                where p.caller_scope = 'local-demo' and p.idempotency_key = ?
                """, Long.class, key);
    }

    @Test
    void acceptsPaymentAndPersistsVersionedOutboxEvent() throws Exception {
        String key = UUID.randomUUID().toString();
        try (var client = HttpClient.newHttpClient()) {
            var created = client.send(request(key, payload("\"500.00\"")), HttpResponse.BodyHandlers.ofString());
            assertThat(created.statusCode()).isEqualTo(202);
            assertThat(created.body()).contains("\"status\":\"PENDING\"", "\"amount\":\"500.00\"");
            String location = created.headers().firstValue("Location").orElseThrow();
            var fetched = client.send(HttpRequest.newBuilder()
                    .uri(URI.create("http://localhost:" + port + location)).GET().build(),
                    HttpResponse.BodyHandlers.ofString());
            assertThat(fetched.statusCode()).isEqualTo(200);
            assertThat(fetched.body()).isEqualTo(created.body());
        }
        assertThat(paymentCount(key)).isEqualTo(1);
        assertThat(outboxCount(key)).isEqualTo(1);
        var event = jdbc.queryForMap("""
                select o.topic, o.event_key, o.published_at,
                       o.payload->>'eventType' as event_type,
                       o.payload->>'schemaVersion' as version,
                       o.payload->'payload'->>'amount' as amount,
                       o.payload->>'paymentId' as payment_id,
                       p.id::text as expected_id,
                       jsonb_typeof(o.payload->'occurredAt') as timestamp_type
                from payment_outbox o join payments p on p.id = o.payment_id
                where p.idempotency_key = ?
                """, key);
        assertThat(event).containsEntry("topic", "payments.requested.v1")
                .containsEntry("event_key", SOURCE.toString())
                .containsEntry("event_type", "PaymentRequested")
                .containsEntry("version", "1")
                .containsEntry("amount", "500.00")
                .containsEntry("timestamp_type", "string")
                .containsEntry("published_at", null);
        assertThat(event.get("payment_id")).isEqualTo(event.get("expected_id"));
    }

    @Test
    void identicalConcurrentRequestsCreateOnePaymentAndOneEvent() throws Exception {
        String key = UUID.randomUUID().toString();
        try (var client = HttpClient.newHttpClient()) {
            List<CompletableFuture<HttpResponse<String>>> futures = IntStream.range(0, 12)
                    .mapToObj(i -> client.sendAsync(request(key, payload(i % 2 == 0 ? "\"10\"" : "\"10.00\"")),
                            HttpResponse.BodyHandlers.ofString()))
                    .toList();
            CompletableFuture.allOf(futures.toArray(CompletableFuture[]::new)).get(60, TimeUnit.SECONDS);
            var responses = futures.stream().map(CompletableFuture::join).toList();
            assertThat(responses).allMatch(response -> response.statusCode() == 202);
            assertThat(responses.stream().map(response -> response.headers().firstValue("Location").orElseThrow()).distinct().toList())
                    .hasSize(1);
            var conflict = client.send(request(key, payload("\"11.00\"")), HttpResponse.BodyHandlers.ofString());
            assertThat(conflict.statusCode()).isEqualTo(409);
        }
        assertThat(paymentCount(key)).isEqualTo(1);
        assertThat(outboxCount(key)).isEqualTo(1);
    }

    @Test
    void rejectsInvalidAmountsWithoutPersistingAnything() throws Exception {
        try (var client = HttpClient.newHttpClient()) {
            for (String amount : List.of("12.34", "\"0\"", "\"-1\"", "\"1.001\"", "\"1e2\"", "\"100000000000000000.00\"")) {
                String key = UUID.randomUUID().toString();
                var response = client.send(request(key, payload(amount)), HttpResponse.BodyHandlers.ofString());
                assertThat(response.statusCode()).as(amount).isEqualTo(400);
                assertThat(paymentCount(key)).isZero();
                assertThat(outboxCount(key)).isZero();
            }
        }
    }

    @Test
    void rollsBackPaymentAndOutboxTogether() {
        String key = UUID.randomUUID().toString();
        var command = PaymentCommand.from(SOURCE, DESTINATION, "2.00", "BRL");
        var tx = new TransactionTemplate(transactionManager);
        assertThatThrownBy(() -> tx.executeWithoutResult(status -> {
            service.submit("local-demo", key, command);
            assertThat(paymentCount(key)).isEqualTo(1);
            assertThat(outboxCount(key)).isEqualTo(1);
            throw new IllegalStateException("deliberate rollback");
        })).isInstanceOf(IllegalStateException.class).hasMessage("deliberate rollback");
        assertThat(paymentCount(key)).isZero();
        assertThat(outboxCount(key)).isZero();
    }

    @LocalServerPort
    private int port;

    @Test
    void exposesHealthyApplicationOverHttp() throws Exception {
        try (var client = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .build()) {
            var request = HttpRequest.newBuilder()
                    .uri(URI.create("http://localhost:" + port + "/actuator/health"))
                    .timeout(Duration.ofSeconds(5))
                    .GET()
                    .build();

            var response = client.send(request, HttpResponse.BodyHandlers.ofString());

            assertThat(response.statusCode()).isEqualTo(200);
            assertThat(response.body()).contains("\"status\":\"UP\"");
        }
    }
}
