package io.paymentengine.payment.security;

import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.source.ImmutableJWKSet;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;

import java.security.KeyFactory;
import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.util.Base64;

@Configuration
public class TokenConfiguration {

    @Bean
    JwtEncoder jwtEncoder(RSAPublicKey publicKey, @Value("${JWT_PRIVATE_KEY}") String encoded) throws Exception {
        var privateKey = (RSAPrivateKey) KeyFactory.getInstance("RSA")
                .generatePrivate(new PKCS8EncodedKeySpec(Base64.getDecoder().decode(encoded)));
        if (!privateKey.getModulus().equals(publicKey.getModulus())) {
            throw new IllegalArgumentException("JWT key pair does not match");
        }
        var jwk = new RSAKey.Builder(publicKey).privateKey(privateKey).build();
        return new NimbusJwtEncoder(new ImmutableJWKSet<>(new JWKSet(jwk)));
    }

    @Bean
    AuthenticationManager authenticationManager(@Value("${DEMO_OPERATOR_PASSWORD}") String operator,
                                                @Value("${DEMO_PAYMENT_PASSWORD}") String payment) {
        validatePassword(operator);
        validatePassword(payment);
        if (operator.equals(payment)) {
            throw new IllegalArgumentException("Demo credentials must be distinct");
        }
        var encoder = new BCryptPasswordEncoder();
        var users = new InMemoryUserDetailsManager(
                User.withUsername("local-demo").password(encoder.encode(operator))
                        .authorities("payments", "operations").build(),
                User.withUsername("second-demo").password(encoder.encode(payment))
                        .authorities("payments").build());
        var provider = new DaoAuthenticationProvider(users);
        provider.setPasswordEncoder(encoder);
        return new ProviderManager(provider);
    }

    private static void validatePassword(String value) {
        int bytes = value.getBytes(java.nio.charset.StandardCharsets.UTF_8).length;
        if (bytes < 16 || bytes > 72 || value.isBlank()) {
            throw new IllegalArgumentException("Demo passwords must contain 16–72 UTF-8 bytes");
        }
    }
}
