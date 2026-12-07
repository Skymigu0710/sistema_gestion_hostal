package com.hostaldeluxe.api.repo;

import com.hostaldeluxe.api.domain.*;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.time.Instant;
import java.util.*;

public interface RoomRepository extends JpaRepository<Room, Long> {
    List<Room> findAllByOrderByNumber();
}

