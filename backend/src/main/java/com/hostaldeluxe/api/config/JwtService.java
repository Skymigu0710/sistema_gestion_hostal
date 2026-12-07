package com.hostaldeluxe.api.config;

import com.hostaldeluxe.api.domain.AppUser;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import jakarta.annotation.PostConstruct;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.Optional;

@Service
public class JwtService {
    private final AppProperties props;
    private SecretKey key;

    public JwtService(AppProperties props) {
        this.props = props;
    }

    @PostConstruct
    void init() {
        String secret = props.jwt().secret();
        if (secret == null || secret.getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalStateException("JWT_SECRET debe tener al menos 32 caracteres");
        }
        key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
    }

    /** Datos del token: usuario y (para trabajadores) su turno abierto. */
    public record TokenInfo(Long userId, Long sessionId) {}

    public String issue(AppUser user) {
        return issue(user, null);
    }

    /** Tope de seguridad del acceso de un trabajador, aunque su turno dure más. */
    public static final Duration WORKER_MAX = Duration.ofHours(24);

    public String issue(AppUser user, Long sessionId) {
        return issue(user, sessionId, Instant.now().plus(Duration.ofHours(props.jwt().expirationHours())));
    }

    /** Acceso de un trabajador: vale hasta que vence su turno (con tope de 24 h). */
    public String issueForShift(AppUser user, Long sessionId, Instant shiftExpiresAt) {
        Instant cap = Instant.now().plus(WORKER_MAX);
        return issue(user, sessionId, shiftExpiresAt.isBefore(cap) ? shiftExpiresAt : cap);
    }

    private String issue(AppUser user, Long sessionId, Instant expiresAt) {
        Instant now = Instant.now();
        var b = Jwts.builder();
        if (sessionId != null) {
            b.claim("sid", sessionId);
        }
        return b
                .subject(String.valueOf(user.getId()))
                .claim("email", user.getEmail())
                .claim("role", user.getRole().name())
                .issuedAt(Date.from(now))
                .expiration(Date.from(expiresAt))
                .signWith(key)
                .compact();
    }

    /** Devuelve los datos del token si es válido. */
    public Optional<TokenInfo> parse(String token) {
        try {
            Claims claims = Jwts.parser().verifyWith(key).build().parseSignedClaims(token).getPayload();
            Number sid = claims.get("sid", Number.class);
            return Optional.of(new TokenInfo(Long.parseLong(claims.getSubject()), sid == null ? null : sid.longValue()));
        } catch (Exception e) {
            return Optional.empty();
        }
    }
}
