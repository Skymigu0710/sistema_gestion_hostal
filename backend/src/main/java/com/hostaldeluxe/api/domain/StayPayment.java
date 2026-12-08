package com.hostaldeluxe.api.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;

/** Pago registrado durante la estadía. Un monto negativo es una devolución. */
@Entity
@Table(name = "stay_payments")
@Getter
@Setter
@NoArgsConstructor
public class StayPayment {
    public enum Concept { ROOM_CHANGE, CHECKOUT, REFUND, BALANCE }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "stay_id", nullable = false)
    private Long stayId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Concept concept;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private PaymentMethod paymentMethod;

    /** Pago en dos partes: segunda forma de pago y su monto (la primera es el resto). */
    @Enumerated(EnumType.STRING)
    @Column(name = "payment_method2")
    private PaymentMethod paymentMethod2;

    @Column(name = "amount2")
    private BigDecimal amount2;

    private BigDecimal amount;

    @Column(name = "created_by")
    private Long createdBy;

    private Instant createdAt = Instant.now();
}
