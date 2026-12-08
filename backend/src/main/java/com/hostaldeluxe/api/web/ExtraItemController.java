package com.hostaldeluxe.api.web;

import com.hostaldeluxe.api.domain.ExtraItem;
import com.hostaldeluxe.api.repo.ExtraItemRepository;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/** Extras configurables (incidentes, horas, persona extra y otros). Lectura para todos, escritura solo administrador. */
@RestController
@RequestMapping("/api/extra-items")
public class ExtraItemController {
    private final ExtraItemRepository items;

    public ExtraItemController(ExtraItemRepository items) {
        this.items = items;
    }

    @GetMapping
    public List<ExtraItem> list() {
        return items.findAllByOrderByCategoryAscNameAsc();
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    public ExtraItem create(@Valid @RequestBody ExtraItem body) {
        body.setId(null);
        return items.save(check(body));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ExtraItem update(@PathVariable Long id, @Valid @RequestBody ExtraItem body) {
        items.findById(id).orElseThrow(() -> ApiException.notFound("Extra no encontrado"));
        body.setId(id);
        return items.save(check(body));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public void delete(@PathVariable Long id) {
        ExtraItem e = items.findById(id).orElseThrow(() -> ApiException.notFound("Extra no encontrado"));
        // Se desactiva (no se borra) para no afectar los cobros ya registrados
        e.setActive(false);
        items.save(e);
    }

    private ExtraItem check(ExtraItem e) {
        e.setName(e.getName().trim());
        if (e.getCategory() == ExtraItem.Category.HOURS && e.getMinutes() <= 0) {
            throw ApiException.badRequest("Los extras de horas necesitan los minutos que suman a la salida");
        }
        if (e.getCategory() != ExtraItem.Category.HOURS) {
            e.setMinutes(0);
        }
        return e;
    }
}