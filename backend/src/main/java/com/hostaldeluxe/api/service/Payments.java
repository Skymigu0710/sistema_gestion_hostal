package com.hostaldeluxe.api.service;

import com.hostaldeluxe.api.domain.PaymentMethod;
import com.hostaldeluxe.api.web.ApiException;

import java.math.BigDecimal;
import java.math.RoundingMode;

/** Pago en dos partes: la segunda forma de pago con su monto; la primera cubre el resto del total. */
public final class Payments {
    private Payments() {}

    public record Split(PaymentMethod method, BigDecimal amount) {}

    /** Valida la segunda parte (null = pago en una sola forma). */
    public static Split check(Split s, PaymentMethod main, BigDecimal total) {
        if (s == null || s.method() == null) {
            return null;
        }
        if (main == null) {
            throw ApiException.badRequest("Elige la primera forma de pago");
        }
        if (s.method() == main) {
            throw ApiException.badRequest("Las dos partes del pago deben tener formas de pago distintas");
        }
        if (s.amount() == null || s.amount().signum() <= 0 || s.amount().compareTo(total) >= 0) {
            throw ApiException.badRequest("La segunda parte del pago debe ser mayor a 0 y menor al total (S/ " + total + ")");
        }
        return new Split(s.method(), s.amount().setScale(2, RoundingMode.HALF_UP));
    }

    /** Cuánto del total se paga en efectivo (para calcular el vuelto). */
    public static BigDecimal cashPart(PaymentMethod main, Split s, BigDecimal total) {
        BigDecimal second = s == null ? BigDecimal.ZERO : s.amount();
        BigDecimal cash = BigDecimal.ZERO;
        if (main == PaymentMethod.CASH) cash = cash.add(total.subtract(second));
        if (s != null && s.method() == PaymentMethod.CASH) cash = cash.add(second);
        return cash;
    }
}