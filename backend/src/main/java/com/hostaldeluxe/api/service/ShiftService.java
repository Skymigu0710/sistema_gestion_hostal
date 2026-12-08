package com.hostaldeluxe.api.service;

import com.hostaldeluxe.api.config.AppProperties;
import com.hostaldeluxe.api.domain.AppUser;
import com.hostaldeluxe.api.domain.Role;
import com.hostaldeluxe.api.domain.Shift;
import com.hostaldeluxe.api.repo.ShiftRepository;
import com.hostaldeluxe.api.web.ApiException;
import org.springframework.stereotype.Service;

import com.hostaldeluxe.api.domain.ShiftSession;
import com.hostaldeluxe.api.repo.ShiftSessionRepository;

import java.time.*;
import java.util.List;
import java.util.Optional;

@Service
public class ShiftService {
    /** Intervalo [start, end) en el que un trabajador puede ver y editar registros. */
    public record Window(Instant start, Instant end) {
        public boolean contains(Instant t) {
            return t != null && !t.isBefore(start) && t.isBefore(end);
        }
    }

    /** Se puede abrir el turno hasta 1 h antes del inicio del horario. */
    public static final Duration EARLY = Duration.ofHours(1);

    /** Si no se cierra, el turno vence 1 h después del fin del horario. Para más tiempo, lo extiende el administrador. */
    public static final Duration LATE = Duration.ofHours(1);

    /** Margen máximo usado para atribuir movimientos a un turno (incluye extensiones del administrador). */
    public static final Duration EXPAND = Duration.ofHours(12);

    private final ShiftRepository shifts;
    private final ShiftSessionRepository sessions;
    private final com.hostaldeluxe.api.repo.WorkerScheduleRepository schedule;
    private final ZoneId zone;

    public ShiftService(ShiftRepository shifts, ShiftSessionRepository sessions,
                        com.hostaldeluxe.api.repo.WorkerScheduleRepository schedule, AppProperties props) {
        this.shifts = shifts;
        this.sessions = sessions;
        this.schedule = schedule;
        this.zone = ZoneId.of(props.timezone());
    }

    public ZoneId zone() {
        return zone;
    }

    /** Null para el administrador (sin restricción). Para el trabajador, desde que abrió su turno hasta que vence. */
    public Window scope(AppUser user) {
        if (user.getRole() == Role.ADMIN || user.getRole() == Role.VIEWER) {
            return null;
        }
        ShiftSession s = currentSession(user)
                .orElseThrow(() -> ApiException.forbidden("Tu turno está cerrado. Vuelve a iniciar sesión para abrir uno nuevo."));
        return new Window(s.getOpenedAt(), s.getExpiresAt());
    }

    /** Turno abierto y vigente. Si el turno asignado está desactivado, no hay turno válido. */
    public Optional<ShiftSession> currentSession(AppUser user) {
        Instant now = Instant.now();
        return sessions.findFirstByUserIdAndClosedAtIsNullAndExpiresAtAfterOrderByOpenedAtDesc(user.getId(), now)
                .filter(s -> s.isOpen(now) && s.getShift().isActive());
    }

    /** Turno habilitado o abierto (no cerrado ni vencido), haya empezado o no. */
    private Optional<ShiftSession> pendingOrOpen(AppUser user) {
        return sessions.findFirstByUserIdAndClosedAtIsNullAndExpiresAtAfterOrderByOpenedAtDesc(user.getId(), Instant.now());
    }

    public static boolean hasActiveShift(AppUser user) {
        return user.getShift() != null && user.getShift().isActive();
    }

    private static void requireActiveShift(AppUser user, String who) {
        if (user.getShift() == null) {
            throw ApiException.forbidden(who + " no tiene un turno asignado. Contacta al administrador.");
        }
        if (!user.getShift().isActive()) {
            throw ApiException.forbidden("El turno " + user.getShift().getName() + " está desactivado. " + who + " no puede ingresar.");
        }
    }

