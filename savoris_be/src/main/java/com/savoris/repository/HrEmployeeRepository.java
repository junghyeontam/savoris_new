package com.savoris.repository;

import com.savoris.entity.HrEmployeeEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface HrEmployeeRepository extends JpaRepository<HrEmployeeEntity, Integer> {

    List<HrEmployeeEntity> findByBranchIdOrderByStatusAscCodeAsc(Integer branchId);

    List<HrEmployeeEntity> findAllByOrderByBranchIdAscStatusAscCodeAsc();

    Optional<HrEmployeeEntity> findByCodeIgnoreCase(String code);

    Optional<HrEmployeeEntity> findByPhone(String phone);

    boolean existsByCodeIgnoreCase(String code);

    boolean existsByPhone(String phone);

    boolean existsByPhoneAndIdNot(String phone, Integer id);
}
