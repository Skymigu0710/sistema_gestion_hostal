package com.hostaldeluxe.api.service;

import com.hostaldeluxe.api.domain.Setting;
import com.hostaldeluxe.api.repo.SettingRepository;
import com.hostaldeluxe.api.web.ApiException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

@Service
public class SettingService {
    public static final String EXTRA_HOUR = "extra_hour_price";
    public static final String EXTRA_HALF_HOUR = "extra_half_hour_price";
    public static final String PARKING_CAR = "parking_car_spaces";
    public static final String PARKING_MOTO = "parking_moto_spaces";
    private static final Set<String> ALLOWED = Set.of(EXTRA_HOUR, EXTRA_HALF_HOUR, PARKING_CAR, PARKING_MOTO);

    private final SettingRepository repo;

    public SettingService(SettingRepository repo) {
        this.repo = repo;
    }

    public BigDecimal decimal(String key, BigDecimal fallback) {
        return repo.findById(key).map(s -> new BigDecimal(s.getValue())).orElse(fallback);
    }

    public Map<String, BigDecimal> all() {
        Map<String, BigDecimal> m = new LinkedHashMap<>();
        m.put(EXTRA_HOUR, decimal(EXTRA_HOUR, new BigDecimal("10")));
        m.put(EXTRA_HALF_HOUR, decimal(EXTRA_HALF_HOUR, new BigDecimal("5")));
        m.put(PARKING_CAR, decimal(PARKING_CAR, BigDecimal.ZERO));
        m.put(PARKING_MOTO, decimal(PARKING_MOTO, BigDecimal.ZERO));
        return m;
    }

    @Transactional
    public Map<String, BigDecimal> update(Map<String, BigDecimal> values) {
        values.forEach((k, v) -> {
            if (!ALLOWED.contains(k)) {
                throw ApiException.badRequest("Configuración desconocida: " + k);
            }
            if (v == null || v.signum() < 0) {
                throw ApiException.badRequest("Monto inválido para " + k);
            }
            Setting s = repo.findById(k).orElseGet(() -> {
                Setting n = new Setting();
                n.setKey(k);
                return n;
            });
            s.setValue(v.toPlainString());
            repo.save(s);
        });
        return all();
    }
}
