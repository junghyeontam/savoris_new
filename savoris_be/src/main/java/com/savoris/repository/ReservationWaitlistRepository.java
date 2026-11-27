package com.savoris.repository;

import com.savoris.constant.WaitlistStatus;
import com.savoris.entity.ReservationWaitlistEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

@Repository
public interface ReservationWaitlistRepository extends JpaRepository<ReservationWaitlistEntity, Integer> {
    List<ReservationWaitlistEntity> findByBranchIdAndStatusInOrderByCreatedAtAscIdAsc(Integer branchId, Collection<WaitlistStatus> statuses);
    List<ReservationWaitlistEntity> findByBranchIdOrderByCreatedAtDescIdDesc(Integer branchId);
}
