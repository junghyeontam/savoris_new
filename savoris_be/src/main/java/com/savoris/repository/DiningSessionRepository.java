package com.savoris.repository;

import com.savoris.constant.DiningSessionStatus;
import com.savoris.entity.DiningSessionEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface DiningSessionRepository extends JpaRepository<DiningSessionEntity, Integer> {

    /** The party currently at the table, if any (the unique index allows at most one) */
    @Query("select s from DiningSessionEntity s where s.tableId = :tableId and s.status <> com.savoris.constant.DiningSessionStatus.CLOSED")
    Optional<DiningSessionEntity> findActiveByTable(@Param("tableId") Integer tableId);

    @Query("select s from DiningSessionEntity s where s.branchId = :branchId and s.status <> com.savoris.constant.DiningSessionStatus.CLOSED order by s.openedAt")
    List<DiningSessionEntity> findActiveByBranch(@Param("branchId") Integer branchId);

    List<DiningSessionEntity> findByBranchIdAndStatusOrderByOpenedAtDesc(Integer branchId, DiningSessionStatus status);

    boolean existsByTableId(Integer tableId);
}