    /**
     * Abre (o reutiliza) el turno del trabajador. Se puede abrir desde 1 h antes del inicio de su horario
     * hasta 1 h después del fin; vence 1 h después del fin si no se cierra.
     */
    public ShiftSession openSession(AppUser user) {
        Instant now = Instant.now();
        Optional<ShiftSession> existing = pendingOrOpen(user);
        if (existing.isPresent()) {
            ShiftSession s = existing.get();
            if (s.isOpen(now) && s.getShift().isActive()) {
                return s;
            }
            // Habilitado por el administrador para más tarde: si ya está en su margen normal, empieza ahora.
            if (s.getShift().isActive() && occurrenceFor(s.getShift(), now).isPresent()) {
                s.setOpenedAt(now);
                return sessions.save(s);
            }
            throw ApiException.forbidden("Tu turno fue habilitado desde las "
                    + s.getOpenedAt().atZone(zone).toLocalTime().withSecond(0).withNano(0) + ". Ingresa a partir de esa hora.");
        }
        Plan plan = planFor(user, now);
        ShiftSession s = new ShiftSession();
        s.setUserId(user.getId());
        s.setShift(plan.shift());
        s.setOpenedAt(now);
        s.setExpiresAt(plan.window().end().plus(LATE));
        return sessions.save(s);
    }

    /** Turno que corresponde trabajar ahora: una cobertura del calendario o su turno fijo (si no es su día de descanso). */
    private record Plan(Shift shift, Window window) {}

    private static final java.time.format.DateTimeFormatter DAY = java.time.format.DateTimeFormatter.ofPattern("dd/MM");

    private Plan planFor(AppUser user, Instant now) {
        LocalDate today = now.atZone(zone).toLocalDate();
        List<com.hostaldeluxe.api.domain.WorkerSchedule> entries =
                schedule.findByUserIdAndDateBetween(user.getId(), today.minusDays(1), today.plusDays(1));
        // 1. Cobertura asignada en el calendario (descansero o cambio de turno)
        for (var e : entries) {
            if (e.getType() != com.hostaldeluxe.api.domain.WorkerSchedule.Type.COVER || e.getShift() == null || !e.getShift().isActive()) continue;
            Window w = windowOn(e.getShift(), e.getDate());
            Instant from = e.getFromTime() != null ? e.getDate().atTime(e.getFromTime()).atZone(zone).toInstant() : w.start().minus(EARLY);
            if (!now.isBefore(from) && now.isBefore(w.end().plus(LATE))) {
                return new Plan(e.getShift(), w);
            }
        }
        // 2. Turno fijo
        Shift shift = user.getShift();
        if (shift == null) {
            String next = schedule.findByUserIdAndDateGreaterThanEqualOrderByDateAsc(user.getId(), today).stream()
                    .filter(e -> e.getType() == com.hostaldeluxe.api.domain.WorkerSchedule.Type.COVER && e.getShift() != null)
                    .findFirst()
                    .map(e -> " Tu próxima cobertura es el " + e.getDate().format(DAY) + " (" + e.getShift().getName() + ")"
                            + (e.getFromTime() != null ? " desde las " + e.getFromTime() : "") + ".")
                    .orElse("");
            throw ApiException.forbidden("No tienes un turno asignado para este momento." + next);
        }
        requireActiveShift(user, "Tu usuario");
        Window occ = occurrenceFor(shift, now)
                .orElseThrow(() -> ApiException.forbidden("Tu turno " + shift.getName() + " (" + shift.getStartTime() + "–"
                        + shift.getEndTime() + ") no está en horario. Puedes ingresar desde 1 hora antes y hasta 1 hora después de tu horario."));
        LocalDate occDate = occ.start().atZone(zone).toLocalDate();
        boolean rest = entries.stream().anyMatch(e -> e.getType() == com.hostaldeluxe.api.domain.WorkerSchedule.Type.REST
                && e.getDate().equals(occDate));
        if (rest) {
            throw ApiException.forbidden("El " + occDate.format(DAY) + " es tu día de descanso. No puedes ingresar.");
        }
        return new Plan(shift, occ);
    }
    public void closeSession(AppUser user) {
        ShiftSession s = currentSession(user).orElseThrow(() -> ApiException.conflict("No tienes un turno abierto"));
        s.setClosedAt(Instant.now());
        s.setClosedBy(user.getId());
        sessions.save(s);
    }

    // ---------- Acciones del administrador ----------

    public static final int MAX_EXTRA_HOURS = 12;

