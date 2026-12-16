package io.paymentengine.processor.outbox;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "processor.outbox.scheduler.enabled", havingValue = "true", matchIfMissing = true)
public class OutboxRelayScheduler {

    private static final Logger log = LoggerFactory.getLogger(OutboxRelayScheduler.class);
    private static final int MAX_ATTEMPTS_PER_TICK = 10;
    private final OutboxRelayWorker worker;

    public OutboxRelayScheduler(OutboxRelayWorker worker) {
        this.worker = worker;
    }

    @Scheduled(fixedDelayString = "${processor.outbox.scheduler.delay-ms:1000}")
    public void poll() {
        try {
            for (int attempt = 0; attempt < MAX_ATTEMPTS_PER_TICK; attempt++) {
                if (worker.relayNext() == OutboxRelayWorker.Result.EMPTY) {
                    return;
                }
            }
        } catch (RuntimeException ex) {
            log.warn("Outbox relay poll failed; a later poll will retry", ex);
        }
    }
}
