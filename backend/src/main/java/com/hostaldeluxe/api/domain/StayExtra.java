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

    /** Extra del catálogo (null = extra personalizado o exceso al salir). */
    @Column(name = "item_id")
    private Long itemId;

    @Enumerated(EnumType.STRING)
    private ExtraItem.Category category;

    private String name;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Kind kind;

    private int minutes;

    private BigDecimal amount;

    /** Forma de pago del cargo (null = aún no pagado). */
    @Enumerated(EnumType.STRING)
    private PaymentMethod paymentMethod;

    /** Pago en dos partes: segunda forma de pago y su monto (la primera es el resto). */
    @Enumerated(EnumType.STRING)
    @Column(name = "payment_method2")
    private PaymentMethod paymentMethod2;

    @Column(name = "amount2")
    private BigDecimal amount2;

    @Column(name = "created_by")
    private Long createdBy;

    private Instant createdAt = Instant.now();
}
