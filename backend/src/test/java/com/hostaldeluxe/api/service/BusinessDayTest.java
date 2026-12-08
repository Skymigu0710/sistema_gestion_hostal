package com.hostaldeluxe.api.service;

import com.hostaldeluxe.api.config.AppProperties;
import org.junit.jupiter.api.Test;

import java.time.*;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** El día de operación va de 07:30 a 07:30 del día siguiente. */
class BusinessDayTest {
    private static final ZoneId LIMA = ZoneId.of("America/Lima");
    private static final LocalTime START = LocalTime.of(7, 30);
    private final ShiftService shifts = new ShiftService(null, null, null,
            new AppProperties("America/Lima", null, null, false, null, null, null));

    private Instant at(int day, int hour, int minute) {
        return ZonedDateTime.of(2025, 3, day, hour, minute, 0, 0, LIMA).toInstant();
    }

    @Test
    void morningAfterStartBelongsToSameDay() {
        assertEquals(LocalDate.of(2025, 3, 10), shifts.businessDate(at(10, 7, 30), START));
        assertEquals(LocalDate.of(2025, 3, 10), shifts.businessDate(at(10, 23, 59), START));
    }

    @Test
    void earlyMorningBelongsToPreviousDay() {
        assertEquals(LocalDate.of(2025, 3, 10), shifts.businessDate(at(11, 2, 0), START));
        assertEquals(LocalDate.of(2025, 3, 10), shifts.businessDate(at(11, 7, 29), START));
    }

    @Test
    void dayStartsAtShiftStart() {
        assertEquals(at(10, 7, 30), shifts.dayStartAt(LocalDate.of(2025, 3, 10), START));
    }
}
