package com.hostaldeluxe.api.repo;

import com.hostaldeluxe.api.domain.CashPickup;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface CashPickupRepository extends JpaRepository<CashPickup, Long> {
    /** Último recojo hasta un momento dado (inclusive). */
    Optional<CashPickup> findFirstByAtLessThanEqualOrderByAtDescIdDesc(Instant t);

    List<CashPickup> findByAtGreaterThanEqualAndAtLessThanOrderByAt(Instant from, Instant to);
}