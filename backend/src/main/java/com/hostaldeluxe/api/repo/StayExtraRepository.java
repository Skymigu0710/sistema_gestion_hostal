package com.hostaldeluxe.api.repo;

import com.hostaldeluxe.api.domain.StayExtra;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface StayExtraRepository extends JpaRepository<StayExtra, Long> {
    List<StayExtra> findByStayIdOrderById(Long stayId);

    List<StayExtra> findByStayIdIn(java.util.Collection<Long> stayIds);

    List<StayExtra> findByCreatedAtGreaterThanEqualAndCreatedAtLessThan(java.time.Instant from, java.time.Instant to);
}
