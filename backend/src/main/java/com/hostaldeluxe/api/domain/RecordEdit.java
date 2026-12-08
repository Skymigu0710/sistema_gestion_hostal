package com.hostaldeluxe.api.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/** Cambio hecho por el administrador a un registro (qué cambió, quién y cuándo). */
@Entity
@Table(name = "record_edits")
@Getter
@Setter
@NoArgsConstructor
public class RecordEdit {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private Instant at = Instant.now();

    @Column(name = "user_id")
    private Long userId;

    @Transient
    private String userName;

    @Column(name = "stay_id")
    private Long stayId;

    @Column(name = "sale_id")
    private Long saleId;

    @Column(nullable = false)
    private String entity;

    @Column(nullable = false)
    private String changes;
}