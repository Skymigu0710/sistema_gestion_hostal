package com.hostaldeluxe.api.repo;

import com.hostaldeluxe.api.domain.StayPayment;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;

public interface StayPaymentRepository extends JpaRepository<StayPayment, Long> {
    List<StayPayment> findByStayIdOrderById(Long stayId);

    List<StayPayment> findByStayIdIn(Collection<Long> stayIds);

    List<StayPayment> findByCreatedAtGreaterThanEqualAndCreatedAtLessThan(java.time.Instant from, java.time.Instant to);
}
