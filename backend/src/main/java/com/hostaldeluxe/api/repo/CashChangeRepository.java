package com.hostaldeluxe.api.repo;

import com.hostaldeluxe.api.domain.CashChange;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.Collection;
import java.util.List;

public interface CashChangeRepository extends JpaRepository<CashChange, Long> {
    List<CashChange> findByCreatedAtGreaterThanEqualAndCreatedAtLessThan(Instant from, Instant to);

    List<CashChange> findByStayIdIn(Collection<Long> stayIds);

    List<CashChange> findBySaleIdIn(Collection<Long> saleIds);

    List<CashChange> findByReservationIdIn(Collection<Long> reservationIds);
}