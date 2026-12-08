package com.hostaldeluxe.api.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(name = "stays")
@Getter
@Setter
@NoArgsConstructor
public class Stay {
    public enum Status { ACTIVE, CLOSED, CANCELLED }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false)
    @JoinColumn(name = "room_id")
    private Room room;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private RoomType.BillingMode billingMode = RoomType.BillingMode.HOURLY;

    /** Tarifa personalizada (monto u horas distintos a la lista). Solo para identificarla visualmente. */
    private boolean special;

    /** Nombre de la tarifa aplicada (p. ej. "2 horas", "Noche"). */
    private String rateName;

    @Column(nullable = false, length = 8)
    private String dni;

    @Column(nullable = false)
    private String customerName;

    @Column(nullable = false)
    private Instant checkIn;

    @Column(nullable = false)
    private Instant expectedCheckOut;

    private Instant checkOut;

    private BigDecimal baseAmount = BigDecimal.ZERO;
    private BigDecimal discountAmount = BigDecimal.ZERO;
    private String promotionName;

    @Column(name = "promotion_id")
    private Long promotionId;

    /** Lo realmente pagado al ingresar por la habitación (no cambia si luego cambia el monto). */
    private BigDecimal entryPaidAmount = BigDecimal.ZERO;

    /** Adelanto cobrado en la reserva (si la estadía nació de una reserva). */
    private BigDecimal advanceAmount = BigDecimal.ZERO;

    @Column(name = "reservation_id")
    private Long reservationId;
    private BigDecimal extraAmount = BigDecimal.ZERO;
    private BigDecimal productsAmount = BigDecimal.ZERO;
    private BigDecimal totalAmount = BigDecimal.ZERO;

    /** Lo ya pagado: habitación al ingresar más los cargos pagados en el momento. */
    private BigDecimal paidAmount = BigDecimal.ZERO;

    /** Forma de pago del monto de la habitación (se cobra al ingresar). */
    @Enumerated(EnumType.STRING)
    private PaymentMethod entryPaymentMethod;

    /** Pago del ingreso en dos partes: segunda forma de pago y su monto (la primera es el resto). */
    @Enumerated(EnumType.STRING)
    @Column(name = "entry_payment_method2")
    private PaymentMethod entryPaymentMethod2;

    @Column(name = "entry_amount2")
    private BigDecimal entryAmount2;

    public enum Parking { CAR, MOTO }

    /** Cochera (gratis): tipo de vehículo y nota para identificarlo (color, placa). */
    @Enumerated(EnumType.STRING)
    private Parking parking;

    private String parkingNote;

    /** Forma de pago de lo cobrado al salir (tiempo extra y productos). */
    @Enumerated(EnumType.STRING)
    private PaymentMethod paymentMethod;

    @Enumerated(EnumType.STRING)
    private Status status = Status.ACTIVE;

    @ManyToOne
    @JoinColumn(name = "shift_id")
    private Shift shift;

    @Column(name = "created_by")
    private Long createdBy;

    @Column(name = "closed_by")
    private Long closedBy;

    private String notes;

    /** Motivo de la cancelación (solo estadías canceladas). */
    private String cancelReason;
    private Instant cancelledAt;

    @Column(name = "cancelled_by")
    private Long cancelledBy;

    /** Número de la habitación de la que se cambió, si hubo cambio. */
    private String previousRoom;

    private Instant createdAt = Instant.now();

    // Nombres de quien registró / cobró la salida / canceló (solo para mostrar, no se guardan)
    @Transient
    private String createdByName;
    @Transient
    private String closedByName;
    @Transient
    private String cancelledByName;

    public BigDecimal currentTotal() {
        return baseAmount.subtract(discountAmount).add(extraAmount).add(productsAmount);
    }

    /** Monto de la habitación cobrado al ingresar (cero en estadías antiguas sin ese dato). */
    public BigDecimal paidAtEntry() {
        BigDecimal entry = entryPaymentMethod == null ? BigDecimal.ZERO : entryPaidAmount;
        return entry.add(advanceAmount == null ? BigDecimal.ZERO : advanceAmount);
    }

    /** Lo que falta cobrar. */
    public BigDecimal amountDue() {
        return currentTotal().subtract(paidAmount);
    }
}