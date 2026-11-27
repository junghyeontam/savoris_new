package com.savoris.repository;

import com.savoris.entity.BranchClosureEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.List;

public interface BranchClosureRepository extends JpaRepository<BranchClosureEntity, Integer> {

    boolean existsByBranchIdAndClosureDate(Integer branchId, LocalDate date);

    List<BranchClosureEntity> findByBranchIdAndClosureDateGreaterThanEqualOrderByClosureDate(Integer branchId, LocalDate from);
}
