package com.savoris.repository;

import com.savoris.entity.AuditLogEntity;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;

public interface AuditLogRepository extends JpaRepository<AuditLogEntity, Integer> {

    @Query("SELECT a FROM AuditLogEntity a WHERE "
        + "(:branchId IS NULL OR a.branchId = :branchId) AND "
        + "(:action IS NULL OR a.action = :action) AND "
        + "(:entityType IS NULL OR a.entityType = :entityType) AND "
        + "(cast(:from as timestamp) IS NULL OR a.createdAt >= :from) AND "
        + "(cast(:to as timestamp) IS NULL OR a.createdAt < :to) "
        + "ORDER BY a.createdAt DESC, a.id DESC")
    Page<AuditLogEntity> search(
        @Param("branchId") Integer branchId,
        @Param("action") String action,
        @Param("entityType") String entityType,
        @Param("from") LocalDateTime from,
        @Param("to") LocalDateTime to,
        Pageable pageable
    );
}
