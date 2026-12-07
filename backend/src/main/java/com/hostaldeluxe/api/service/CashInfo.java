package com.hostaldeluxe.api.service;

import com.hostaldeluxe.api.domain.PaymentMethod;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

/** Datos de un pago en efectivo: cuánto entregó el cliente y con qué se da el vuelto. */
public record CashInfo(@NotNull @DecimalMin("0.00") BigDecimal received, PaymentMethod changeMethod) {}