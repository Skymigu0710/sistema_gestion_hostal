package com.hostaldeluxe.api.service;

import com.hostaldeluxe.api.domain.*;
import com.hostaldeluxe.api.repo.ReservationRepository;
import com.hostaldeluxe.api.repo.RoomRepository;
import com.hostaldeluxe.api.repo.UserRepository;
import com.hostaldeluxe.api.service.Payments.Split;
import com.hostaldeluxe.api.web.ApiException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Reservas. La habitación queda bloqueada desde el día de operación de la llegada (si es hoy, desde que se crea)
 * hasta que se ocupa o se quita a mano. El adelanto cuenta como ingreso el día que se paga; si se devuelve, deja de contar.
 */
@Service
public class ReservationService {
    /** Tiempo de espera después de la hora de llegada antes de marcarla como atrasada. */
    public static final Duration GRACE = Duration.ofMinutes(30);

    public record CreateReservation(@NotNull Long roomId, @NotBlank @Size(max = 255) String customerName,
                                    @Pattern(regexp = "\\d{8}", message = "El DNI debe tener 8 dígitos") String dni,
                                    @Size(max = 20) String phone, @NotNull Instant arrivalAt,
                                    @NotNull @DecimalMin("0.00") BigDecimal advance, PaymentMethod paymentMethod,
                                    Split split, @Valid CashInfo cash, @Size(max = 300) String notes) {}

    public record CancelReservation(@NotBlank @Size(max = 300) String reason, boolean refund, PaymentMethod refundMethod) {}

    private final ReservationRepository repo;
    private final RoomRepository rooms;
    private final ShiftService shifts;
    private final CashService cashService;
    private final UserRepository users;
    private final com.hostaldeluxe.api.repo.StayRepository stays;

    public ReservationService(ReservationRepository repo, RoomRepository rooms, ShiftService shifts,
                              CashService cashService, UserRepository users, com.hostaldeluxe.api.repo.StayRepository stays) {
        this.stays = stays;
        this.repo = repo;
        this.rooms = rooms;
        this.shifts = shifts;
        this.cashService = cashService;
        this.users = users;
    }

    /** Activas (incluye las de días siguientes) y las cerradas de los últimos 7 días. */
    @Transactional(readOnly = true)
    public List<Reservation> list() {
        List<Reservation> out = new ArrayList<>(repo.findByStatusOrderByArrivalAtAsc(Reservation.Status.ACTIVE));
        out.addAll(repo.findClosedSince(Instant.now().minus(Duration.ofDays(7))));
        return withNames(out);
    }

    /** Reservas que bloquean su habitación ahora (por habitación). */
    @Transactional(readOnly = true)
    public Map<Long, Reservation> blockingByRoom() {
        return repo.findByStatusOrderByArrivalAtAsc(Reservation.Status.ACTIVE).stream()
                .filter(this::blocksNow)
                .collect(Collectors.toMap(r -> r.getRoom().getId(), Function.identity(), (a, b) -> a));
    }

    public Optional<Reservation> blockingFor(Long roomId) {
        return repo.findByRoom_IdAndStatus(roomId, Reservation.Status.ACTIVE).stream().filter(this::blocksNow)
                .min(Comparator.comparing(Reservation::getArrivalAt));
    }

    /** Bloquea desde el inicio del día de operación de la llegada (o antes, si ya pasó). */
    private boolean blocksNow(Reservation r) {
        LocalTime ds = shifts.dayStart();
        LocalDate arrivalDay = shifts.businessDate(r.getArrivalAt(), ds);
        return !arrivalDay.isAfter(shifts.businessDate(Instant.now(), ds));
    }

