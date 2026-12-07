package com.hostaldeluxe.api.service;

import org.springframework.stereotype.Service;

import java.math.BigDecimal;

@Service
public class PricingService {
    private final SettingService settings;

    public PricingService(SettingService settings) {
        this.settings = settings;
    }

    /** Monto de tiempo extra con las tarifas configuradas (por defecto S/10 la hora, S/5 media hora). */
    public BigDecimal extraFor(long minutes) {
        return compute(minutes,
                settings.decimal(SettingService.EXTRA_HOUR, new BigDecimal("10")),
                settings.decimal(SettingService.EXTRA_HALF_HOUR, new BigDecimal("5")));
    }

    /** Cada fracción de 30 minutos (o parte) se cobra; 2 bloques = 1 hora. */
    static BigDecimal compute(long minutes, BigDecimal hourPrice, BigDecimal halfHourPrice) {
        if (minutes <= 0) {
            return BigDecimal.ZERO;
        }
        long blocks = (minutes + 29) / 30;
        return hourPrice.multiply(BigDecimal.valueOf(blocks / 2))
                .add(halfHourPrice.multiply(BigDecimal.valueOf(blocks % 2)));
    }
}
