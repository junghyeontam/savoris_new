package com.savoris.repository;

import com.savoris.entity.AreaEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface AreaRepository extends JpaRepository<AreaEntity, Integer> {
    List<AreaEntity> findByBranchIdOrderByName(Integer branchId);

    boolean existsByBranchIdAndNameIgnoreCase(Integer branchId, String name);

    boolean existsByBranchIdAndNameIgnoreCaseAndIdNot(Integer branchId, String name, Integer id);
}
