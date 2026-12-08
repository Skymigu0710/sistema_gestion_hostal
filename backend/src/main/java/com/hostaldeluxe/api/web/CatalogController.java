package com.hostaldeluxe.api.web;

import com.hostaldeluxe.api.domain.Product;
import com.hostaldeluxe.api.domain.Promotion;
import com.hostaldeluxe.api.domain.Shift;
import com.hostaldeluxe.api.repo.ProductRepository;
import com.hostaldeluxe.api.repo.PromotionRepository;
import com.hostaldeluxe.api.repo.ShiftRepository;
import com.hostaldeluxe.api.service.SettingService;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

/** CatÃ¡logos: lectura para todo el personal, escritura solo administrador. */
@RestController
@RequestMapping("/api")
public class CatalogController {
    private final ProductRepository products;
    private final PromotionRepository promotions;
    private final ShiftRepository shifts;
    private final SettingService settings;

    public CatalogController(ProductRepository products,
                             PromotionRepository promotions, ShiftRepository shifts, SettingService settings) {
        this.products = products;
        this.promotions = promotions;
        this.shifts = shifts;
        this.settings = settings;
    }

    // Productos
    @GetMapping("/products")
    public List<Product> products() { return products.findAllByOrderByName(); }

    @PostMapping("/products")
    @PreAuthorize("hasAnyRole('ADMIN','VIEWER')")
    public Product createProduct(@Valid @RequestBody Product body) {
        body.setId(null);
        return products.save(body);
    }

    @PutMapping("/products/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','VIEWER')")
    public Product updateProduct(@PathVariable Long id, @Valid @RequestBody Product body) {
        products.findById(id).orElseThrow(() -> ApiException.notFound("Producto no encontrado"));
        body.setId(id);
        return products.save(body);
    }

    // Promociones
    @GetMapping("/promotions")
    public List<Promotion> promotions() { return promotions.findAllByOrderByName(); }

    @PostMapping("/promotions")
    @PreAuthorize("hasAnyRole('ADMIN','VIEWER')")
    public Promotion createPromotion(@Valid @RequestBody Promotion body) {
        body.setId(null);
        return promotions.save(body);
    }

    @PutMapping("/promotions/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','VIEWER')")
    public Promotion updatePromotion(@PathVariable Long id, @Valid @RequestBody Promotion body) {
        promotions.findById(id).orElseThrow(() -> ApiException.notFound("PromociÃ³n no encontrada"));
        body.setId(id);
        return promotions.save(body);
    }

    // Turnos
    @GetMapping("/shifts")
    public List<Shift> shifts() { return shifts.findAll(); }

    @PostMapping("/shifts")
    @PreAuthorize("hasAnyRole('ADMIN','VIEWER')")
    public Shift createShift(@Valid @RequestBody Shift body) {
        body.setId(null);
        return shifts.save(body);
    }

    @PutMapping("/shifts/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','VIEWER')")
    public Shift updateShift(@PathVariable Long id, @Valid @RequestBody Shift body) {
        shifts.findById(id).orElseThrow(() -> ApiException.notFound("Turno no encontrado"));
        body.setId(id);
        return shifts.save(body);
    }

    // ConfiguraciÃ³n (tarifas de tiempo extra)
    @GetMapping("/settings")
    public Map<String, BigDecimal> settings() { return settings.all(); }

    @PutMapping("/settings")
    @PreAuthorize("hasAnyRole('ADMIN','VIEWER')")
    public Map<String, BigDecimal> updateSettings(@RequestBody Map<String, BigDecimal> body) {
        return settings.update(body);
    }
}
