package com.hostaldeluxe.api.web;

import com.hostaldeluxe.api.domain.AppUser;
import com.hostaldeluxe.api.domain.Sale;
import com.hostaldeluxe.api.service.DashboardService;
import com.hostaldeluxe.api.service.SaleService;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api")
public class SaleController {
    private final SaleService sales;
    private final DashboardService dashboard;

    public SaleController(SaleService sales, DashboardService dashboard) {
        this.sales = sales;
        this.dashboard = dashboard;
    }

    @GetMapping("/sales")
    public List<Sale> list(@AuthenticationPrincipal AppUser user,
                           @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                           @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return sales.listStandalone(user, from, to);
    }

    @PostMapping("/sales")
    public Sale create(@Valid @RequestBody SaleService.CreateSale req, @AuthenticationPrincipal AppUser user) {
        return sales.createStandalone(req, user);
    }

    /** Administrador: rango libre. Trabajador: siempre su turno actual (se ignoran las fechas). */
    @GetMapping("/dashboard")
    @org.springframework.security.access.prepost.PreAuthorize("hasRole('ADMIN')")
    public DashboardService.Dashboard dashboard(
            @AuthenticationPrincipal AppUser user,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) DashboardService.Granularity granularity,
            @RequestParam(required = false) Integer year,
            @RequestParam(required = false) Integer month) {
        if (granularity != null && user.getRole() == com.hostaldeluxe.api.domain.Role.ADMIN) {
            return dashboard.analytics(user, granularity, year, month);
        }
        return dashboard.build(user, from, to);
    }
}
