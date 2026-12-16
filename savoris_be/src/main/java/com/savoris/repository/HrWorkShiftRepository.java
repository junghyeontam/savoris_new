package com.savoris.repository;

import com.savoris.entity.HrWorkShiftEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface HrWorkShiftRepository extends JpaRepository<HrWorkShiftEntity, Integer> {

    List<HrWorkShiftEntity> findByBranchIdOrderByActiveDescStartTimeAscIdAsc(Integer branchId);

    List<HrWorkShiftEntity> findAllByOrderByBranchIdAscActiveDescStartTimeAscIdAsc();

    boolean existsByBranchIdAndNameIgnoreCase(Integer branchId, String name);

    boolean existsByBranchIdAndNameIgnoreCaseAndIdNot(Integer branchId, String name, Integer id);
}
