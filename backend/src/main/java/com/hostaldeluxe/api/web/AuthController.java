package com.hostaldeluxe.api.web;

import com.google.api.client.googleapis.auth.oauth2.GoogleIdToken;
import com.google.api.client.googleapis.auth.oauth2.GoogleIdTokenVerifier;
import com.google.api.client.http.javanet.NetHttpTransport;
import com.google.api.client.json.gson.GsonFactory;
import com.hostaldeluxe.api.config.AppProperties;
import com.hostaldeluxe.api.config.JwtService;
import com.hostaldeluxe.api.domain.AppUser;
import com.hostaldeluxe.api.repo.UserRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
public class AuthController {
    public record GoogleLogin(@NotBlank String idToken) {}

    public record DevLogin(@NotBlank String email) {}

    public record LoginResponse(String token, AppUser user) {}

    /** token = acceso renovado hasta el vencimiento actual del turno (por si el administrador lo extendió). */
    public record SessionView(Long id, String shift, java.time.Instant openedAt, java.time.Instant expiresAt, String token) {}

    private final AppProperties props;
    private final UserRepository users;
    private final JwtService jwt;
    private final GoogleIdTokenVerifier verifier;
    private final com.hostaldeluxe.api.service.ShiftService shifts;

    public AuthController(AppProperties props, UserRepository users, JwtService jwt,
                          com.hostaldeluxe.api.service.ShiftService shifts) {
        this.shifts = shifts;
        this.props = props;
        this.users = users;
        this.jwt = jwt;
        this.verifier = new GoogleIdTokenVerifier.Builder(new NetHttpTransport(), GsonFactory.getDefaultInstance())
                .setAudience(List.of(props.google().clientId() == null ? "" : props.google().clientId()))
                .build();
    }

    /** Inicio de sesión con Google. Solo entran correos registrados y activos por el administrador. */
    @PostMapping("/api/auth/google")
    public LoginResponse google(@Valid @RequestBody GoogleLogin req) {
        if (props.google().clientId() == null || props.google().clientId().isBlank()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "Google no está configurado");
        }
        GoogleIdToken token;
        try {
            token = verifier.verify(req.idToken());
        } catch (Exception e) {
            token = null;
        }
        if (token == null || !Boolean.TRUE.equals(token.getPayload().getEmailVerified())) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Token de Google inválido");
        }
        return loginByEmail(token.getPayload().getEmail());
    }

    /** Solo para desarrollo local (DEV_LOGIN=true). Nunca activar en producción. */
    @PostMapping("/api/auth/dev")
    public LoginResponse dev(@Valid @RequestBody DevLogin req) {
        if (!props.devLogin()) {
            throw ApiException.notFound("No disponible");
        }
        return loginByEmail(req.email());
    }

    /** Turno abierto del trabajador (vacío para el administrador). */
    @GetMapping("/api/shift-sessions/current")
    public java.util.Optional<SessionView> currentSession(@AuthenticationPrincipal AppUser user) {
        return shifts.currentSession(user).map(s -> new SessionView(s.getId(), s.getShift().getName(), s.getOpenedAt(), s.getExpiresAt(),
                jwt.issueForShift(user, s.getId(), s.getExpiresAt())));
    }

    /** Cerrar turno: desde ahora el trabajador ya no ve esos registros y su sesión termina. */
    @org.springframework.web.bind.annotation.PostMapping("/api/shift-sessions/close")
    public void closeSession(@AuthenticationPrincipal AppUser user) {
        shifts.closeSession(user);
    }

    @GetMapping("/api/me")
    public AppUser me(@AuthenticationPrincipal AppUser user) {
        return user;
    }

    private LoginResponse loginByEmail(String email) {
        AppUser user = users.findByEmailIgnoreCase(email.trim())
                .filter(AppUser::isActive)
                .filter(u -> u.getDeletedAt() == null)
                .orElseThrow(() -> ApiException.forbidden("Tu correo no está autorizado. Contacta al administrador."));
        if (user.getRole() == com.hostaldeluxe.api.domain.Role.WORKER) {
            var session = shifts.openSession(user);
            return new LoginResponse(jwt.issueForShift(user, session.getId(), session.getExpiresAt()), user);
        }
        return new LoginResponse(jwt.issue(user), user);
    }
}
