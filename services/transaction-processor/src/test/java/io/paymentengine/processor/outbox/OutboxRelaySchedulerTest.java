package io.paymentengine.processor.outbox;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;

class OutboxRelaySchedulerTest {
    @Test
    void boundsAttemptsPerTick() {
        var worker = mock(OutboxRelayWorker.class);
        when(worker.relayNext()).thenReturn(OutboxRelayWorker.Result.PUBLISHED);
        new OutboxRelayScheduler(worker, 25).poll();
        verify(worker, times(25)).relayNext();
    }

    @Test
    void stopsOnEmpty() {
        var worker = mock(OutboxRelayWorker.class);
        when(worker.relayNext()).thenReturn(OutboxRelayWorker.Result.PUBLISHED, OutboxRelayWorker.Result.EMPTY);
        new OutboxRelayScheduler(worker, 25).poll();
        verify(worker, times(2)).relayNext();
    }

    @Test
    void rejectsUnboundedConfiguration() {
        var worker = mock(OutboxRelayWorker.class);
        assertThrows(IllegalArgumentException.class, () -> new OutboxRelayScheduler(worker, 0));
        assertThrows(IllegalArgumentException.class, () -> new OutboxRelayScheduler(worker, 101));
    }

    @Test
    void stopsTickAfterUnexpectedFailure() {
        var worker = mock(OutboxRelayWorker.class);
        when(worker.relayNext()).thenThrow(new IllegalStateException("test"));
        new OutboxRelayScheduler(worker, 25).poll();
        verify(worker).relayNext();
    }
}
