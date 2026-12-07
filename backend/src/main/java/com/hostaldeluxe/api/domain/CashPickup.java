package com.hostaldeluxe.api.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;

/** Recojo de caja: se retira el efectivo y se deja un monto como sencillo. */
@Entity
@Table(name = "cash_pickups")
@Getter
@Setter
@NoArgsConstructor
public class CashPickup {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private Instant at = Instant.now();

    /** Efectivo que había en caja antes de recoger. */
    private BigDecimal balanceBefore;

    /** Sencillo que se dejó: nueva caja desde este momento. */
    private BigDecimal leftAmount;

    private String note;

    @Column(name = "created_by")
    private Long createdBy;

    /** Monto retirado (negativo si se agregó dinero a la caja). */
    public BigDecimal collected() {
        return balanceBefore.subtract(leftAmount);
    }
}