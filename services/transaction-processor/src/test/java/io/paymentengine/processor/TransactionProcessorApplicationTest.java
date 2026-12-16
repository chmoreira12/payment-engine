package io.paymentengine.processor;

import org.junit.jupiter.api.Test;
import io.paymentengine.processor.query.LedgerQueryService;
import io.paymentengine.processor.query.AccountSnapshot;
import io.paymentengine.processor.query.StatementEntry;
import io.paymentengine.processor.reconciliation.LedgerPaymentQueryService;
import io.paymentengine.processor.reconciliation.LedgerReconciliationService;
import io.paymentengine.processor.application.TransactionProcessingService;
import io.paymentengine.processor.domain.PaymentInstruction;
import io.paymentengine.processor.domain.ProcessingResult;
import io.paymentengine.processor.domain.ConflictingPaymentException;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.dao.DataAccessException;
import java.math.BigDecimal;
import java.util.UUID;
import java.util.List;
import java.util.ArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.function.IntFunction;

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
        properties = {"processor.messaging.enabled=false", "processor.outbox.scheduler.enabled=false"})
class TransactionProcessorApplicationTest {

    @Container
    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17.6")
            .withDatabaseName("ledger")
            .withUsername("ledger_app");

    @Container
    static final KafkaContainer kafka = new KafkaContainer("apache/kafka:4.0.0");

