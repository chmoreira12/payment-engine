package io.paymentengine.payment;

import org.junit.jupiter.api.Test;
import io.paymentengine.payment.operations.PaymentOperationsService;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import io.paymentengine.payment.outbox.OutboxRelayRepository;
import io.paymentengine.payment.outbox.OutboxRelayWorker;
import io.paymentengine.payment.outbox.OutboxPublisher;
import io.paymentengine.payment.outbox.OutboxPublishException;
import org.apache.kafka.clients.admin.NewTopic;
import org.apache.kafka.clients.consumer.KafkaConsumer;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.consumer.ConsumerConfig;
import org.apache.kafka.common.TopicPartition;
import org.apache.kafka.common.serialization.StringDeserializer;
import java.util.ArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.time.Instant;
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
        properties = {"payment.outbox.scheduler.enabled=false", "payment.messaging.enabled=false"})
class PaymentServiceApplicationTest {

    @Container
    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17.6")
            .withDatabaseName("payments")
            .withUsername("payment_app");

    @Container
    static final KafkaContainer kafka = new KafkaContainer("apache/kafka:4.0.0");

    private static final java.security.KeyPair JWT_KEYS = generateJwtKeys();
    private static final String OPERATOR_PASSWORD = UUID.randomUUID().toString();
    private static final String PAYMENT_PASSWORD = UUID.randomUUID().toString();

    private static java.security.KeyPair generateJwtKeys() {
        try {
            var generator = java.security.KeyPairGenerator.getInstance("RSA");
            generator.initialize(2048);
            return generator.generateKeyPair();
        } catch (java.security.GeneralSecurityException ex) {
            throw new IllegalStateException(ex);
        }
    }

    @DynamicPropertySource
    static void infrastructureProperties(DynamicPropertyRegistry registry) {
        registry.add("JWT_PUBLIC_KEY", () -> java.util.Base64.getEncoder().encodeToString(JWT_KEYS.getPublic().getEncoded()));
        registry.add("JWT_PRIVATE_KEY", () -> java.util.Base64.getEncoder().encodeToString(JWT_KEYS.getPrivate().getEncoded()));
        registry.add("DEMO_OPERATOR_PASSWORD", () -> OPERATOR_PASSWORD);
        registry.add("DEMO_PAYMENT_PASSWORD", () -> PAYMENT_PASSWORD);
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
        registry.add("spring.kafka.bootstrap-servers", kafka::getBootstrapServers);
    }

    private static final String REQUEST_TOPIC = "payments.requested.v1";

    @BeforeAll
    static void provisionRequestTopic() throws Exception {
        try (var admin = Admin.create(Map.of(
                AdminClientConfig.BOOTSTRAP_SERVERS_CONFIG, kafka.getBootstrapServers()))) {
            admin.createTopics(List.of(new NewTopic(REQUEST_TOPIC, 3, (short) 1)))
                    .all().get(30, TimeUnit.SECONDS);
        }
    }

    @Autowired
    private JdbcTemplate jdbc;

    @BeforeEach
    void clearPaymentRows() {
        jdbc.update("DELETE FROM payment_outbox");
        jdbc.update("DELETE FROM payments");
    }

    @Autowired
    private OutboxRelayWorker relay;

    @Autowired
    private OutboxRelayRepository relayRepository;

    @Autowired
    private OutboxPublisher publisher;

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

