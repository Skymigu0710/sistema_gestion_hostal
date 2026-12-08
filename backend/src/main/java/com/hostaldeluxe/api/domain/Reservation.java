package com.hostaldeluxe.api.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;

/** Reserva de una habitación con adelanto. Se quita solo a mano; al llegar el cliente se convierte en estadía. */
@Entity
@Table(name = "reservations")
@Getter
@Setter
@NoArgsConstructor
public class Reservation {
    public enum Status { ACTIVE, CONVERTED, CANCELLED }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false)
    @JoinColumn(name = "room_id")
    private Room room;

    @Column(nullable = false)
    private String customerName;

    private String dni;
    private String phone;

    /** Fecha y hora en que llegará el cliente (la estadía empieza ahí). */
    @Column(nullable = false)
    private Instant arrivalAt;

    private BigDecimal advanceAmount = BigDecimal.ZERO;

    @Enumerated(EnumType.STRING)
    private PaymentMethod paymentMethod;

    @Enumerated(EnumType.STRING)
    @Column(name = "payment_method2")
    private PaymentMethod paymentMethod2;

    @Column(name = "amount2")
    private BigDecimal amount2;

    @Enumerated(EnumType.STRING)
    private Status status = Status.ACTIVE;

    private String notes;

    @Column(name = "stay_id")
    private Long stayId;

    private String cancelReason;
    private Instant cancelledAt;

    @Column(name = "cancelled_by")
    private Long cancelledBy;

    /** Forma en que se devolvió el adelanto (null = no se devolvió). */
    @Enumerated(EnumType.STRING)
    private PaymentMethod refundMethod;

    @Column(name = "created_by")
    private Long createdBy;

    private Instant createdAt = Instant.now();

    @Transient
    private String createdByName;

    @Transient
    private String cancelledByName;

    public boolean refunded() {
        return status == Status.CANCELLED && refundMethod != null && advanceAmount.signum() > 0;
    }
}
