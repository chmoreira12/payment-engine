package io.paymentengine.processor.application;

import io.paymentengine.processor.domain.ConflictingPaymentException;
import io.paymentengine.processor.domain.PaymentInstruction;
import io.paymentengine.processor.domain.ProcessingResult;
import io.paymentengine.processor.ledger.Account;
import io.paymentengine.processor.ledger.LedgerRepository;
import io.paymentengine.processor.outbox.OutcomeOutboxRepository;
import io.paymentengine.processor.persistence.ProcessedPaymentRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

import static io.paymentengine.processor.domain.ProcessingResult.Reason.*;

@Service
public class TransactionProcessingService {

    private final ProcessedPaymentRepository processed;
    private final LedgerRepository ledger;
    private final OutcomeOutboxRepository outbox;

    public TransactionProcessingService(ProcessedPaymentRepository processed,
                                        LedgerRepository ledger, OutcomeOutboxRepository outbox) {
        this.processed = processed;
        this.ledger = ledger;
        this.outbox = outbox;
    }

    @Transactional(isolation = Isolation.READ_COMMITTED, timeout = 30)
    public ProcessingResult process(PaymentInstruction instruction) {
        if (!processed.claim(instruction)) {
            var stored = processed.find(instruction.paymentId());
            if (!stored.instruction().equals(instruction)) {
                throw new ConflictingPaymentException();
            }
            return stored.result();
        }

        // Every worker locks account rows in the same order, regardless of transfer direction.
        UUID sourceId = instruction.sourceAccountId();
        UUID destinationId = instruction.destinationAccountId();
        boolean sourceFirst = sourceId.compareTo(destinationId) < 0;
        var first = ledger.lockAccount(sourceFirst ? sourceId : destinationId);
        var second = ledger.lockAccount(sourceFirst ? destinationId : sourceId);
        var source = sourceFirst ? first : second;
        var destination = sourceFirst ? second : first;

        ProcessingResult result;
        if (source.isEmpty() || destination.isEmpty()) {
            result = ProcessingResult.rejected(instruction.paymentId(), ACCOUNT_NOT_FOUND);
        } else {
            result = settle(instruction, source.get(), destination.get());
        }
        processed.complete(result);
        outbox.append(result);
        return result;
    }

    private ProcessingResult settle(PaymentInstruction instruction, Account source, Account destination) {
        UUID paymentId = instruction.paymentId();
        if (!source.active() || !destination.active()) {
            return ProcessingResult.rejected(paymentId, ACCOUNT_INACTIVE);
        }
        if (source.kind() != Account.Kind.CUSTOMER || destination.kind() != Account.Kind.CUSTOMER) {
            return ProcessingResult.rejected(paymentId, ACCOUNT_NOT_ELIGIBLE);
        }
        if (!instruction.currency().equals(source.currency())
                || !instruction.currency().equals(destination.currency())) {
            return ProcessingResult.rejected(paymentId, CURRENCY_MISMATCH);
        }
        if (source.balance().compareTo(instruction.amount()) < 0) {
            return ProcessingResult.rejected(paymentId, INSUFFICIENT_FUNDS);
        }
        if (destination.balance().add(instruction.amount()).compareTo(PaymentInstruction.MAX_AMOUNT) > 0) {
            return ProcessingResult.rejected(paymentId, BALANCE_LIMIT_EXCEEDED);
        }
        UUID journalId = ledger.postPayment(paymentId, source, destination, instruction.amount());
        return ProcessingResult.completed(paymentId, journalId);
    }
}
