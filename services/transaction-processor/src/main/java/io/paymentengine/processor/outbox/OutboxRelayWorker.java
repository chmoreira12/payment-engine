package io.paymentengine.processor.outbox;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class OutboxRelayWorker {

    public enum Result { EMPTY, PUBLISHED, DEFERRED }

    private static final Logger log = LoggerFactory.getLogger(OutboxRelayWorker.class);
    private final OutboxRelayRepository repository;
    private final OutboxPublisher publisher;

    public OutboxRelayWorker(OutboxRelayRepository repository, OutboxPublisher publisher) {
        this.repository = repository;
        this.publisher = publisher;
    }

    // One transaction and at most one locked row per publication attempt.
    @Transactional(propagation = Propagation.REQUIRES_NEW, timeout = 25)
    public Result relayNext() {
        var candidate = repository.lockNextDueEvent();
        if (candidate.isEmpty()) {
            return Result.EMPTY;
        }
        OutboxEvent event = candidate.get();
        try {
            publisher.publish(event);
        } catch (OutboxPublishException ex) {
            repository.defer(event.eventId());
            log.warn("Outbox event {} deferred after unconfirmed Kafka acknowledgement", event.eventId());
            return Result.DEFERRED;
        }

        // A crash after the Kafka ack but before database commit can cause redelivery.
        repository.markPublished(event.eventId());
        return Result.PUBLISHED;
    }
}
