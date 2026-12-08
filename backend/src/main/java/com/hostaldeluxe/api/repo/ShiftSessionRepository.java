package com.hostaldeluxe.api.repo;

import com.hostaldeluxe.api.domain.ShiftSession;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.Optional;

public interface ShiftSessionRepository extends JpaRepository<ShiftSession, Long> {
    /** Turno abierto y vigente del trabajador. */
    Optional<ShiftSession> findFirstByUserIdAndClosedAtIsNullAndExpiresAtAfterOrderByOpenedAtDesc(Long userId, Instant now);

    java.util.List<ShiftSession> findByClosedAtIsNullAndExpiresAtAfter(Instant now);

    /** Turnos trabajados que se cruzan con un rango (para atribuir movimientos al turno que se trabajó). */
    java.util.List<ShiftSession> findByOpenedAtLessThanAndExpiresAtGreaterThan(Instant to, Instant from);

    /** Turnos trabajados de un turno que empezaron en un rango (para saber cuándo trabajó realmente ese turno). */
    java.util.List<ShiftSession> findByShift_IdAndOpenedAtGreaterThanEqualAndOpenedAtLessThan(Long shiftId, Instant from, Instant to);
}