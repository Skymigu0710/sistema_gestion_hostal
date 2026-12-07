package com.hostaldeluxe.api.service;

import org.junit.jupiter.api.Test;

import java.time.*;

import static org.junit.jupiter.api.Assertions.assertEquals;

class NightCheckoutTest {
    private static final ZoneId LIMA = ZoneId.of("America/Lima");
    private static final LocalTime NOON = LocalTime.NOON;

    private Instant at(int day, int hour, int minute) {
        return ZonedDateTime.of(2025, 3, day, hour, minute, 0, 0, LIMA).toInstant();
    }

    @Test
    void eveningCheckInLeavesNextNoon() {
        assertEquals(at(11, 12, 0), StayService.nextCheckout(at(10, 22, 30), NOON, LIMA));
    }

    @Test
    void afternoonCheckInLeavesNextNoon() {
        assertEquals(at(11, 12, 0), StayService.nextCheckout(at(10, 12, 0), NOON, LIMA));
    }

    @Test
    void earlyMorningCheckInLeavesSameDayNoon() {
        assertEquals(at(10, 12, 0), StayService.nextCheckout(at(10, 2, 15), NOON, LIMA));
    }
}
