package com.hostaldeluxe.api.domain;

import com.fasterxml.jackson.annotation.JsonBackReference;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.LocalTime;

/** Una tarifa de un tipo de habitación: por horas (monto y horas) o por noche (monto y hora de salida). */
@Entity
@Table(name = "room_rates")
@Getter
@Setter
@NoArgsConstructor
public class RoomRate {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonBackReference
    @ManyToOne(optional = false)
    @JoinColumn(name = "room_type_id")
    private RoomType roomType;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private RoomType.BillingMode mode;

    @Column(nullable = false)
    private BigDecimal price;

    /** Solo tarifas por horas. */
    private Integer hours;

    /** Solo tarifas por noche: hora fija de salida. */
    private LocalTime checkoutTime;

    private boolean active = true;

    public String label() {
        if (mode == RoomType.BillingMode.NIGHT) {
            return "Noche";
        }
        return hours + (hours != null && hours == 1 ? " hora" : " horas");
    }
}
