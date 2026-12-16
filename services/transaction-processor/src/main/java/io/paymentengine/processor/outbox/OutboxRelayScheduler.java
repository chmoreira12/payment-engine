package io.paymentengine.processor.outbox;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.beans.factory.annotation.Value;

@Component
@ConditionalOnProperty(name = "processor.outbox.scheduler.enabled", havingValue = "true", matchIfMissing = true)
public class OutboxRelayScheduler {

    private static final Logger log = LoggerFactory.getLogger(OutboxRelayScheduler.class);
    private final int maxAttemptsPerTick;
    private final OutboxRelayWorker worker;

    public OutboxRelayScheduler(OutboxRelayWorker worker,
            @Value("${processor.outbox.scheduler.max-attempts:10}") int maxAttemptsPerTick) {
        if (maxAttemptsPerTick < 1 || maxAttemptsPerTick > 100) {
            throw new IllegalArgumentException("Outbox attempts per tick must be between 1 and 100");
        }
        this.worker = worker;
        this.maxAttemptsPerTick = maxAttemptsPerTick;
    }

    @Scheduled(fixedDelayString = "${processor.outbox.scheduler.delay-ms:1000}")
    public void poll() {
        try {
            for (int attempt = 0; attempt < maxAttemptsPerTick; attempt++) {
                if (worker.relayNext() == OutboxRelayWorker.Result.EMPTY) {
                    return;
                }
            }
        } catch (RuntimeException ex) {
            log.warn("Outbox relay poll failed; a later poll will retry", ex);
        }
    }
}