    private static final java.security.KeyPair JWT_KEYS = generateJwtKeys();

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
                .isEqualTo("ledger");
        try (var admin = Admin.create(Map.of(
                AdminClientConfig.BOOTSTRAP_SERVERS_CONFIG, kafka.getBootstrapServers(),
                AdminClientConfig.REQUEST_TIMEOUT_MS_CONFIG, 5000,
                AdminClientConfig.DEFAULT_API_TIMEOUT_MS_CONFIG, 10000))) {
            assertThat(admin.describeCluster().nodes().get(15, TimeUnit.SECONDS))
                    .isNotEmpty();
        }
    }

    @Autowired
    private TransactionProcessingService processor;

    @Autowired
    private PlatformTransactionManager transactionManager;

    private record TestAccounts(UUID source, UUID destination, UUID clearing) {}

    private TestAccounts seed(String initialBalance) {
        UUID source = UUID.randomUUID();
        UUID destination = UUID.randomUUID();
        UUID clearing = UUID.randomUUID();
        BigDecimal amount = new BigDecimal(initialBalance);
        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            jdbc.update("""
                    INSERT INTO accounts (id, name, kind, active, currency, balance)
                    VALUES (?, 'Test source', 'CUSTOMER', true, 'BRL', ?),
                           (?, 'Test destination', 'CUSTOMER', true, 'BRL', 0),
                           (?, 'Test clearing', 'CLEARING', true, 'BRL', ?)
                    """, source, amount, destination, clearing, amount.negate());
            jdbc.update("""
                    INSERT INTO ledger_journal
                        (id, kind, debit_account_id, credit_account_id, amount, currency, created_at)
                    VALUES (?, 'OPENING', ?, ?, ?, 'BRL', now())
                    """, UUID.randomUUID(), clearing, source, amount);
        });
        return new TestAccounts(source, destination, clearing);
    }

    private PaymentInstruction instruction(TestAccounts accounts, String amount) {
        return new PaymentInstruction(UUID.randomUUID(), accounts.source(), accounts.destination(),
                new BigDecimal(amount), "BRL");
    }

    private BigDecimal balance(UUID accountId) {
        return jdbc.queryForObject("SELECT balance FROM accounts WHERE id = ?", BigDecimal.class, accountId);
    }

    private long count(String sql, UUID id) {
        return jdbc.queryForObject(sql, Long.class, id);
    }

    private List<ProcessingResult> concurrent(int size, IntFunction<PaymentInstruction> requests) throws Exception {
        try (var executor = Executors.newFixedThreadPool(12)) {
            List<Future<ProcessingResult>> futures = new ArrayList<>();
            for (int i = 0; i < size; i++) {
                PaymentInstruction payment = requests.apply(i);
                futures.add(executor.submit(() -> processor.process(payment)));
            }
            List<ProcessingResult> results = new ArrayList<>();
            for (var future : futures) {
                results.add(future.get(40, TimeUnit.SECONDS));
            }
            return results;
        }
    }

    @Test
    void seededDemoOpeningBalancesAreBackedByBalancedJournal() {
        UUID source = UUID.fromString("44d56a27-c613-448d-8b31-95e4545d5dd9");
        UUID destination = UUID.fromString("ae6a2490-ef7f-4ec8-acaf-789322db9b6d");
        assertThat(balance(source)).isEqualByComparingTo("1000.00");
        assertThat(balance(destination)).isEqualByComparingTo("0.00");
        assertThat(jdbc.queryForObject("""
                SELECT sum(CASE WHEN direction = 'CREDIT' THEN amount ELSE -amount END)
                FROM ledger_entries WHERE journal_id = '00000000-0000-4000-8000-000000000002'
                """, BigDecimal.class)).isEqualByComparingTo("0.00");
    }

    @Test
    void postsBalancedJournalAndPersistsOutcomeAtomically() {
        var accounts = seed("1000.00");
        var payment = instruction(accounts, "500.00");
        var result = processor.process(payment);

        assertThat(result.status()).isEqualTo(ProcessingResult.Status.COMPLETED);
        assertThat(balance(accounts.source())).isEqualByComparingTo("500.00");
        assertThat(balance(accounts.destination())).isEqualByComparingTo("500.00");
        assertThat(count("SELECT count(*) FROM ledger_entries WHERE payment_id = ?", payment.paymentId())).isEqualTo(2);
        assertThat(jdbc.queryForObject("""
                SELECT sum(CASE WHEN direction = 'CREDIT' THEN amount ELSE -amount END)
                FROM ledger_entries WHERE payment_id = ?
                """, BigDecimal.class, payment.paymentId())).isEqualByComparingTo("0.00");
        var event = jdbc.queryForMap("""
                SELECT event_type, topic, event_key, payload->'payload'->>'journalId' AS journal_id,
                       payload->>'schemaVersion' AS version, published_at
                FROM outcome_outbox WHERE payment_id = ?
                """, payment.paymentId());
        assertThat(event).containsEntry("event_type", "PaymentCompleted")
                .containsEntry("topic", "payments.outcomes.v1")
                .containsEntry("event_key", payment.paymentId().toString())
                .containsEntry("journal_id", result.journalId().toString())
                .containsEntry("version", "1")
                .containsEntry("published_at", null);
        assertThatThrownBy(() -> jdbc.update("UPDATE ledger_journal SET amount = 1 WHERE id = ?", result.journalId()))
                .isInstanceOf(DataAccessException.class);
    }

    @Test
    void repeatedPaymentHasOneFinancialEffectAndConflictsAreRejected() throws Exception {
        var accounts = seed("1000.00");
        var payment = instruction(accounts, "100.00");
        var results = concurrent(12, i -> payment);
        assertThat(results).allMatch(result -> result.status() == ProcessingResult.Status.COMPLETED);
        assertThat(results.stream().map(ProcessingResult::journalId).distinct().toList()).hasSize(1);
        assertThat(balance(accounts.source())).isEqualByComparingTo("900.00");
        assertThat(balance(accounts.destination())).isEqualByComparingTo("100.00");
        assertThat(count("SELECT count(*) FROM ledger_journal WHERE payment_id = ?", payment.paymentId())).isEqualTo(1);
        assertThat(count("SELECT count(*) FROM outcome_outbox WHERE payment_id = ?", payment.paymentId())).isEqualTo(1);

        var conflict = new PaymentInstruction(payment.paymentId(), accounts.source(), accounts.destination(),
                new BigDecimal("101.00"), "BRL");
        assertThatThrownBy(() -> processor.process(conflict)).isInstanceOf(ConflictingPaymentException.class);
        assertThat(balance(accounts.source())).isEqualByComparingTo("900.00");
    }

    @Test
    void oneHundredConcurrentPaymentsCannotOverdrawAccount() throws Exception {
        var accounts = seed("1000.00");
        var results = concurrent(100, i -> instruction(accounts, "100.00"));
        assertThat(results.stream().filter(r -> r.status() == ProcessingResult.Status.COMPLETED).count()).isEqualTo(10);
        assertThat(results.stream().filter(r -> r.reason() == ProcessingResult.Reason.INSUFFICIENT_FUNDS).count()).isEqualTo(90);
        assertThat(balance(accounts.source())).isEqualByComparingTo("0.00");
        assertThat(balance(accounts.destination())).isEqualByComparingTo("1000.00");
        assertThat(count("SELECT count(*) FROM ledger_journal WHERE debit_account_id = ? AND kind = 'PAYMENT'", accounts.source())).isEqualTo(10);
        assertThat(count("""
                SELECT count(*) FROM outcome_outbox o JOIN processed_payments p USING (payment_id)
                WHERE p.source_account_id = ?
                """, accounts.source())).isEqualTo(100);
        assertThat(count("""
                SELECT count(*) FROM ledger_journal j JOIN processed_payments p USING (payment_id)
                WHERE p.source_account_id = ? AND p.status = 'REJECTED'
                """, accounts.source())).isZero();
    }

    @Test
    void oppositeDirectionPaymentsUseConsistentLockOrder() throws Exception {
        var accounts = seed("1000.00");
        processor.process(instruction(accounts, "500.00"));
        var results = concurrent(20, i -> i % 2 == 0
                ? instruction(accounts, "10.00")
                : new PaymentInstruction(UUID.randomUUID(), accounts.destination(), accounts.source(),
                        new BigDecimal("10.00"), "BRL"));
        assertThat(results).allMatch(r -> r.status() == ProcessingResult.Status.COMPLETED);
        assertThat(balance(accounts.source())).isEqualByComparingTo("500.00");
        assertThat(balance(accounts.destination())).isEqualByComparingTo("500.00");
    }

    @Test
    void rejectedPaymentIsDurableAndDoesNotCreateJournal() {
        var accounts = seed("1000.00");
        var payment = instruction(accounts, "1001.00");
        var result = processor.process(payment);
        assertThat(result.reason()).isEqualTo(ProcessingResult.Reason.INSUFFICIENT_FUNDS);
        assertThat(processor.process(payment)).isEqualTo(result);
        assertThat(balance(accounts.source())).isEqualByComparingTo("1000.00");
        assertThat(count("SELECT count(*) FROM ledger_journal WHERE payment_id = ?", payment.paymentId())).isZero();
        assertThat(count("SELECT count(*) FROM outcome_outbox WHERE payment_id = ?", payment.paymentId())).isEqualTo(1);
        assertThat(jdbc.queryForObject("""
                SELECT payload->'payload'->>'reasonCode' FROM outcome_outbox WHERE payment_id = ?
                """, String.class, payment.paymentId())).isEqualTo("INSUFFICIENT_FUNDS");
    }

    @Test
    void missingInactiveAndClearingAccountsAreRejected() {
        var accounts = seed("1000.00");
        var missing = new PaymentInstruction(UUID.randomUUID(), accounts.source(), UUID.randomUUID(),
                BigDecimal.ONE, "BRL");
        assertThat(processor.process(missing).reason()).isEqualTo(ProcessingResult.Reason.ACCOUNT_NOT_FOUND);
        var clearing = new PaymentInstruction(UUID.randomUUID(), accounts.source(), accounts.clearing(),
                BigDecimal.ONE, "BRL");
        assertThat(processor.process(clearing).reason()).isEqualTo(ProcessingResult.Reason.ACCOUNT_NOT_ELIGIBLE);
        jdbc.update("UPDATE accounts SET active = false WHERE id = ?", accounts.destination());
        assertThat(processor.process(instruction(accounts, "1.00")).reason())
                .isEqualTo(ProcessingResult.Reason.ACCOUNT_INACTIVE);
        assertThat(balance(accounts.source())).isEqualByComparingTo("1000.00");
    }

    @Test
    void rollbackRemovesFinancialEffectIdentityAndOutcomeAndAllowsRetry() {
        var accounts = seed("1000.00");
        var payment = instruction(accounts, "100.00");
        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            assertThat(processor.process(payment).status()).isEqualTo(ProcessingResult.Status.COMPLETED);
            assertThat(balance(accounts.source())).isEqualByComparingTo("900.00");
            status.setRollbackOnly();
        });
        assertThat(balance(accounts.source())).isEqualByComparingTo("1000.00");
        assertThat(balance(accounts.destination())).isEqualByComparingTo("0.00");
        assertThat(count("SELECT count(*) FROM processed_payments WHERE payment_id = ?", payment.paymentId())).isZero();
        assertThat(count("SELECT count(*) FROM ledger_journal WHERE payment_id = ?", payment.paymentId())).isZero();
        assertThat(count("SELECT count(*) FROM outcome_outbox WHERE payment_id = ?", payment.paymentId())).isZero();
        assertThat(processor.process(payment).status()).isEqualTo(ProcessingResult.Status.COMPLETED);
        assertThat(balance(accounts.source())).isEqualByComparingTo("900.00");
    }

    @Autowired
    private LedgerReconciliationService reconciliation;

    @Test
    void reconcilesLedgerAndDetectsBalanceDriftWithoutRepairingIt() {
        var accounts = seed("1000.00");
        processor.process(instruction(accounts, "50.00"));
        var healthy = reconciliation.inspect();
        assertThat(healthy.consistent()).isTrue();
        assertThat(healthy.balanceMismatchCount()).isZero();
        assertThat(healthy.inconsistentPaymentCount()).isZero();

        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            jdbc.update("UPDATE accounts SET balance = balance + 1 WHERE id = ?", accounts.source());
            var drift = reconciliation.inspect();
            assertThat(drift.consistent()).isFalse();
            assertThat(drift.balanceMismatchCount()).isEqualTo(1);
            assertThat(balance(accounts.source())).isEqualByComparingTo("951.00");
            status.setRollbackOnly();
        });
        assertThat(reconciliation.inspect().consistent()).isTrue();
    }

    @Test
    void reconciliationDetectsMissingOutcomeWithoutChangingFinancialState() {
        var accounts = seed("1000.00");
        var payment = instruction(accounts, "10.00");
        processor.process(payment);
        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            jdbc.update("DELETE FROM outcome_outbox WHERE payment_id = ?", payment.paymentId());
            var result = reconciliation.inspect();
            assertThat(result.consistent()).isFalse();
            assertThat(result.inconsistentPaymentCount()).isEqualTo(1);
            assertThat(balance(accounts.source())).isEqualByComparingTo("990.00");
            status.setRollbackOnly();
        });
        assertThat(reconciliation.inspect().consistent()).isTrue();
    }

    @Autowired
    private LedgerPaymentQueryService ledgerPaymentQuery;

    @Test
    void queriesAuthoritativeOutcomeAndPublicationStateWithoutChangingIt() {
        var accounts = seed("1000.00");
        var payment = instruction(accounts, "25.00");
        assertThat(ledgerPaymentQuery.find(payment.paymentId())).isEmpty();

        var result = processor.process(payment);
        var snapshot = ledgerPaymentQuery.find(payment.paymentId()).orElseThrow();
        assertThat(snapshot.status()).isEqualTo("COMPLETED");
        assertThat(snapshot.amount()).isEqualTo("25.00");
        assertThat(snapshot.sourceAccountId()).isEqualTo(accounts.source());
        assertThat(snapshot.destinationAccountId()).isEqualTo(accounts.destination());
        assertThat(snapshot.journalId()).isEqualTo(result.journalId());
        assertThat(snapshot.outcomeEventId()).isNotNull();
        assertThat(snapshot.outcomePublishedAt()).isNull();
        assertThat(ledgerPaymentQuery.find(payment.paymentId())).contains(snapshot);

        var rejected = instruction(accounts, "1000.00");
        processor.process(rejected);
        var rejectedSnapshot = ledgerPaymentQuery.find(rejected.paymentId()).orElseThrow();
        assertThat(rejectedSnapshot.status()).isEqualTo("REJECTED");
        assertThat(rejectedSnapshot.reasonCode()).isEqualTo("INSUFFICIENT_FUNDS");
        assertThat(rejectedSnapshot.journalId()).isNull();
    }

    @Autowired
    private LedgerQueryService ledgerQuery;

    @Test
    void readsCustomerBalancesAndPaginatedStatementsFromJournal() {
        var accounts = seed("1000.00");
        var payment = instruction(accounts, "125.00");
        processor.process(payment);
        assertThat(ledgerQuery.account(accounts.source()).balance()).isEqualTo("875.00");
        assertThat(ledgerQuery.account(accounts.destination()).balance()).isEqualTo("125.00");
        assertThatThrownBy(() -> ledgerQuery.account(accounts.clearing()))
                .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);

        var page = ledgerQuery.statement(accounts.source(), 0, 1, null, null, null);
        assertThat(page.hasNext()).isTrue();
        assertThat(page.items()).extracting(StatementEntry::paymentId).containsExactly(payment.paymentId());
        assertThat(page.items()).extracting(StatementEntry::direction).containsExactly("DEBIT");
        var opening = ledgerQuery.statement(accounts.source(), 1, 1, null, null, null);
        assertThat(opening.hasNext()).isFalse();
        assertThat(opening.items()).extracting(StatementEntry::kind).containsExactly("OPENING");
        assertThat(ledgerQuery.statement(accounts.destination(), 0, 20, null, null,
                LedgerQueryService.Direction.CREDIT).items())
                .extracting(StatementEntry::amount).containsExactly("125.00");
        assertThat(ledgerQuery.statement(accounts.destination(), 0, 20, null, null,
                LedgerQueryService.Direction.DEBIT).items()).isEmpty();
        assertThat(ledgerQuery.accounts(0, 100).items()).extracting(AccountSnapshot::id)
                .contains(accounts.source(), accounts.destination()).doesNotContain(accounts.clearing());
        assertThatThrownBy(() -> ledgerQuery.statement(accounts.source(), 0, 101, null, null, null))
                .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
    }

    @Autowired
    private io.paymentengine.processor.operations.OutboxQueryService outcomeQuery;

    @Test
    void queriesOutcomeMetadataAndFiltersWithoutChangingFinancialState() {
        var accounts = seed("1000.00");
        var completed = instruction(accounts, "25.00");
        var rejected = instruction(accounts, "1000.00");
        processor.process(completed);
        processor.process(rejected);

        var pending = io.paymentengine.processor.operations.OutboxEventSnapshot.PublicationState.PENDING;
        var retry = io.paymentengine.processor.operations.OutboxEventSnapshot.PublicationState.RETRY_PENDING;
        var published = io.paymentengine.processor.operations.OutboxEventSnapshot.PublicationState.PUBLISHED;
        var event = outcomeQuery.list(completed.paymentId(), pending, null, null, 0, 20).items().getFirst();
        assertThat(event.eventType()).isEqualTo("PaymentCompleted");
        assertThat(event.topic()).isEqualTo("payments.outcomes.v1");
        assertThat(event.eventKey()).isEqualTo(completed.paymentId().toString());
        assertThat(event.publishedAt()).isNull();
        assertThat(outcomeQuery.find(event.eventId())).isEqualTo(event);

        jdbc.update("UPDATE outcome_outbox SET failure_count = 2 WHERE payment_id = ?", rejected.paymentId());
        var deferred = outcomeQuery.list(rejected.paymentId(), retry, null, null, 0, 20).items().getFirst();
        assertThat(deferred.eventType()).isEqualTo("PaymentRejected");
        assertThat(deferred.failureCount()).isEqualTo(2);
        assertThat(deferred.nextAttemptAt()).isNotNull();
        jdbc.update("UPDATE outcome_outbox SET published_at = now() WHERE payment_id = ?", rejected.paymentId());
        var sent = outcomeQuery.list(rejected.paymentId(), published, null, null, 0, 20).items().getFirst();
        assertThat(sent.eventId()).isEqualTo(deferred.eventId());
        assertThat(sent.nextAttemptAt()).isNull();
        assertThat(sent.failureCount()).isEqualTo(2);
        assertThat(outcomeQuery.list(rejected.paymentId(), retry, null, null, 0, 20).items()).isEmpty();
        assertThat(outcomeQuery.list(null, null, null, null, 0, 1).hasNext()).isTrue();
        assertThatThrownBy(() -> outcomeQuery.find(UUID.randomUUID()))
                .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
        assertThat(balance(accounts.source())).isEqualByComparingTo("975.00");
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
