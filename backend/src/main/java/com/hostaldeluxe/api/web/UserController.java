package com.hostaldeluxe.api.web;

import com.hostaldeluxe.api.domain.AppUser;
import com.hostaldeluxe.api.domain.Role;
import com.hostaldeluxe.api.domain.Shift;
import com.hostaldeluxe.api.repo.ShiftRepository;
import com.hostaldeluxe.api.repo.UserRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/users")
@PreAuthorize("hasRole('ADMIN')")
public class UserController {
    public record UserReq(@NotBlank @Email String email, @NotBlank String name, @NotNull Role role,
                          Long shiftId, boolean active) {}

    private final UserRepository users;
    private final ShiftRepository shifts;
    private final com.hostaldeluxe.api.service.ShiftService shiftService;

    public UserController(UserRepository users, ShiftRepository shifts, com.hostaldeluxe.api.service.ShiftService shiftService) {
        this.users = users;
        this.shifts = shifts;
        this.shiftService = shiftService;
    }

    @GetMapping
    public List<AppUser> list() {
        return users.findAll().stream().filter(u -> u.getDeletedAt() == null).toList();
    }

    /**
     * Elimina un usuario sin tocar sus registros (estadías, cobros y recojos quedan con su nombre).
     * Ya no puede ingresar, se cierra su turno abierto y su correo queda libre.
     */
    @DeleteMapping("/{id}")
    public void delete(@PathVariable Long id, @AuthenticationPrincipal AppUser me) {
        AppUser u = users.findById(id).filter(x -> x.getDeletedAt() == null)
                .orElseThrow(() -> ApiException.notFound("Usuario no encontrado"));
        if (u.getId().equals(me.getId())) {
            throw ApiException.badRequest("No puedes eliminar tu propio usuario");
        }
        shiftService.closeAllSessions(u, me);
        u.setActive(false);
        u.setDeletedAt(java.time.Instant.now());
        u.setDeletedEmail(u.getEmail());
        u.setEmail("eliminado-" + u.getId() + "@eliminado.local");
        users.save(u);
    }

    @PostMapping
    public AppUser create(@Valid @RequestBody UserReq req) {
        users.findByEmailIgnoreCase(req.email()).ifPresent(u -> {
            throw ApiException.conflict("Ya existe un usuario con ese correo");
        });
        return users.save(apply(new AppUser(), req));
    }

    @PutMapping("/{id}")
    public AppUser update(@PathVariable Long id, @Valid @RequestBody UserReq req,
                          @AuthenticationPrincipal AppUser me) {
        AppUser u = users.findById(id).filter(x -> x.getDeletedAt() == null)
                .orElseThrow(() -> ApiException.notFound("Usuario no encontrado"));
        if (u.getId().equals(me.getId()) && (!req.active() || req.role() != Role.ADMIN)) {
            throw ApiException.badRequest("No puedes desactivarte ni quitarte el rol de administrador");
        }
        return users.save(apply(u, req));
    }

    private AppUser apply(AppUser u, UserReq req) {
        Shift shift = null;
        if (req.shiftId() != null) {
            shift = shifts.findById(req.shiftId()).orElseThrow(() -> ApiException.badRequest("Turno no existe"));
        }
        if (req.role() == Role.WORKER && shift == null) {
            throw ApiException.badRequest("Un trabajador necesita un turno asignado");
        }
        u.setEmail(req.email().trim().toLowerCase());
        u.setName(req.name().trim());
        u.setRole(req.role());
        u.setShift(req.role() == Role.WORKER ? shift : null);
        u.setActive(req.active());
        return u;
    }
}
