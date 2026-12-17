package com.savoris.repository;

import com.savoris.constant.WaitlistStatus;
import com.savoris.entity.ReservationWaitlistEntity;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Repository
public interface ReservationWaitlistRepository extends JpaRepository<ReservationWaitlistEntity, Integer> {
    List<ReservationWaitlistEntity> findByBranchIdAndStatusInOrderByCreatedAtAscIdAsc(Integer branchId, Collection<WaitlistStatus> statuses);
    List<ReservationWaitlistEntity> findByBranchIdOrderByCreatedAtDescIdDesc(Integer branchId);
    List<ReservationWaitlistEntity> findByStatusInAndCreatedAtBefore(Collection<WaitlistStatus> statuses, java.time.LocalDateTime cutoff);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select w from ReservationWaitlistEntity w where w.id = :id")
    Optional<ReservationWaitlistEntity> findByIdForUpdate(@Param("id") Integer id);
}
