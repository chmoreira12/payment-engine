package io.paymentengine.processor.operations;

import java.util.List;

public record OutboxEventPage(List<OutboxEventSnapshot> items, int page, int size, boolean hasNext) {
    static OutboxEventPage from(List<OutboxEventSnapshot> rows, int page, int size) {
        return new OutboxEventPage(List.copyOf(rows.subList(0, Math.min(rows.size(), size))),
                page, size, rows.size() > size);
    }
}
