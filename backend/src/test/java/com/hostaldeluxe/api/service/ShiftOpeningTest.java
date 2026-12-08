package com.hostaldeluxe.api.service;

import com.hostaldeluxe.api.config.AppProperties;
import com.hostaldeluxe.api.domain.Shift;
import org.junit.jupiter.api.Test;

import java.time.*;

import static org.junit.jupiter.api.Assertions.*;

/** Un turno se puede abrir desde 1 h antes de su horario y hasta 1 h después del fin. */
class ShiftOpeningTest {
    private static final ZoneId LIMA = ZoneId.of("America/Lima");
    private final ShiftService service = new ShiftService(null, null, null,
            new AppProperties("America/Lima", null, null, false, null, null, null));

    private Shift shift(int sh, int sm, int eh, int em) {
        Shift s = new Shift();
        s.setName("T");
        s.setStartTime(LocalTime.of(sh, sm));
        s.setEndTime(LocalTime.of(eh, em));
        return s;
    }

    private Instant at(int day, int hour, int minute) {
        return ZonedDateTime.of(2025, 3, day, hour, minute, 0, 0, LIMA).toInstant();
    }

    @Test
    void morningShiftOpensEarlyAndExtendsLate() {
        Shift manana = shift(7, 30, 16, 0);
        // 06:45 -> hasta 1 h antes (empieza 07:30 del mismo día); 06:00 ya es muy temprano
        assertEquals(at(10, 7, 30), service.occurrenceFor(manana, at(10, 6, 45)).orElseThrow().start());
        assertTrue(service.occurrenceFor(manana, at(10, 6, 0)).isEmpty());
        // 16:45 -> dentro de la hora de gracia (terminó 16:00)
        assertEquals(at(10, 16, 0), service.occurrenceFor(manana, at(10, 16, 45)).orElseThrow().end());
        // 17:00 en adelante -> fuera de rango (más tiempo solo si lo extiende el administrador)
        assertTrue(service.occurrenceFor(manana, at(10, 17, 0)).isEmpty());
        assertTrue(service.occurrenceFor(manana, at(10, 18, 30)).isEmpty());
        // 04:00 -> muy temprano
        assertTrue(service.occurrenceFor(manana, at(10, 4, 0)).isEmpty());
    }

    @Test
    void nightShiftCrossingMidnight() {
        Shift noche = shift(19, 30, 7, 30);
        // 02:00 -> dentro del turno que empezó ayer
        assertEquals(at(9, 19, 30), service.occurrenceFor(noche, at(10, 2, 0)).orElseThrow().start());
        // 08:00 -> hora de gracia del turno de anoche; 09:00 ya no
        assertEquals(at(10, 7, 30), service.occurrenceFor(noche, at(10, 8, 0)).orElseThrow().end());
        assertTrue(service.occurrenceFor(noche, at(10, 9, 0)).isEmpty());
        // 18:45 -> hasta 1 h antes del turno de hoy; 17:00 ya es muy temprano
        assertEquals(at(10, 19, 30), service.occurrenceFor(noche, at(10, 18, 45)).orElseThrow().start());
        assertTrue(service.occurrenceFor(noche, at(10, 17, 0)).isEmpty());
        // 12:00 -> fuera de rango
        assertTrue(service.occurrenceFor(noche, at(10, 12, 0)).isEmpty());
    }
}
