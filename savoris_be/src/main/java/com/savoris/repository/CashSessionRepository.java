package com.savoris.repository;

import com.savoris.entity.CashSessionEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

public interface CashSessionRepository extends JpaRepository<CashSessionEntity, Integer> {

    Optional<CashSessionEntity> findFirstByCashierIdAndClosedAtIsNullOrderByOpenedAtDesc(Integer cashierId);

    Optional<CashSessionEntity> findFirstByBranchIdAndClosedAtIsNullOrderByOpenedAtDesc(Integer branchId);

    List<CashSessionEntity> findByBranchIdAndOpenedAtAfterOrderByOpenedAtDesc(Integer branchId, LocalDateTime since);

    List<CashSessionEntity> findByOpenedAtAfterOrderByOpenedAtDesc(LocalDateTime since);

    boolean existsByBranchIdAndOpenedAtAfter(Integer branchId, LocalDateTime since);

    boolean existsByBranchIdAndClosedAtIsNull(Integer branchId);
}
