package com.hostaldeluxe.api.web;

import com.hostaldeluxe.api.domain.RoomRate;
import com.hostaldeluxe.api.domain.RoomType;
import com.hostaldeluxe.api.repo.RoomRateRepository;
import com.hostaldeluxe.api.repo.RoomTypeRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.LocalTime;
import java.util.List;

/** Tipos de habitación y sus tarifas. Lectura para todo el personal, escritura solo administrador. */
@RestController
@RequestMapping("/api")
public class RoomTypeController {
    public record TypeReq(@NotBlank String name, boolean active) {}

    public record RateReq(@NotNull RoomType.BillingMode mode, @NotNull @DecimalMin("0.00") BigDecimal price,
                          Integer hours, LocalTime checkoutTime, boolean active) {}

    private final RoomTypeRepository types;
    private final RoomRateRepository rates;

    public RoomTypeController(RoomTypeRepository types, RoomRateRepository rates) {
        this.types = types;
        this.rates = rates;
    }

    @GetMapping("/room-types")
    @Transactional(readOnly = true)
    public List<RoomType> list() {
        return types.findAllByOrderByName();
    }

    @PostMapping("/room-types")
    @PreAuthorize("hasAnyRole('ADMIN','VIEWER')")
    public RoomType create(@Valid @RequestBody TypeReq req) {
        RoomType t = new RoomType();
        t.setName(req.name().trim());
        t.setActive(req.active());
        return types.save(t);
    }

    @PutMapping("/room-types/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','VIEWER')")
    public RoomType update(@PathVariable Long id, @Valid @RequestBody TypeReq req) {
        RoomType t = types.findById(id).orElseThrow(() -> ApiException.notFound("Tipo no encontrado"));
        t.setName(req.name().trim());
        t.setActive(req.active());
        return types.save(t);
    }

    @PostMapping("/room-types/{id}/rates")
    @PreAuthorize("hasAnyRole('ADMIN','VIEWER')")
    @Transactional
    public RoomRate addRate(@PathVariable Long id, @Valid @RequestBody RateReq req) {
        RoomType t = types.findById(id).orElseThrow(() -> ApiException.notFound("Tipo no encontrado"));
        RoomRate r = new RoomRate();
        r.setRoomType(t);
        return rates.save(apply(r, req));
    }

    @PutMapping("/rates/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','VIEWER')")
    @Transactional
    public RoomRate updateRate(@PathVariable Long id, @Valid @RequestBody RateReq req) {
        RoomRate r = rates.findById(id).orElseThrow(() -> ApiException.notFound("Tarifa no encontrada"));
        return rates.save(apply(r, req));
    }

    private RoomRate apply(RoomRate r, RateReq req) {
        if (req.mode() == RoomType.BillingMode.HOURLY) {
            if (req.hours() == null || req.hours() < 1) {
                throw ApiException.badRequest("Indica las horas de la tarifa");
            }
            r.setHours(req.hours());
            r.setCheckoutTime(null);
        } else {
            if (req.checkoutTime() == null) {
                throw ApiException.badRequest("Indica la hora de salida de la noche");
            }
            r.setCheckoutTime(req.checkoutTime());
            r.setHours(null);
        }
        r.setMode(req.mode());
        r.setPrice(req.price());
        r.setActive(req.active());
        return r;
    }
}
