package com.hostaldeluxe.api.web;

import com.hostaldeluxe.api.domain.AppUser;
import com.hostaldeluxe.api.domain.Stay;
import com.hostaldeluxe.api.service.StayService;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/stays")
public class StayController {

    private final StayService service;

    public StayController(StayService service) {
        this.service = service;
    }

    @GetMapping
    public List<Stay> list(@AuthenticationPrincipal AppUser user,
                           @RequestParam(required = false) Boolean active,
                           @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                           @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return service.list(user, active, from, to);
    }

    @GetMapping("/{id}")
    public StayService.StayView get(@PathVariable Long id, @AuthenticationPrincipal AppUser user) {
        return service.view(id, user);
    }

    @GetMapping("/{id}/quote")
    public StayService.Quote quote(@PathVariable Long id,
                                   @RequestParam(required = false) Instant at,
                                   @AuthenticationPrincipal AppUser user) {
        return service.quote(id, at, user);
    }

    @PostMapping
    public Stay create(@Valid @RequestBody StayService.CreateStay req, @AuthenticationPrincipal AppUser user) {
        return service.create(req, user);
    }

    /** Guarda productos y/o tiempo extra pagados en el momento. */
    @PostMapping("/{id}/charges")
    public Stay charges(@PathVariable Long id, @Valid @RequestBody StayService.Charges req,
                        @AuthenticationPrincipal AppUser user) {
        return service.addCharges(id, req, user);
    }
    @DeleteMapping("/{id}/extra-time/{extraId}")
    public Stay removeExtraTime(@PathVariable Long id, @PathVariable Long extraId,
                                @AuthenticationPrincipal AppUser user) {
        return service.removeExtraTime(id, extraId, user);
    }

    @DeleteMapping("/{id}/items/{itemId}")
    public Stay removeItem(@PathVariable Long id, @PathVariable Long itemId,
                           @AuthenticationPrincipal AppUser user) {
        return service.removeItem(id, itemId, user);
    }

    @PostMapping("/{id}/cancel")
    public Stay cancel(@PathVariable Long id, @Valid @RequestBody StayService.Cancel req,
                       @AuthenticationPrincipal AppUser user) {
        return service.cancel(id, req, user);
    }

    @PostMapping("/{id}/change-room")
    public Stay changeRoom(@PathVariable Long id, @Valid @RequestBody StayService.ChangeRoom req,
                           @AuthenticationPrincipal AppUser user) {
        return service.changeRoom(id, req, user);
    }

    @PostMapping("/{id}/checkout")
    public Stay checkout(@PathVariable Long id, @Valid @RequestBody StayService.Checkout req,
                         @AuthenticationPrincipal AppUser user) {
        return service.checkout(id, req, user);
    }
    /** Ocupación de la cochera (gratis). */
    @GetMapping("/parking")
    public StayService.ParkingStatus parking() {
        return service.parkingStatus();
    }

    // ---------- Edición del administrador (queda en el historial de cambios) ----------

    @PutMapping("/{id}/admin")
    @org.springframework.security.access.prepost.PreAuthorize("hasRole('ADMIN')")
    public StayService.StayView edit(@PathVariable Long id, @Valid @RequestBody StayService.EditStay req,
                                     @AuthenticationPrincipal AppUser user) {
        return service.editStay(id, req, user);
    }

    @PutMapping("/{id}/sales/{saleId}")
    @org.springframework.security.access.prepost.PreAuthorize("hasRole('ADMIN')")
    public StayService.StayView editSale(@PathVariable Long id, @PathVariable Long saleId,
                                         @Valid @RequestBody StayService.EditCharge req, @AuthenticationPrincipal AppUser user) {
        service.editSale(id, saleId, req, user);
        return service.view(id, user);
    }

    @PutMapping("/{id}/extras/{extraId}")
    @org.springframework.security.access.prepost.PreAuthorize("hasRole('ADMIN')")
    public StayService.StayView editExtra(@PathVariable Long id, @PathVariable Long extraId,
                                          @Valid @RequestBody StayService.EditCharge req, @AuthenticationPrincipal AppUser user) {
        return service.editExtra(id, extraId, req, user);
    }

    @PutMapping("/{id}/payments/{paymentId}")
    @org.springframework.security.access.prepost.PreAuthorize("hasRole('ADMIN')")
    public StayService.StayView editPayment(@PathVariable Long id, @PathVariable Long paymentId,
                                            @Valid @RequestBody StayService.EditCharge req, @AuthenticationPrincipal AppUser user) {
        return service.editPayment(id, paymentId, req, user);
    }

    @PostMapping("/{id}/admin/extras")
    @org.springframework.security.access.prepost.PreAuthorize("hasRole('ADMIN')")
    public StayService.StayView addExtra(@PathVariable Long id, @Valid @RequestBody StayService.AdminExtra req,
                                         @AuthenticationPrincipal AppUser user) {
        return service.adminAddExtra(id, req, user);
    }

    @DeleteMapping("/{id}/admin/extras/{extraId}")
    @org.springframework.security.access.prepost.PreAuthorize("hasRole('ADMIN')")
    public StayService.StayView removeExtra(@PathVariable Long id, @PathVariable Long extraId, @AuthenticationPrincipal AppUser user) {
        return service.adminRemoveExtra(id, extraId, user);
    }
}