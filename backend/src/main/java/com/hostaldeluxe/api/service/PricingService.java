package com.hostaldeluxe.api.service;

import com.hostaldeluxe.api.domain.ExtraItem;
import com.hostaldeluxe.api.repo.ExtraItemRepository;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.Optional;

@Service
public class PricingService {
    private final SettingService settings;
    private final ExtraItemRepository extraItems;

    public PricingService(SettingService settings, ExtraItemRepository extraItems) {
        this.settings = settings;
        this.extraItems = extraItems;
    }

    /**
     * Monto del tiempo excedido con los precios de los extras "+1 hora" (60 min) y "+30 minutos" (30 min)
     * del catálogo. Si no existen, usa las tarifas antiguas (S/10 la hora, S/5 media hora).
     */
    public BigDecimal extraFor(long minutes) {
        return compute(minutes,
                catalogPrice(60).orElseGet(() -> settings.decimal(SettingService.EXTRA_HOUR, new BigDecimal("10"))),
                catalogPrice(30).orElseGet(() -> settings.decimal(SettingService.EXTRA_HALF_HOUR, new BigDecimal("5"))));
    }

    private Optional<BigDecimal> catalogPrice(int minutes) {
        return extraItems.findAllByOrderByCategoryAscNameAsc().stream()
                .filter(i -> i.isActive() && i.getCategory() == ExtraItem.Category.HOURS && i.getMinutes() == minutes)
                .map(ExtraItem::getPrice).findFirst();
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