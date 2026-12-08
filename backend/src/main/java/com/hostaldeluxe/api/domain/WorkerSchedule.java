package com.hostaldeluxe.api.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDate;
import java.time.LocalTime;

/** Calendario del personal: día de descanso (no puede ingresar) o cobertura de un turno (p. ej. descansero). */
@Entity
@Table(name = "worker_schedule")
@Getter
@Setter
@NoArgsConstructor
public class WorkerSchedule {
    public enum Type { REST, COVER }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    /** Fecha en que empieza el turno (un turno de noche que cruza medianoche cuenta en su fecha de inicio). */
    @Column(nullable = false)
    private LocalDate date;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Type type;

    /** Turno que cubre (solo COVER). */
    @ManyToOne
    @JoinColumn(name = "shift_id")
    private Shift shift;

    /** Hora desde la que puede iniciar sesión ese día (solo COVER; vacío = 1 h antes del turno). */
    private LocalTime fromTime;

    private String note;

    @Column(name = "created_by")
    private Long createdBy;
}