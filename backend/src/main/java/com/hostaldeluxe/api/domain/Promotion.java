package com.hostaldeluxe.api.domain;

import jakarta.persistence.*;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.LocalDate;

@Entity
@Table(name = "promotions")
@Getter
@Setter
@NoArgsConstructor
public class Promotion {
    public enum DiscountType { PERCENT, AMOUNT }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @NotBlank
    private String name;

    private String description;

    @NotNull
    @Enumerated(EnumType.STRING)
    private DiscountType discountType;

    @NotNull
    @DecimalMin("0.00")
    private BigDecimal discountValue;

    /** Si es null aplica a todos los tipos de habitación. */
    @Column(name = "room_type_id")
    private Long roomTypeId;

    private LocalDate validFrom;
    private LocalDate validTo;

    private boolean active = true;
}
