package com.hostaldeluxe.api.domain;

import jakarta.persistence.*;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;

/** Extra configurable por el administrador. Los de categoría HOURS alargan la salida prevista. */
@Entity
@Table(name = "extra_items")
@Getter
@Setter
@NoArgsConstructor
public class ExtraItem {
    public enum Category { INCIDENT, HOURS, PERSON, OTHER }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @NotNull
    @Enumerated(EnumType.STRING)
    private Category category;

    @NotBlank
    private String name;

    @NotNull
    @DecimalMin("0.00")
    private BigDecimal price;

    /** Minutos que suma a la salida (solo categoría HOURS). */
    @Min(0)
    private int minutes;

    private boolean active = true;
}