package com.hostaldeluxe.api.web;

import com.hostaldeluxe.api.domain.AppUser;
import com.hostaldeluxe.api.domain.Reservation;
import com.hostaldeluxe.api.domain.Stay;
import com.hostaldeluxe.api.service.ReservationService;
import com.hostaldeluxe.api.service.StayService;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/reservations")
public class ReservationController {
    private final ReservationService reservations;
    private final StayService stays;

    public ReservationController(ReservationService reservations, StayService stays) {
        this.reservations = reservations;
        this.stays = stays;
    }

    @GetMapping
    public List<Reservation> list() {
        return reservations.list();
    }

    @PostMapping
    public Reservation create(@Valid @RequestBody ReservationService.CreateReservation req, @AuthenticationPrincipal AppUser user) {
        return reservations.create(req, user);
    }

    @PostMapping("/{id}/cancel")
    public Reservation cancel(@PathVariable Long id, @Valid @RequestBody ReservationService.CancelReservation req,
                              @AuthenticationPrincipal AppUser user) {
        return reservations.cancel(id, req, user);
    }

    /** El cliente llegó: la reserva se convierte en estadía y se cobra el restante. */
    @PostMapping("/{id}/occupy")
    public Stay occupy(@PathVariable Long id, @Valid @RequestBody StayService.Occupy req, @AuthenticationPrincipal AppUser user) {
        return stays.occupy(id, req, user);
    }
}
