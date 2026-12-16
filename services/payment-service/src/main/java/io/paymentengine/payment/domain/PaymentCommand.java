package io.paymentengine.payment.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.UUID;
import java.util.regex.Pattern;

import static io.paymentengine.payment.domain.PaymentException.Reason.INVALID_REQUEST;

public record PaymentCommand(UUID sourceAccountId, UUID destinationAccountId,
                             BigDecimal amount, String currency) {

    private static final Pattern DECIMAL = Pattern.compile("(?:0|[1-9][0-9]{0,16})(?:\\.[0-9]{1,2})?");

    public PaymentCommand {
        if (sourceAccountId == null || destinationAccountId == null
                || sourceAccountId.equals(destinationAccountId)) {
            throw new PaymentException(INVALID_REQUEST, "Two distinct account IDs are required");
        }
        if (amount == null || amount.signum() <= 0 || amount.scale() > 2
                || amount.compareTo(new BigDecimal("99999999999999999.99")) > 0) {
            throw new PaymentException(INVALID_REQUEST, "Amount must be positive and fit NUMERIC(19,2)");
        }
        if (!"BRL".equals(currency)) {
            throw new PaymentException(INVALID_REQUEST, "Only BRL is supported");
        }
        amount = amount.setScale(2, RoundingMode.UNNECESSARY);
    }

    public static PaymentCommand from(UUID source, UUID destination, Object amount, String currency) {
        if (!(amount instanceof String decimal) || !DECIMAL.matcher(decimal).matches()) {
            throw new PaymentException(INVALID_REQUEST, "Amount must be a decimal string with up to two fractional digits");
        }
        return new PaymentCommand(source, destination, new BigDecimal(decimal), currency);
    }

    public String fingerprint() {
        String canonical = sourceAccountId + "|" + destinationAccountId + "|"
                + amount.toPlainString() + "|" + currency;
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(canonical.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 is unavailable", ex);
        }
    }
}