    @Transactional
    public Reservation create(CreateReservation req, AppUser user) {
        shifts.scope(user);
        Room room = rooms.findById(req.roomId()).filter(Room::isActive)
                .orElseThrow(() -> ApiException.notFound("Habitación no encontrada"));
        if (req.arrivalAt().isBefore(Instant.now().minus(Duration.ofMinutes(10)))) {
            throw ApiException.badRequest("La hora de llegada ya pasó");
        }
        if (room.getStatus() == Room.Status.MAINTENANCE) {
            throw ApiException.conflict("La habitación está en mantenimiento");
        }
        // No se puede reservar si a la hora de llegada la habitación sigue ocupada
        stays.findByStatusOrderByCheckInDesc(Stay.Status.ACTIVE).stream()
                .filter(s -> s.getRoom().getId().equals(room.getId()) && s.getExpectedCheckOut().isAfter(req.arrivalAt()))
                .findFirst().ifPresent(s -> {
                    throw ApiException.conflict("La habitación " + room.getNumber() + " estará ocupada hasta las "
                            + java.time.format.DateTimeFormatter.ofPattern("dd/MM HH:mm").withZone(shifts.zone()).format(s.getExpectedCheckOut())
                            + ". Elige otra habitación u otra hora.");
                });
        LocalTime ds = shifts.dayStart();
        LocalDate day = shifts.businessDate(req.arrivalAt(), ds);
        boolean taken = repo.findByRoom_IdAndStatus(room.getId(), Reservation.Status.ACTIVE).stream()
                .anyMatch(r -> shifts.businessDate(r.getArrivalAt(), ds).equals(day));
        if (taken) {
            throw ApiException.conflict("La habitación " + room.getNumber() + " ya tiene una reserva ese día");
        }
        BigDecimal advance = req.advance().setScale(2, RoundingMode.HALF_UP);
        if (advance.signum() > 0 && req.paymentMethod() == null) {
            throw ApiException.badRequest("Elige la forma de pago del adelanto");
        }
        Split split = advance.signum() > 0 ? Payments.check(req.split(), req.paymentMethod(), advance) : null;

        Reservation r = new Reservation();
        r.setRoom(room);
        r.setCustomerName(req.customerName().trim());
        r.setDni(blank(req.dni()));
        r.setPhone(blank(req.phone()));
        r.setArrivalAt(req.arrivalAt());
        r.setAdvanceAmount(advance);
        r.setPaymentMethod(advance.signum() > 0 ? req.paymentMethod() : null);
        r.setPaymentMethod2(split == null ? null : split.method());
        r.setAmount2(split == null ? null : split.amount());
        r.setNotes(blank(req.notes()));
        r.setCreatedBy(user.getId());
        Reservation saved = repo.save(r);
        if (advance.signum() > 0) {
            cashService.record(req.cash(), Payments.cashPart(req.paymentMethod(), split, advance), null, null, saved.getId(), user);
        }
        return saved;
    }

    /** Quita la reserva a mano. El adelanto se queda como ingreso salvo que se marque devolverlo. */
    @Transactional
    public Reservation cancel(Long id, CancelReservation req, AppUser user) {
        shifts.scope(user);
        Reservation r = active(id);
        r.setStatus(Reservation.Status.CANCELLED);
        r.setCancelReason(req.reason().trim());
        r.setCancelledAt(Instant.now());
        r.setCancelledBy(user.getId());
        if (req.refund() && r.getAdvanceAmount().signum() > 0) {
            if (req.refundMethod() == null) {
                throw ApiException.badRequest("Indica con qué se devuelve el adelanto");
            }
            r.setRefundMethod(req.refundMethod());
        }
        return repo.save(r);
    }

    public Reservation active(Long id) {
        return repo.findById(id).filter(r -> r.getStatus() == Reservation.Status.ACTIVE)
                .orElseThrow(() -> ApiException.notFound("La reserva no existe o ya no está activa"));
    }

    public Reservation find(Long id) {
        return repo.findById(id).orElse(null);
    }

    public void markConverted(Reservation r, Long stayId) {
        r.setStatus(Reservation.Status.CONVERTED);
        r.setStayId(stayId);
        repo.save(r);
    }

    private List<Reservation> withNames(List<Reservation> list) {
        Set<Long> ids = new HashSet<>();
        list.forEach(r -> { ids.add(r.getCreatedBy()); ids.add(r.getCancelledBy()); });
        ids.remove(null);
        Map<Long, String> names = users.findAllById(ids).stream().collect(Collectors.toMap(AppUser::getId, AppUser::getName));
        list.forEach(r -> {
            r.setCreatedByName(names.get(r.getCreatedBy()));
            r.setCancelledByName(names.get(r.getCancelledBy()));
        });
        return list;
    }

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
