package io.paymentengine.processor.query;

import java.util.List;

public record QueryPage<T>(List<T> items, int page, int size, boolean hasNext) {
    static <T> QueryPage<T> of(List<T> rows, int page, int size) {
        boolean hasNext = rows.size() > size;
        return new QueryPage<>(List.copyOf(rows.subList(0, Math.min(rows.size(), size))), page, size, hasNext);
    }
}
