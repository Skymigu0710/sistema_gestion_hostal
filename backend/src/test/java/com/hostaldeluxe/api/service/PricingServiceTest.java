package com.hostaldeluxe.api.service;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.assertEquals;

class PricingServiceTest {
    private static final BigDecimal HOUR = new BigDecimal("10");
    private static final BigDecimal HALF = new BigDecimal("5");

    private BigDecimal calc(long minutes) {
        return PricingService.compute(minutes, HOUR, HALF);
    }

    @Test
    void noExtraWhenNotLate() {
        assertEquals(0, calc(0).compareTo(BigDecimal.ZERO));
        assertEquals(0, calc(-10).compareTo(BigDecimal.ZERO));
    }

    @Test
    void chargesHalfHourBlocks() {
        assertEquals(0, calc(1).compareTo(new BigDecimal("5")));
        assertEquals(0, calc(30).compareTo(new BigDecimal("5")));
        assertEquals(0, calc(31).compareTo(new BigDecimal("10")));
        assertEquals(0, calc(60).compareTo(new BigDecimal("10")));
        assertEquals(0, calc(70).compareTo(new BigDecimal("15")));
        assertEquals(0, calc(120).compareTo(new BigDecimal("20")));
    }
}
