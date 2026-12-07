package com.hostaldeluxe.api.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/** Turno trabajado: desde que el trabajador lo abre hasta que lo cierra (o vence 3 h después de su horario). */
@Entity
@Table(name = "shift_sessions")
@Getter
@Setter
@NoArgsConstructor
public class ShiftSession {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @ManyToOne(optional = false)
    @JoinColumn(name = "shift_id")
    private Shift shift;

    private Instant openedAt;

    /** Fin del horario + 3 h: si no se cierra antes, el turno vence aquí. */
    private Instant expiresAt;

    private Instant closedAt;

    /** Administrador que abrió el turno para cubrir (null = lo abrió el trabajador al iniciar sesión). */
    @Column(name = "opened_by")
    private Long openedBy;

    /** Horas que el administrador agregó al turno. */
    private int extendedHours;

    /** Quién cerró el turno (el mismo trabajador o un administrador). */
    @Column(name = "closed_by")
    private Long closedBy;

    /** Abierto y ya iniciado (un turno habilitado para más tarde aún no está abierto). */
    public boolean isOpen(Instant now) {
        return closedAt == null && now.isBefore(expiresAt) && !openedAt.isAfter(now);
    }

    /** Habilitado por el administrador para empezar más tarde. */
    public boolean isScheduled(Instant now) {
        return closedAt == null && openedAt.isAfter(now);
    }
}