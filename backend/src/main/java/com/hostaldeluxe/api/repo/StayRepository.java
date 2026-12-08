package com.hostaldeluxe.api.repo;

import com.hostaldeluxe.api.domain.*;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.time.Instant;
import java.util.*;

public interface StayRepository extends JpaRepository<Stay, Long> {

    List<Stay> findByStatusOrderByCheckInDesc(Stay.Status status);

    Optional<Stay> findFirstByRoomIdAndStatus(Long roomId, Stay.Status status);

    List<Stay> findByCheckInGreaterThanEqualAndCheckInLessThan(Instant from, Instant to);

    long countByStatusAndParking(Stay.Status status, Stay.Parking parking);

    List<Stay> findByStatusAndParkingIsNotNull(Stay.Status status);

    /** Estadías visibles para un turno: activas, o con ingreso/salida dentro de la ventana. */
    @Query("select s from Stay s where s.status = com.hostaldeluxe.api.domain.Stay.Status.ACTIVE "
            + "or (s.checkIn >= :from and s.checkIn < :to) "
            + "or (s.checkOut >= :from and s.checkOut < :to) order by s.checkIn desc")
    List<Stay> findVisible(@Param("from") Instant from, @Param("to") Instant to);

    @Query("select s from Stay s where (s.checkIn >= :from and s.checkIn < :to) "
            + "or (s.checkOut >= :from and s.checkOut < :to) order by s.checkIn desc")
    List<Stay> findInRange(@Param("from") Instant from, @Param("to") Instant to);

    @Query("select s from Stay s where s.status = com.hostaldeluxe.api.domain.Stay.Status.CLOSED "
            + "and s.checkOut >= :from and s.checkOut < :to")
    List<Stay> findClosedBetween(@Param("from") Instant from, @Param("to") Instant to);
}
