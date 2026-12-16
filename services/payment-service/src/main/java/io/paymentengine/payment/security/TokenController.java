package io.paymentengine.payment.security;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/v1/auth")
public class TokenController {

    private static final long LIFETIME_SECONDS = 900;
    private final AuthenticationManager manager;
    private final JwtEncoder encoder;

    public TokenController(AuthenticationManager manager, JwtEncoder encoder) {
        this.manager = manager;
        this.encoder = encoder;
    }

    @PostMapping("/token")
    public ResponseEntity<TokenResponse> token(@RequestBody Credentials credentials) {
        if (credentials.username() == null || credentials.password() == null
                || credentials.username().length() > 100
                || credentials.password().getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid credentials");
        }
        final org.springframework.security.core.Authentication authentication;
        try {
            authentication = manager.authenticate(UsernamePasswordAuthenticationToken.unauthenticated(
                    credentials.username(), credentials.password()));
        } catch (AuthenticationException ex) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid credentials");
        }
        Instant now = Instant.now();
        String scope = authentication.getAuthorities().stream().map(GrantedAuthority::getAuthority)
                .sorted().collect(Collectors.joining(" "));
        var claims = JwtClaimsSet.builder().issuer("payment-engine").subject(authentication.getName())
                .audience(List.of("payment-engine-api")).issuedAt(now).notBefore(now)
                .expiresAt(now.plusSeconds(LIFETIME_SECONDS)).claim("scope", scope).build();
        var token = encoder.encode(JwtEncoderParameters.from(
                JwsHeader.with(SignatureAlgorithm.RS256).build(), claims));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new TokenResponse(token.getTokenValue(), "Bearer", LIFETIME_SECONDS));
    }

    public record Credentials(String username, String password) {}
    public record TokenResponse(String accessToken, String tokenType, long expiresIn) {}
}
