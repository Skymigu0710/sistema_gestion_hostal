package com.hostaldeluxe.api.repo;

import com.hostaldeluxe.api.domain.WorkerSchedule;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.List;

public interface WorkerScheduleRepository extends JpaRepository<WorkerSchedule, Long> {
    List<WorkerSchedule> findByUserIdAndDateBetween(Long userId, LocalDate from, LocalDate to);

    List<WorkerSchedule> findByDateGreaterThanEqualOrderByDateAsc(LocalDate from);

    List<WorkerSchedule> findByUserIdAndDateGreaterThanEqualOrderByDateAsc(Long userId, LocalDate from);
}