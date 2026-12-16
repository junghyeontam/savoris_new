package com.savoris.repository;

import com.savoris.entity.HrAttendancePeriodEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface HrAttendancePeriodRepository extends JpaRepository<HrAttendancePeriodEntity, Integer> {

    Optional<HrAttendancePeriodEntity> findByBranchIdAndYearMonth(Integer branchId, String yearMonth);

    List<HrAttendancePeriodEntity> findByYearMonthOrderByBranchIdAsc(String yearMonth);

    List<HrAttendancePeriodEntity> findByBranchIdOrderByYearMonthDesc(Integer branchId);
}
