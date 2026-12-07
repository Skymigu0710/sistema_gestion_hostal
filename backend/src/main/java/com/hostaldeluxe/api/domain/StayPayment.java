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
    public enum Concept { ROOM_CHANGE, CHECKOUT, REFUND }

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

    private BigDecimal amount;

    @Column(name = "created_by")
    private Long createdBy;

    private Instant createdAt = Instant.now();
}
