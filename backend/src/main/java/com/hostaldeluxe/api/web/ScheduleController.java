package com.hostaldeluxe.api.web;

import com.hostaldeluxe.api.domain.AppUser;
import com.hostaldeluxe.api.domain.Role;
import com.hostaldeluxe.api.domain.Shift;
import com.hostaldeluxe.api.domain.WorkerSchedule;
import com.hostaldeluxe.api.repo.ShiftRepository;
import com.hostaldeluxe.api.repo.UserRepository;
import com.hostaldeluxe.api.repo.WorkerScheduleRepository;
import com.hostaldeluxe.api.service.ShiftService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/** Calendario del personal: días de descanso (no puede ingresar) y coberturas de turno (descansero). */
@RestController
@RequestMapping("/api/schedule")
@PreAuthorize("hasAnyRole('ADMIN','VIEWER')")
public class ScheduleController {
    public record EntryReq(@NotNull Long userId, @NotNull LocalDate date, @NotNull WorkerSchedule.Type type,
                           Long shiftId, LocalTime fromTime, @Size(max = 120) String note) {}

    public record EntryView(Long id, Long userId, String userName, LocalDate date, WorkerSchedule.Type type,
                            Long shiftId, String shiftName, LocalTime fromTime, String note) {}

    private final WorkerScheduleRepository schedule;
    private final UserRepository users;
    private final ShiftRepository shifts;
    private final ShiftService shiftService;

    public ScheduleController(WorkerScheduleRepository schedule, UserRepository users, ShiftRepository shifts, ShiftService shiftService) {
        this.schedule = schedule;
        this.users = users;
        this.shifts = shifts;
        this.shiftService = shiftService;
    }

    /** Desde una fecha (por defecto, hace 7 días). */
    @GetMapping
    public List<EntryView> list(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from) {
        LocalDate f = from != null ? from : shiftService.businessToday().minusDays(7);
        List<WorkerSchedule> list = schedule.findByDateGreaterThanEqualOrderByDateAsc(f);
        Map<Long, String> names = users.findAllById(list.stream().map(WorkerSchedule::getUserId).collect(Collectors.toSet()))
                .stream().collect(Collectors.toMap(AppUser::getId, AppUser::getName));
        return list.stream().map(e -> new EntryView(e.getId(), e.getUserId(), names.getOrDefault(e.getUserId(), ""), e.getDate(), e.getType(),
                e.getShift() == null ? null : e.getShift().getId(), e.getShift() == null ? null : e.getShift().getName(),
                e.getFromTime(), e.getNote())).toList();
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    public EntryView create(@Valid @RequestBody EntryReq req, @AuthenticationPrincipal AppUser admin) {
        AppUser u = users.findById(req.userId()).filter(x -> x.getRole() == Role.WORKER && x.getDeletedAt() == null)
                .orElseThrow(() -> ApiException.badRequest("Solo se puede programar a un trabajador"));
        WorkerSchedule e = new WorkerSchedule();
        e.setUserId(u.getId());
        e.setDate(req.date());
        e.setType(req.type());
        e.setNote(req.note() == null || req.note().isBlank() ? null : req.note().trim());
        e.setCreatedBy(admin.getId());
        boolean dup = schedule.findByUserIdAndDateBetween(u.getId(), req.date(), req.date()).stream()
                .anyMatch(x -> x.getType() == req.type());
        if (dup) {
            throw ApiException.conflict("Ese trabajador ya tiene " + (req.type() == WorkerSchedule.Type.REST ? "descanso" : "una cobertura") + " ese día");
        }
        if (req.type() == WorkerSchedule.Type.COVER) {
            Shift s = shifts.findById(req.shiftId() == null ? -1L : req.shiftId())
                    .orElseThrow(() -> ApiException.badRequest("Elige el turno que va a cubrir"));
            e.setShift(s);
            e.setFromTime(req.fromTime());
        }
        WorkerSchedule saved = schedule.save(e);
        return new EntryView(saved.getId(), u.getId(), u.getName(), saved.getDate(), saved.getType(),
                saved.getShift() == null ? null : saved.getShift().getId(), saved.getShift() == null ? null : saved.getShift().getName(),
                saved.getFromTime(), saved.getNote());
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public void delete(@PathVariable Long id) {
        schedule.deleteById(id);
    }
}