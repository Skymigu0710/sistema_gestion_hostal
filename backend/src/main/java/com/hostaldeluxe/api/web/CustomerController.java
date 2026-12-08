package com.hostaldeluxe.api.web;

import com.hostaldeluxe.api.domain.AppUser;
import com.hostaldeluxe.api.domain.BlacklistEntry;
import com.hostaldeluxe.api.repo.BlacklistRepository;
import com.hostaldeluxe.api.service.DniService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api")
public class CustomerController {
    public record BlacklistReq(@Pattern(regexp = "\\d{8}", message = "El DNI debe tener 8 dígitos") String dni,
                               String fullName, @NotBlank String reason) {}

    private final DniService dniService;
    private final BlacklistRepository blacklist;

    public CustomerController(DniService dniService, BlacklistRepository blacklist) {
        this.dniService = dniService;
        this.blacklist = blacklist;
    }

    @GetMapping("/customers/dni/{dni}")
    public DniService.Lookup lookup(@PathVariable String dni) {
        return dniService.lookup(dni);
    }

    @GetMapping("/blacklist")
    public List<BlacklistEntry> list() {
        return blacklist.findByActiveTrueOrderByCreatedAtDesc();
    }

    @PostMapping("/blacklist")
    public BlacklistEntry add(@Valid @RequestBody BlacklistReq req, @AuthenticationPrincipal AppUser user) {
        if (!blacklist.findByDniAndActiveTrue(req.dni()).isEmpty()) {
            throw ApiException.conflict("El DNI ya está en la lista negra");
        }
        BlacklistEntry e = new BlacklistEntry();
        e.setDni(req.dni());
        e.setFullName(req.fullName());
        e.setReason(req.reason().trim());
        e.setCreatedBy(user.getId());
        return blacklist.save(e);
    }

    @DeleteMapping("/blacklist/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','VIEWER')")
    public void remove(@PathVariable Long id) {
        BlacklistEntry e = blacklist.findById(id).orElseThrow(() -> ApiException.notFound("Registro no encontrado"));
        e.setActive(false);
        blacklist.save(e);
    }
}
