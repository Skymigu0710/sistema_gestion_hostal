package com.hostaldeluxe.api.repo;

import com.hostaldeluxe.api.domain.Reservation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.time.Instant;
import java.util.List;

public interface ReservationRepository extends JpaRepository<Reservation, Long> {
    List<Reservation> findByStatusOrderByArrivalAtAsc(Reservation.Status status);

    List<Reservation> findByRoom_IdAndStatus(Long roomId, Reservation.Status status);

    /** Reservas con dinero movido en el rango: adelanto (created_at) o devolución (cancelled_at). */
    @Query("select r from Reservation r where (r.createdAt >= ?1 and r.createdAt < ?2) or (r.cancelledAt >= ?1 and r.cancelledAt < ?2)")
    List<Reservation> findMoneyBetween(Instant from, Instant to);

    @Query("select r from Reservation r where r.status <> com.hostaldeluxe.api.domain.Reservation.Status.ACTIVE and r.createdAt >= ?1 order by r.createdAt desc")
    List<Reservation> findClosedSince(Instant from);
}
