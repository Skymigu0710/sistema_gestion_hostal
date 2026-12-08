package com.hostaldeluxe.api.domain;

import com.fasterxml.jackson.annotation.JsonManagedReference;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "sales")
@Getter
@Setter
@NoArgsConstructor
public class Sale {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Null cuando es una venta suelta (sin habitación). */
    @Column(name = "stay_id")
    private Long stayId;

    @ManyToOne
    @JoinColumn(name = "shift_id")
    private Shift shift;

    @Column(name = "created_by")
    private Long createdBy;

    @Enumerated(EnumType.STRING)
    private PaymentMethod paymentMethod;

    /** Pago en dos partes: segunda forma de pago y su monto (la primera es el resto). */
    @Enumerated(EnumType.STRING)
    @Column(name = "payment_method2")
    private PaymentMethod paymentMethod2;

    @Column(name = "amount2")
    private BigDecimal amount2;

    private BigDecimal total = BigDecimal.ZERO;

    private Instant createdAt = Instant.now();

    @JsonManagedReference
    @OneToMany(mappedBy = "sale", cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.EAGER)
    private List<SaleItem> items = new ArrayList<>();
}
