package com.hostaldeluxe.api.repo;

import com.hostaldeluxe.api.domain.ExtraItem;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface ExtraItemRepository extends JpaRepository<ExtraItem, Long> {
    List<ExtraItem> findAllByOrderByCategoryAscNameAsc();
}