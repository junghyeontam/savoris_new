package com.savoris.repository;

import com.savoris.entity.BranchOpeningHourEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface BranchOpeningHourRepository extends JpaRepository<BranchOpeningHourEntity, Integer> {

    List<BranchOpeningHourEntity> findByBranchIdOrderByDayOfWeekAscOpenTimeAsc(Integer branchId);

    boolean existsByBranchId(Integer branchId);

    @Modifying(flushAutomatically = true)
    @Query("delete from BranchOpeningHourEntity h where h.branchId = :branchId")
    void deleteByBranch(@Param("branchId") Integer branchId);
}
