package io.paymentengine.processor.persistence;

import io.paymentengine.processor.domain.PaymentInstruction;
import io.paymentengine.processor.domain.ProcessingResult;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.UUID;

@Repository
public class ProcessedPaymentRepository {

    private final JdbcTemplate jdbc;

    public ProcessedPaymentRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public boolean claim(PaymentInstruction payment) {
        return jdbc.update("""
                INSERT INTO processed_payments
                    (payment_id, source_account_id, destination_account_id, amount, currency, status)
                VALUES (?, ?, ?, ?, ?, 'PROCESSING')
                ON CONFLICT (payment_id) DO NOTHING
                """, payment.paymentId(), payment.sourceAccountId(),
                payment.destinationAccountId(), payment.amount(), payment.currency()) == 1;
    }

    public StoredPayment find(UUID paymentId) {
        return jdbc.queryForObject("""
                SELECT payment_id, source_account_id, destination_account_id, amount, currency,
                       status, journal_id, reason_code
                FROM processed_payments WHERE payment_id = ?
                """, (rs, row) -> {
            var instruction = new PaymentInstruction(rs.getObject("payment_id", UUID.class),
                    rs.getObject("source_account_id", UUID.class),
                    rs.getObject("destination_account_id", UUID.class),
                    rs.getBigDecimal("amount"), rs.getString("currency"));
            String reason = rs.getString("reason_code");
            var result = new ProcessingResult(paymentId,
                    ProcessingResult.Status.valueOf(rs.getString("status")),
                    rs.getObject("journal_id", UUID.class),
                    reason == null ? null : ProcessingResult.Reason.valueOf(reason));
            return new StoredPayment(instruction, result);
        }, paymentId);
    }

    public void complete(ProcessingResult result) {
        int updated = jdbc.update("""
                UPDATE processed_payments
                SET status = ?, journal_id = ?, reason_code = ?, processed_at = clock_timestamp()
                WHERE payment_id = ? AND status = 'PROCESSING'
                """, result.status().name(), result.journalId(),
                result.reason() == null ? null : result.reason().name(), result.paymentId());
        if (updated != 1) {
            throw new IllegalStateException("Expected one claimed payment");
        }
    }

    public record StoredPayment(PaymentInstruction instruction, ProcessingResult result) {}
}
