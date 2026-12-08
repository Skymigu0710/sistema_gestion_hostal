package com.hostaldeluxe.api.repo;

import com.hostaldeluxe.api.domain.RecordEdit;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface RecordEditRepository extends JpaRepository<RecordEdit, Long> {
    List<RecordEdit> findByStayIdOrderByAtDesc(Long stayId);

    List<RecordEdit> findBySaleIdOrderByAtDesc(Long saleId);
}