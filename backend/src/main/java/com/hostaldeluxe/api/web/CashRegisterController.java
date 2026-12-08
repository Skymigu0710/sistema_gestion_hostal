package com.hostaldeluxe.api.web;

import com.hostaldeluxe.api.domain.AppUser;
import com.hostaldeluxe.api.service.CashRegisterService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;

@RestController
public class CashRegisterController {
    private final CashRegisterService service;
    private final com.hostaldeluxe.api.service.ShiftService shiftService;
    private final com.hostaldeluxe.api.service.CashReportPdf pdf;

    public CashRegisterController(CashRegisterService service, com.hostaldeluxe.api.service.ShiftService shiftService,
                                  com.hostaldeluxe.api.service.CashReportPdf pdf) {
        this.service = service;
        this.pdf = pdf;
        this.shiftService = shiftService;
    }

    /** Día de operación actual y hora en que empieza (para los filtros de fecha del frontend). */
    @GetMapping("/api/business-day")
    public java.util.Map<String, String> businessDay() {
        return java.util.Map.of("date", shiftService.businessToday().toString(), "dayStart", shiftService.dayStart().toString());
    }

    /** Efectivo que hay en caja ahora mismo. */
    @GetMapping("/api/cash-register/balance")
    public java.util.Map<String, Object> balance() {
        return java.util.Map.of("balance", service.balanceAt(java.time.Instant.now()));
    }

    /** Recoger caja (solo administrador): se retira el efectivo y se deja el sencillo indicado. */
    @org.springframework.web.bind.annotation.PostMapping("/api/cash-register/pickups")
    @org.springframework.security.access.prepost.PreAuthorize("hasAnyRole('ADMIN','VIEWER')")
    public CashRegisterService.Pickup pickup(@AuthenticationPrincipal AppUser user,
                                             @jakarta.validation.Valid @org.springframework.web.bind.annotation.RequestBody CashRegisterService.PickupReq req) {
        return service.pickup(req, user);
    }

    /** Informe PDF del cierre de turno (mismos parámetros que el cierre). */
    @GetMapping("/api/cash-register/report")
    @org.springframework.security.access.prepost.PreAuthorize("hasAnyRole('ADMIN','VIEWER')")
    public org.springframework.http.ResponseEntity<byte[]> report(
            @AuthenticationPrincipal AppUser user,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam(required = false) Long shiftId) {
        CashRegisterService.Register r = service.register(user, date, shiftId);
        String day = r.from().atZone(shiftService.zone()).toLocalDate().toString();
        String name = ("cierre-" + day + "-" + r.shiftName()).toLowerCase()
                .replaceAll("[^a-z0-9\\-]+", "-");
        return org.springframework.http.ResponseEntity.ok()
                .contentType(org.springframework.http.MediaType.APPLICATION_PDF)
                .header(org.springframework.http.HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + name + ".pdf\"")
                .body(pdf.render(r));
    }

    /** Cierre de caja. El trabajador siempre ve su turno actual (se ignoran los parámetros). */
    @GetMapping("/api/cash-register")
    public CashRegisterService.Register register(
            @AuthenticationPrincipal AppUser user,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam(required = false) Long shiftId) {
        return service.register(user, date, shiftId);
    }
}