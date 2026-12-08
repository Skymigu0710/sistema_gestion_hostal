package com.hostaldeluxe.api.web;

import com.hostaldeluxe.api.domain.AppUser;
import com.hostaldeluxe.api.domain.Role;
import com.hostaldeluxe.api.domain.ShiftSession;
import com.hostaldeluxe.api.repo.UserRepository;
import com.hostaldeluxe.api.service.ShiftService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Turnos abiertos de los trabajadores: el administrador puede abrir para cubrir, extender y cerrar. */
@RestController
@RequestMapping("/api/shift-sessions")
@PreAuthorize("hasAnyRole('ADMIN','VIEWER')")
public class ShiftSessionController {
    public record UntilReq(@NotNull Instant until) {}

    public record FromReq(@NotNull Instant from) {}

    /** scheduled = habilitado por el administrador para empezar más tarde (aún no ha iniciado). */
    public record SessionInfo(Long id, Instant openedAt, Instant expiresAt, int extendedHours, String openedBy, boolean scheduled) {}

    public record WorkerSession(Long userId, String name, String email, Long shiftId, String shift, boolean shiftActive,
                                String schedule, SessionInfo session) {}

    private final ShiftService shifts;
    private final UserRepository users;

    public ShiftSessionController(ShiftService shifts, UserRepository users) {
        this.shifts = shifts;
        this.users = users;
    }

    @GetMapping
    public List<WorkerSession> list() {
        List<AppUser> all = users.findAll();
        Map<Long, String> names = all.stream().collect(Collectors.toMap(AppUser::getId, AppUser::getName));
        Map<Long, ShiftSession> open = shifts.openSessions().stream()
                .collect(Collectors.toMap(ShiftSession::getUserId, Function.identity(), (a, b) -> a.getOpenedAt().isAfter(b.getOpenedAt()) ? a : b));
        return all.stream()
                .filter(u -> u.getRole() == Role.WORKER && u.isActive() && u.getDeletedAt() == null)
                .sorted(Comparator.comparing(AppUser::getName))
                .map(u -> {
                    ShiftSession s = open.get(u.getId());
                    SessionInfo info = s == null ? null : new SessionInfo(s.getId(), s.getOpenedAt(), s.getExpiresAt(), s.getExtendedHours(),
                            s.getOpenedBy() == null ? null : names.get(s.getOpenedBy()), s.isScheduled(Instant.now()));
                    String schedule = u.getShift() == null ? "" : u.getShift().getStartTime() + "–" + u.getShift().getEndTime();
                    return new WorkerSession(u.getId(), u.getName(), u.getEmail(), u.getShift() == null ? null : u.getShift().getId(),
                            u.getShift() == null ? "—" : u.getShift().getName(), u.getShift() != null && u.getShift().isActive(), schedule, info);
                })
                .toList();
    }

    /** Extender turno hasta una hora. */
    @PostMapping("/{id}/extend-until")
    public void extendUntil(@PathVariable Long id, @Valid @RequestBody UntilReq req) {
        shifts.extendSessionUntil(id, req.until());
    }

    /** Iniciar turno desde una hora (antes de su margen normal); dura hasta su fin normal + 1 h. */
    @PostMapping("/start-from/{userId}")
    public void startFrom(@PathVariable Long userId, @Valid @RequestBody FromReq req, @AuthenticationPrincipal AppUser admin) {
        AppUser worker = users.findById(userId).orElseThrow(() -> ApiException.notFound("Trabajador no encontrado"));
        shifts.startSessionFrom(worker, req.from(), admin);
    }

    @PostMapping("/{id}/close")
    public void close(@PathVariable Long id, @AuthenticationPrincipal AppUser admin) {
        shifts.closeSessionById(id, admin);
    }
}