    private String token(String username, String password) throws Exception {
        try (var client = HttpClient.newHttpClient()) {
            var response = client.send(HttpRequest.newBuilder()
                    .uri(URI.create("http://localhost:" + port + "/api/v1/auth/token"))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(
                            "{\"username\":\"" + username + "\",\"password\":\"" + password + "\"}"))
                    .build(), HttpResponse.BodyHandlers.ofString());
            assertThat(response.statusCode()).isEqualTo(200);
            return new tools.jackson.databind.json.JsonMapper().readTree(response.body()).path("accessToken").asText();
        }
    }

    private String operatorToken;
    private synchronized String authorization() {
        if (operatorToken == null) {
            try {
                operatorToken = "Bearer " + token("local-demo", OPERATOR_PASSWORD);
            } catch (Exception ex) {
                throw new IllegalStateException(ex);
            }
        }
        return operatorToken;
    }

    private HttpRequest request(String key, String body) {
        return HttpRequest.newBuilder()
                .uri(URI.create("http://localhost:" + port + "/api/v1/payments"))
                .header("Content-Type", "application/json")
                .header("Authorization", authorization())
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
                    .uri(URI.create("http://localhost:" + port + location)).header("Authorization", authorization()).GET().build(),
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

    private UUID enqueue() {
        var payment = service.submit("local-demo", UUID.randomUUID().toString(),
                PaymentCommand.from(SOURCE, DESTINATION, "10.00", "BRL"));
        return jdbc.queryForObject("select event_id from payment_outbox where payment_id = ?",
                UUID.class, payment.getId());
    }

    private boolean isPublished(UUID eventId) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "select published_at is not null from payment_outbox where event_id = ?",
                Boolean.class, eventId));
    }

    private List<ConsumerRecord<String, String>> recordsFor(UUID eventId, int expected) {
        var records = new ArrayList<ConsumerRecord<String, String>>();
        try (var consumer = new KafkaConsumer<String, String>(Map.of(
                ConsumerConfig.BOOTSTRAP_SERVERS_CONFIG, kafka.getBootstrapServers(),
                ConsumerConfig.GROUP_ID_CONFIG, "relay-test-" + UUID.randomUUID(),
                ConsumerConfig.KEY_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class,
                ConsumerConfig.VALUE_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class,
                ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, false))) {
            consumer.assign(IntStream.range(0, 3)
                    .mapToObj(partition -> new TopicPartition(REQUEST_TOPIC, partition)).toList());
            consumer.seekToBeginning(consumer.assignment());
            Instant deadline = Instant.now().plusSeconds(15);
            while (records.size() < expected && Instant.now().isBefore(deadline)) {
                consumer.poll(Duration.ofMillis(300)).forEach(record -> {
                    if (record.value().contains(eventId.toString())) {
                        records.add(record);
                    }
                });
            }
        }
        return records;
    }

    @Test
    void publishesStoredEventWithSourceAccountKeyAndMarksItOnlyAfterAck() {
        UUID eventId = enqueue();
        assertThat(isPublished(eventId)).isFalse();

        assertThat(relay.relayNext()).isEqualTo(OutboxRelayWorker.Result.PUBLISHED);
        assertThat(isPublished(eventId)).isTrue();
        assertThat(relay.relayNext()).isEqualTo(OutboxRelayWorker.Result.EMPTY);

        var records = recordsFor(eventId, 1);
        assertThat(records).hasSize(1);
        assertThat(records.getFirst().key()).isEqualTo(SOURCE.toString());
        assertThat(records.getFirst().value()).isEqualTo(jdbc.queryForObject(
                "select payload::text from payment_outbox where event_id = ?", String.class, eventId));
    }

    @Test
    void unconfirmedPublicationIsDeferredAndCanBeRetried() {
        UUID eventId = enqueue();
        var failingWorker = new OutboxRelayWorker(relayRepository, event -> {
            throw new OutboxPublishException(new IllegalStateException("simulated missing acknowledgement"));
        });
        var tx = new TransactionTemplate(transactionManager);

        OutboxRelayWorker.Result result = tx.execute(status -> failingWorker.relayNext());
        assertThat(result).isEqualTo(OutboxRelayWorker.Result.DEFERRED);
        assertThat(isPublished(eventId)).isFalse();
        assertThat(jdbc.queryForObject("select failure_count from payment_outbox where event_id = ?",
                Long.class, eventId)).isEqualTo(1L);
        assertThat(jdbc.queryForObject(
                "select next_attempt_at > now() from payment_outbox where event_id = ?",
                Boolean.class, eventId)).isTrue();

        jdbc.update("update payment_outbox set next_attempt_at = now() - interval '1 second' where event_id = ?",
                eventId);
        assertThat(relay.relayNext()).isEqualTo(OutboxRelayWorker.Result.PUBLISHED);
        assertThat(isPublished(eventId)).isTrue();
        assertThat(recordsFor(eventId, 1)).hasSize(1);
    }

    @Test
    void rollbackAfterBrokerAckRedeliversTheSameEventIdentity() {
        UUID eventId = enqueue();
        // Construct a worker directly so the test owns its transaction.
        var worker = new OutboxRelayWorker(relayRepository, publisher);
        var tx = new TransactionTemplate(transactionManager);

        tx.executeWithoutResult(status -> {
            assertThat(worker.relayNext()).isEqualTo(OutboxRelayWorker.Result.PUBLISHED);
            assertThat(isPublished(eventId)).isTrue();
            status.setRollbackOnly();
        });

        assertThat(isPublished(eventId)).isFalse();
        assertThat(relay.relayNext()).isEqualTo(OutboxRelayWorker.Result.PUBLISHED);
        assertThat(isPublished(eventId)).isTrue();
        var records = recordsFor(eventId, 2);
        assertThat(records).hasSize(2);
        assertThat(records.get(0).value()).isEqualTo(records.get(1).value());
        assertThat(records.get(0).key()).isEqualTo(records.get(1).key());
    }

    @Test
    void concurrentWorkersSkipLockedRowsInsteadOfPublishingTheSameRow() throws Exception {
        UUID first = enqueue();
        UUID second = enqueue();
        var locked = new CountDownLatch(1);
        var release = new CountDownLatch(1);

        var holdingWorker = new OutboxRelayWorker(relayRepository, event -> {
            locked.countDown();
            try {
                if (!release.await(15, TimeUnit.SECONDS)) {
                    throw new IllegalStateException("Timed out waiting for competing worker");
                }
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException(ex);
            }
            publisher.publish(event);
        });

        var executor = Executors.newSingleThreadExecutor();
        try {
            var held = executor.submit(() -> new TransactionTemplate(transactionManager)
                    .execute(status -> holdingWorker.relayNext()));
            assertThat(locked.await(10, TimeUnit.SECONDS)).isTrue();
            assertThat(relay.relayNext()).isEqualTo(OutboxRelayWorker.Result.PUBLISHED);
            release.countDown();
            assertThat(held.get(20, TimeUnit.SECONDS)).isEqualTo(OutboxRelayWorker.Result.PUBLISHED);
        } finally {
            release.countDown();
            executor.shutdownNow();
        }

        assertThat(isPublished(first)).isTrue();
        assertThat(isPublished(second)).isTrue();
        assertThat(relay.relayNext()).isEqualTo(OutboxRelayWorker.Result.EMPTY);
        assertThat(recordsFor(first, 1)).hasSize(1);
        assertThat(recordsFor(second, 1)).hasSize(1);
    }

    @Autowired
    private PaymentOperationsService operations;

    @Test
    void reportsStalePaymentsAndDeferredOutboxWithoutChangingStatus() {
        assertThat(operations.inspect().oldestPendingAgeSeconds()).isZero();
        UUID eventId = enqueue();
        jdbc.update("""
                UPDATE payment_outbox SET failure_count = 1, next_attempt_at = now() + interval '5 seconds'
                WHERE event_id = ?
                """, eventId);
        jdbc.update("""
                UPDATE payments SET created_at = now() - interval '90 seconds'
                WHERE id = (SELECT payment_id FROM payment_outbox WHERE event_id = ?)
                """, eventId);

        var summary = operations.inspect();
        assertThat(summary.pendingPayments()).isEqualTo(1);
        assertThat(summary.stalePendingPayments()).isEqualTo(1);
        assertThat(summary.unpublishedEvents()).isEqualTo(1);
        assertThat(summary.deferredEvents()).isEqualTo(1);
        assertThat(summary.oldestPendingAgeSeconds()).isGreaterThanOrEqualTo(90);
        assertThat(summary.rejectedPayments()).isZero();
        assertThat(isPublished(eventId)).isFalse();
    }

    @Test
    void listsScopedPaymentsWithStablePaginationAndFilters() {
        var command = PaymentCommand.from(SOURCE, DESTINATION, "10.00", "BRL");
        var older = service.submit("local-demo", "history-1", command);
        var newer = service.submit("local-demo", "history-2", command);
        service.submit("other-scope", "history-1", command);
        jdbc.update("UPDATE payments SET created_at = now() - interval '2 days' WHERE id = ?", older.getId());
        jdbc.update("UPDATE payments SET created_at = now() - interval '1 day' WHERE id = ?", newer.getId());

        var first = service.list("local-demo", 0, 1, null, SOURCE, null, null);
        assertThat(first.getTotalElements()).isEqualTo(2);
        assertThat(first.getContent()).extracting(io.paymentengine.payment.domain.Payment::getId)
                .containsExactly(newer.getId());
        assertThat(service.list("local-demo", 1, 1, null, DESTINATION, null, null).getContent())
                .extracting(io.paymentengine.payment.domain.Payment::getId).containsExactly(older.getId());
        assertThat(service.list("local-demo", 0, 20,
                io.paymentengine.payment.domain.PaymentStatus.COMPLETED, null, null, null).getTotalElements()).isZero();
        assertThat(service.list("local-demo", 0, 20, null, null,
                Instant.now().minusSeconds(129600), null).getContent())
                .extracting(io.paymentengine.payment.domain.Payment::getId).containsExactly(newer.getId());
        assertThatThrownBy(() -> service.list("local-demo", 0, 101, null, null, null, null))
                .isInstanceOf(io.paymentengine.payment.domain.PaymentException.class);
    }

    @Autowired
    private io.paymentengine.payment.operations.OutboxQueryService outboxQuery;

    @Test
    void listsScopedOutboxMetadataAndPublicationStates() {
        var command = PaymentCommand.from(SOURCE, DESTINATION, "10.00", "BRL");
        var first = service.submit("local-demo", "event-first", command);
        var second = service.submit("local-demo", "event-second", command);
        var third = service.submit("local-demo", "event-third", command);
        var hidden = service.submit("other-scope", "event-hidden", command);
        jdbc.update("UPDATE payment_outbox SET failure_count = 2 WHERE payment_id = ?", second.getId());
        jdbc.update("UPDATE payment_outbox SET published_at = now(), failure_count = 1 WHERE payment_id = ?", third.getId());
        var pending = io.paymentengine.payment.operations.OutboxEventSnapshot.PublicationState.PENDING;
        var retry = io.paymentengine.payment.operations.OutboxEventSnapshot.PublicationState.RETRY_PENDING;
        var published = io.paymentengine.payment.operations.OutboxEventSnapshot.PublicationState.PUBLISHED;

        var page = outboxQuery.list("local-demo", null, null, null, null, 0, 2);
        assertThat(page.items()).hasSize(2);
        assertThat(page.hasNext()).isTrue();
        assertThat(outboxQuery.list("local-demo", null, null, null, null, 1, 2).items()).hasSize(1);
        assertThat(outboxQuery.list("local-demo", null, pending, null, null, 0, 20).items())
                .extracting(io.paymentengine.payment.operations.OutboxEventSnapshot::paymentId)
                .containsExactly(first.getId());
        var deferred = outboxQuery.list("local-demo", second.getId(), retry, null, null, 0, 20).items().getFirst();
        assertThat(deferred.failureCount()).isEqualTo(2);
        assertThat(deferred.nextAttemptAt()).isNotNull();
        assertThat(deferred.publishedAt()).isNull();
        assertThat(outboxQuery.find("local-demo", deferred.eventId())).isEqualTo(deferred);
        var sent = outboxQuery.list("local-demo", third.getId(), published, null, null, 0, 20).items().getFirst();
        assertThat(sent.nextAttemptAt()).isNull();
        assertThat(sent.failureCount()).isEqualTo(1);
        UUID hiddenId = jdbc.queryForObject("SELECT event_id FROM payment_outbox WHERE payment_id = ?", UUID.class, hidden.getId());
        assertThatThrownBy(() -> outboxQuery.find("local-demo", hiddenId))
                .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
        assertThatThrownBy(() -> outboxQuery.list("local-demo", null, null, null, null, 0, 101))
                .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
    }

    @Autowired
    private org.springframework.security.oauth2.jwt.JwtEncoder jwtEncoder;

    private String signedTestToken(String issuer, String audience, Instant expiration) {
        var claims = org.springframework.security.oauth2.jwt.JwtClaimsSet.builder()
                .issuer(issuer).subject("local-demo").audience(List.of(audience))
                .issuedAt(Instant.now().minusSeconds(300)).expiresAt(expiration)
                .claim("scope", "payments operations").build();
        return jwtEncoder.encode(org.springframework.security.oauth2.jwt.JwtEncoderParameters.from(
                org.springframework.security.oauth2.jwt.JwsHeader.with(
                        org.springframework.security.oauth2.jose.jws.SignatureAlgorithm.RS256).build(),
                claims)).getTokenValue();
    }

    @Test
    void rejectsExpiredWrongIssuerWrongAudienceAndTamperedTokens() throws Exception {
        var valid = signedTestToken("payment-engine", "payment-engine-api", Instant.now().plusSeconds(600));
        var parts = valid.split("\\.");
        String tampered = parts[0] + "." + parts[1] + "."
                + (parts[2].startsWith("A") ? "B" : "A") + parts[2].substring(1);
        var invalid = List.of(
                signedTestToken("payment-engine", "payment-engine-api", Instant.now().minusSeconds(180)),
                signedTestToken("other-issuer", "payment-engine-api", Instant.now().plusSeconds(600)),
                signedTestToken("payment-engine", "other-audience", Instant.now().plusSeconds(600)),
                tampered);
        try (var client = HttpClient.newHttpClient()) {
            for (String token : invalid) {
                var request = HttpRequest.newBuilder()
                        .uri(URI.create("http://localhost:" + port + "/api/v1/payments"))
                        .header("Authorization", "Bearer " + token).GET().build();
                assertThat(client.send(request, HttpResponse.BodyHandlers.discarding()).statusCode())
                        .isEqualTo(401);
            }
            var request = HttpRequest.newBuilder()
                    .uri(URI.create("http://localhost:" + port + "/api/v1/payments"))
                    .header("Authorization", "Bearer " + valid).GET().build();
            assertThat(client.send(request, HttpResponse.BodyHandlers.discarding()).statusCode()).isEqualTo(200);
        }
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
