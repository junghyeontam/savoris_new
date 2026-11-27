package com.savoris.repository;

import com.savoris.entity.ReservationStatusHistoryEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface ReservationStatusHistoryRepository extends JpaRepository<ReservationStatusHistoryEntity, Integer> {
    List<ReservationStatusHistoryEntity> findByReservationIdOrderByIdAsc(Integer reservationId);
}
