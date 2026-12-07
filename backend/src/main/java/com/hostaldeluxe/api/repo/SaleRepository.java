package com.hostaldeluxe.api.repo;

import com.hostaldeluxe.api.domain.*;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.time.Instant;
import java.util.*;

public interface SaleRepository extends JpaRepository<Sale, Long> {
    List<Sale> findByStayId(Long stayId);
    List<Sale> findByStayIdIn(java.util.Collection<Long> stayIds);
    List<Sale> findByCreatedAtGreaterThanEqualAndCreatedAtLessThanOrderByCreatedAtDesc(Instant from, Instant to);
}

