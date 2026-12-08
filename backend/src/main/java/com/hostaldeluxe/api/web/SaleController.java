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
    private final com.hostaldeluxe.api.service.StayService stayService;

    public SaleController(SaleService sales, DashboardService dashboard, com.hostaldeluxe.api.service.StayService stayService) {
        this.stayService = stayService;
        this.sales = sales;
        this.dashboard = dashboard;
    }

    @GetMapping("/sales")
    public List<Sale> list(@AuthenticationPrincipal AppUser user,
                           @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                           @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return sales.listStandalone(user, from, to);
    }

    /** Administrador: corrige fecha y forma de pago de una venta suelta. */
    @PutMapping("/sales/{id}")
    @org.springframework.security.access.prepost.PreAuthorize("hasRole('ADMIN')")
    public Sale edit(@PathVariable Long id, @Valid @RequestBody com.hostaldeluxe.api.service.StayService.EditCharge req,
                     @AuthenticationPrincipal AppUser user) {
        return stayService.editSale(null, id, req, user);
    }

    @PostMapping("/sales")
    public Sale create(@Valid @RequestBody SaleService.CreateSale req, @AuthenticationPrincipal AppUser user) {
        return sales.createStandalone(req, user);
    }

    /** Administrador: rango libre. Trabajador: siempre su turno actual (se ignoran las fechas). */
    @GetMapping("/dashboard")
    @org.springframework.security.access.prepost.PreAuthorize("hasAnyRole('ADMIN','VIEWER')")
    public DashboardService.Dashboard dashboard(
            @AuthenticationPrincipal AppUser user,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) DashboardService.Granularity granularity,
            @RequestParam(required = false) Integer year,
            @RequestParam(required = false) Integer month) {
        if (granularity != null && user.getRole() != com.hostaldeluxe.api.domain.Role.WORKER) {
            return dashboard.analytics(user, granularity, year, month);
        }
        return dashboard.build(user, from, to);
    }
}