    public List<ShiftSession> openSessions() {
        return sessions.findByClosedAtIsNullAndExpiresAtAfter(Instant.now());
    }

    /** Extiende el turno abierto de un trabajador hasta una hora (p. ej. si el siguiente turno falta o se demora). */
    public ShiftSession extendSessionUntil(Long sessionId, Instant until) {
        Instant now = Instant.now();
        ShiftSession s = sessions.findById(sessionId).filter(x -> x.isOpen(now))
                .orElseThrow(() -> ApiException.conflict("Ese turno ya no está abierto"));
        if (!until.isAfter(s.getExpiresAt())) {
            throw ApiException.badRequest("La hora debe ser posterior a la hora en que vence hoy el turno");
        }
        if (until.isAfter(s.getExpiresAt().plus(Duration.ofHours(MAX_EXTRA_HOURS)))) {
            throw ApiException.badRequest("Solo se puede extender hasta " + MAX_EXTRA_HOURS + " horas más");
        }
        long added = Duration.between(s.getExpiresAt(), until).toHours();
        s.setExpiresAt(until);
        if (added > 0) s.setExtendedHours(s.getExtendedHours() + (int) added);
        return sessions.save(s);
    }

    /**
     * Habilita al trabajador para iniciar su turno desde una hora (antes de su margen normal). Es una sola sesión
     * que dura de corrido hasta el fin normal de su turno + 1 h. Si la hora ya pasó, empieza ahora.
     */
    public ShiftSession startSessionFrom(AppUser worker, Instant from, AppUser admin) {
        if (worker.getRole() != Role.WORKER || !worker.isActive() || worker.getDeletedAt() != null) {
            throw ApiException.badRequest("Solo se puede habilitar a un trabajador activo");
        }
        if (worker.getShift() == null) {
            throw ApiException.badRequest("No tiene turno fijo (descansero): asígnale una cobertura en Admin → Calendario");
        }
        requireActiveShift(worker, "El trabajador");
        if (pendingOrOpen(worker).isPresent()) {
            throw ApiException.conflict("El trabajador ya tiene un turno abierto o habilitado: usa Extender o ciérralo primero");
        }
        Instant now = Instant.now();
        Instant start = from.isBefore(now) ? now : from;
        Window occurrence = nextOccurrence(worker.getShift(), start)
                .orElseThrow(() -> ApiException.badRequest("Esa hora está a más de " + MAX_EXTRA_HOURS + " horas de su turno"));
        ShiftSession s = new ShiftSession();
        s.setUserId(worker.getId());
        s.setShift(worker.getShift());
        s.setOpenedAt(start);
        s.setExpiresAt(occurrence.end().plus(LATE));
        s.setOpenedBy(admin.getId());
        return sessions.save(s);
    }

    /** Turno que contiene el momento o el próximo que empieza dentro de 12 h. */
    Optional<Window> nextOccurrence(Shift shift, Instant t) {
        LocalDate d = t.atZone(zone).toLocalDate();
        return java.util.stream.Stream.of(windowOn(shift, d.minusDays(1)), windowOn(shift, d), windowOn(shift, d.plusDays(1)))
                .filter(w -> t.isBefore(w.end()) && !w.start().isAfter(t.plus(Duration.ofHours(MAX_EXTRA_HOURS))))
                .min(java.util.Comparator.comparing(Window::start));
    }

    /** Cierra cualquier turno abierto o habilitado del usuario (p. ej. al eliminarlo). */
    public void closeAllSessions(AppUser user, AppUser admin) {
        pendingOrOpen(user).ifPresent(s -> {
            s.setClosedAt(Instant.now());
            s.setClosedBy(admin.getId());
            sessions.save(s);
        });
    }
    /** Cierra el turno de un trabajador (por ejemplo, si se fue sin cerrarlo). */
    public void closeSessionById(Long sessionId, AppUser admin) {
        Instant now = Instant.now();
        ShiftSession s = sessions.findById(sessionId).filter(x -> x.getClosedAt() == null && now.isBefore(x.getExpiresAt()))
                .orElseThrow(() -> ApiException.conflict("Ese turno ya no está abierto"));
        s.setClosedAt(now);
        s.setClosedBy(admin.getId());
        sessions.save(s);
    }

