package io.paymentengine.payment.observability;

import io.opentelemetry.api.trace.SpanKind;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

@Component
public class PaymentTraceFilter extends OncePerRequestFilter {
    private final PaymentTracing tracing;

    public PaymentTraceFilter(PaymentTracing tracing) {
        this.tracing = tracing;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !tracing.enabled() || !"POST".equals(request.getMethod())
                || !"/api/v1/payments".equals(request.getRequestURI());
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        // Start a local root; do not trust external trace headers or baggage.
        try (var active = tracing.start("payment.submit", SpanKind.SERVER, null)) {
            response.setHeader("X-Trace-Id", active.span().getSpanContext().getTraceId());
            try {
                chain.doFilter(request, response);
                if (response.getStatus() >= 500) active.fail();
            } catch (ServletException | IOException | RuntimeException | Error ex) {
                active.fail();
                throw ex;
            }
        }
    }
}
