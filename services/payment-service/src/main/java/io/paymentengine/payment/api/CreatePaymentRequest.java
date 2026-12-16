package io.paymentengine.payment.api;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

import java.util.UUID;

public record CreatePaymentRequest(
        @NotNull UUID sourceAccountId,
        @NotNull UUID destinationAccountId,
        @NotNull Object amount,
        @NotNull @Pattern(regexp = "BRL") String currency
) {}
