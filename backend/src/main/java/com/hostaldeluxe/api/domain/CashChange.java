package com.hostaldeluxe.api.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;

/** Vuelto entregado en un pago en efectivo (de una estadía o de una venta suelta). */
@Entity
@Table(name = "cash_changes")
@Getter
@Setter
@NoArgsConstructor
public class CashChange {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "stay_id")
    private Long stayId;

    @Column(name = "sale_id")
    private Long saleId;

    @Column(name = "reservation_id")
    private Long reservationId;

    /** Monto que correspondía cobrar en efectivo. */
    private BigDecimal cashAmount;

    /** Efectivo que entregó el cliente. */
    private BigDecimal received;

    /** Vuelto = recibido - monto a cobrar. */
    private BigDecimal changeAmount;

    /** Con qué se entregó el vuelto (efectivo o Yape). */
    @Enumerated(EnumType.STRING)
    private PaymentMethod changeMethod;

    @Column(name = "created_by")
    private Long createdBy;

    private Instant createdAt = Instant.now();
}