package com.hostaldeluxe.api.web;

import com.hostaldeluxe.api.domain.Room;
import com.hostaldeluxe.api.domain.RoomType;
import com.hostaldeluxe.api.domain.Stay;
import com.hostaldeluxe.api.repo.RoomRepository;
import com.hostaldeluxe.api.repo.RoomTypeRepository;
import com.hostaldeluxe.api.repo.StayRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/rooms")
public class RoomController {
    public record RoomReq(@NotBlank String number, @NotNull Long roomTypeId, boolean active) {}

    public record StatusReq(@NotNull Room.Status status) {}

    /** reservation = reserva que bloquea la habitación ahora (se muestra como "Reservada"). */
    public record RoomView(Room room, Stay activeStay, com.hostaldeluxe.api.domain.Reservation reservation) {}

    private final RoomRepository rooms;
    private final RoomTypeRepository roomTypes;
    private final StayRepository stays;
    private final com.hostaldeluxe.api.service.ReservationService reservations;

    public RoomController(RoomRepository rooms, RoomTypeRepository roomTypes, StayRepository stays,
                          com.hostaldeluxe.api.service.ReservationService reservations) {
        this.reservations = reservations;
        this.rooms = rooms;
        this.roomTypes = roomTypes;
        this.stays = stays;
    }

    @GetMapping
    public List<RoomView> list() {
        Map<Long, Stay> active = stays.findByStatusOrderByCheckInDesc(Stay.Status.ACTIVE).stream()
                .collect(Collectors.toMap(s -> s.getRoom().getId(), Function.identity(), (a, b) -> a));
        Map<Long, com.hostaldeluxe.api.domain.Reservation> reserved = reservations.blockingByRoom();
        return rooms.findAllByOrderByNumber().stream()
                .map(r -> new RoomView(r, active.get(r.getId()), reserved.get(r.getId()))).toList();
    }

    @PostMapping
    @PreAuthorize("hasAnyRole('ADMIN','VIEWER')")
    public Room create(@Valid @RequestBody RoomReq req) {
        return rooms.save(apply(new Room(), req));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','VIEWER')")
    public Room update(@PathVariable Long id, @Valid @RequestBody RoomReq req) {
        Room r = rooms.findById(id).orElseThrow(() -> ApiException.notFound("Habitación no encontrada"));
        return rooms.save(apply(r, req));
    }

    /** Limpieza, mantenimiento o liberar. No permite tocar habitaciones ocupadas. */
    @PutMapping("/{id}/status")
    public Room status(@PathVariable Long id, @Valid @RequestBody StatusReq req) {
        Room r = rooms.findById(id).orElseThrow(() -> ApiException.notFound("Habitación no encontrada"));
        if (r.getStatus() == Room.Status.OCCUPIED || req.status() == Room.Status.OCCUPIED) {
            throw ApiException.conflict("El estado ocupada solo cambia con ingreso o salida");
        }
        r.setStatus(req.status());
        return rooms.save(r);
    }

    private Room apply(Room r, RoomReq req) {
        RoomType t = roomTypes.findById(req.roomTypeId())
                .orElseThrow(() -> ApiException.badRequest("Tipo de habitación no existe"));
        r.setNumber(req.number().trim());
        r.setRoomType(t);
        r.setActive(req.active());
        return r;
    }
}
