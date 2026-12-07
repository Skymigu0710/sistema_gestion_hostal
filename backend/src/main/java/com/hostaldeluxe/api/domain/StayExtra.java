package com.hostaldeluxe.api.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;

/** Tiempo extra de una estadía. MANUAL se agrega durante la estadía; OVERTIME es el exceso cobrado al salir. */
@Entity
@Table(name = "stay_extras")
@Getter
@Setter
@NoArgsConstructor
public class StayExtra {
    public enum Kind { MANUAL, OVERTIME }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "stay_id", nullable = false)
    private Long stayId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Kind kind;

    private int minutes;

    private BigDecimal amount;

    /** Forma de pago del cargo (null = aún no pagado). */
    @Enumerated(EnumType.STRING)
    private PaymentMethod paymentMethod;

    @Column(name = "created_by")
    private Long createdBy;

    private Instant createdAt = Instant.now();
}