    /** Horario del turno al que corresponde un momento: hasta 1 h antes del inicio y 1 h después del fin. */
    Optional<Window> occurrenceFor(Shift shift, Instant now) {
        LocalDate today = now.atZone(zone).toLocalDate();
        List<Window> list = List.of(windowOn(shift, today.minusDays(1)), windowOn(shift, today), windowOn(shift, today.plusDays(1)));
        for (Window w : list) if (w.contains(now)) return Optional.of(w);                                       // dentro del horario
        for (Window w : list) if (!now.isBefore(w.start().minus(EARLY)) && now.isBefore(w.start())) return Optional.of(w); // antes
        for (Window w : list) if (!now.isBefore(w.end()) && now.isBefore(w.end().plus(LATE))) return Optional.of(w);       // después
        return Optional.empty();
    }

    /** Ventana de la ocurrencia más reciente del turno que ya comenzó. Soporta turnos que cruzan medianoche. */
    public Window window(Shift s, Instant now) {
        LocalDateTime local = now.atZone(zone).toLocalDateTime();
        LocalDateTime start = LocalDateTime.of(local.toLocalDate(), s.getStartTime());
        if (start.isAfter(local)) {
            start = start.minusDays(1);
        }
        LocalDateTime end = LocalDateTime.of(start.toLocalDate(), s.getEndTime());
        if (!end.isAfter(start)) {
            end = end.plusDays(1);
        }
        return new Window(start.atZone(zone).toInstant(), end.atZone(zone).toInstant());
    }

    // ---------- Día de operación ----------
    // El día empieza a la hora de inicio del primer turno (p. ej. 07:30) y termina a esa hora del día siguiente.

    public java.util.List<Shift> activeShifts() {
        return shifts.findByActiveTrueOrderByStartTime();
    }

    /** Hora en que empieza el día de operación: inicio del turno que empieza más temprano. */
    public LocalTime dayStart() {
        return activeShifts().stream().findFirst().map(Shift::getStartTime).orElse(LocalTime.MIDNIGHT);
    }

    /** Día de operación al que pertenece un momento (antes de la hora de inicio cuenta como el día anterior). */
    public LocalDate businessDate(Instant t, LocalTime dayStart) {
        LocalDateTime l = t.atZone(zone).toLocalDateTime();
        return l.toLocalTime().isBefore(dayStart) ? l.toLocalDate().minusDays(1) : l.toLocalDate();
    }

    public LocalDate businessToday() {
        return businessDate(Instant.now(), dayStart());
    }

    /** Inicio del día de operación de una fecha. */
    public Instant dayStartAt(LocalDate d, LocalTime dayStart) {
        return d.atTime(dayStart).atZone(zone).toInstant();
    }

    public Instant dayStartAt(LocalDate d) {
        return dayStartAt(d, dayStart());
    }

    /** Turno al que pertenece un momento, usando una lista ya cargada. */
    public Shift shiftAt(Instant t, java.util.List<Shift> list) {
        for (Shift s : list) {
            if (window(s, t).contains(t)) return s;
        }
        return null;
    }

    /** Ventana del turno que empieza en la fecha indicada (si cruza medianoche, termina al día siguiente). */
    public Window windowOn(Shift s, LocalDate date) {
        LocalDateTime start = LocalDateTime.of(date, s.getStartTime());
        LocalDateTime end = LocalDateTime.of(date, s.getEndTime());
        if (!end.isAfter(start)) {
            end = end.plusDays(1);
        }
        return new Window(start.atZone(zone).toInstant(), end.atZone(zone).toInstant());
    }

    /** Turno al que pertenece un momento dado (para registros hechos por el administrador). */
    public Shift shiftAt(Instant now) {
        for (Shift s : shifts.findByActiveTrueOrderByStartTime()) {
            if (window(s, now).contains(now)) {
                return s;
            }
        }
        return null;
    }

    /** Turno al que se atribuye un registro: el que el trabajador tiene abierto (puede ser una cobertura). */
    public Shift shiftFor(AppUser user) {
        if (user.getRole() == Role.WORKER) {
            return currentSession(user).map(ShiftSession::getShift).orElse(user.getShift());
        }
        return shiftAt(Instant.now());
    }
}
