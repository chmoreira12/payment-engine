package io.paymentengine.payment.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.web.SecurityFilterChain;
import jakarta.servlet.DispatcherType;

import java.security.KeyFactory;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;
import java.util.List;

@Configuration
public class ApiSecurityConfiguration {

    @Bean
    RSAPublicKey verificationKey(@Value("${JWT_PUBLIC_KEY}") String encoded) throws Exception {
        var key = (RSAPublicKey) KeyFactory.getInstance("RSA")
                .generatePublic(new X509EncodedKeySpec(Base64.getDecoder().decode(encoded)));
        if (key.getModulus().bitLength() < 2048) {
            throw new IllegalArgumentException("RSA verification key must be at least 2048 bits");
        }
        return key;
    }

    @Bean
    JwtDecoder jwtDecoder(RSAPublicKey key) {
        var decoder = NimbusJwtDecoder.withPublicKey(key).build();
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                JwtValidators.createDefaultWithIssuer("payment-engine"),
                new JwtClaimValidator<List<String>>("aud", aud -> aud != null && aud.contains("payment-engine-api")),
                new JwtClaimValidator<java.time.Instant>("exp", exp -> exp != null),
                new JwtClaimValidator<String>("sub", sub -> "local-demo".equals(sub) || "second-demo".equals(sub))));
        return decoder;
    }

    @Bean
    @Order(2)
    SecurityFilterChain apiSecurity(HttpSecurity http) throws Exception {
        return http
                // Bearer tokens are sent explicitly in Authorization; no cookie or Basic auth.
                .csrf(AbstractHttpConfigurer::disable)
                .requestCache(AbstractHttpConfigurer::disable)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
                        .requestMatchers(HttpMethod.GET, "/actuator/health", "/actuator/health/liveness",
                                "/actuator/health/readiness").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/auth/token").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/payments").hasAuthority("SCOPE_payments")
                        .requestMatchers(HttpMethod.GET, "/api/v1/payments", "/api/v1/payments/*").hasAuthority("SCOPE_payments")
                        .requestMatchers(HttpMethod.GET, "/api/v1/operations/**").hasAuthority("SCOPE_operations")
                        .anyRequest().denyAll())
                .oauth2ResourceServer(resource -> resource.jwt(jwt -> {}))
                .build();
    }
}
