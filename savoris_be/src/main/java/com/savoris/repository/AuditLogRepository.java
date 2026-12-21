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
        + "(:actorStaffId IS NULL OR a.staffId = :actorStaffId) AND "
        + "(:action IS NULL OR "
        + "  (:action = 'CREATE' AND (a.action = 'CREATE' OR a.action LIKE '%\\_CREATED' ESCAPE '\\' OR a.action LIKE '%\\_ADDED' ESCAPE '\\' OR a.action LIKE '%\\_OPENED' ESCAPE '\\' OR a.action LIKE '%\\_RECORDED' ESCAPE '\\' OR a.action LIKE '%\\_REQUESTED' ESCAPE '\\' OR a.action LIKE '%\\_GENERATED' ESCAPE '\\' OR a.action LIKE '%\\_ASSIGNED' ESCAPE '\\' OR a.action LIKE '%\\_REPLIED' ESCAPE '\\' OR a.action LIKE '%\\_DIRECT_RECEIVED' ESCAPE '\\')) OR "
        + "  (:action = 'DELETE' AND (a.action = 'DELETE' OR a.action LIKE '%\\_DELETED' ESCAPE '\\' OR a.action LIKE '%\\_REMOVED' ESCAPE '\\' OR a.action LIKE '%\\_CANCELLED' ESCAPE '\\' OR a.action LIKE '%\\_REVOKED' ESCAPE '\\' OR a.action LIKE '%\\_VOIDED' ESCAPE '\\' OR a.action LIKE '%\\_EXPIRED' ESCAPE '\\' OR a.action LIKE '%\\_DEACTIVATED' ESCAPE '\\')) OR "
        + "  (:action = 'UPDATE' AND NOT (a.action = 'CREATE' OR a.action LIKE '%\\_CREATED' ESCAPE '\\' OR a.action LIKE '%\\_ADDED' ESCAPE '\\' OR a.action LIKE '%\\_OPENED' ESCAPE '\\' OR a.action LIKE '%\\_RECORDED' ESCAPE '\\' OR a.action LIKE '%\\_REQUESTED' ESCAPE '\\' OR a.action LIKE '%\\_GENERATED' ESCAPE '\\' OR a.action LIKE '%\\_ASSIGNED' ESCAPE '\\' OR a.action LIKE '%\\_REPLIED' ESCAPE '\\' OR a.action LIKE '%\\_DIRECT_RECEIVED' ESCAPE '\\' OR a.action = 'DELETE' OR a.action LIKE '%\\_DELETED' ESCAPE '\\' OR a.action LIKE '%\\_REMOVED' ESCAPE '\\' OR a.action LIKE '%\\_CANCELLED' ESCAPE '\\' OR a.action LIKE '%\\_REVOKED' ESCAPE '\\' OR a.action LIKE '%\\_VOIDED' ESCAPE '\\' OR a.action LIKE '%\\_EXPIRED' ESCAPE '\\' OR a.action LIKE '%\\_DEACTIVATED' ESCAPE '\\')) OR "
        + "  (:action NOT IN ('CREATE', 'UPDATE', 'DELETE') AND a.action = :action)"
        + ") AND "
        + "(:entityType IS NULL OR "
        + "  (:entityType = 'SENSITIVE_ALL' AND a.action NOT IN ('STAFF_LOGIN', 'STAFF_LOGOUT') AND ("
        + "    a.entityType IN ('STAFF', 'SETTING', 'MENU_ITEM', 'PROMOTION', 'HR_ATTENDANCE_PERIOD', 'HR_ATTENDANCE', 'HR_EMPLOYEE') OR "
        + "    (a.entityType = 'REFUND' AND a.action IN ('REFUND_APPROVED', 'REFUND_REJECTED'))"
        + "  )) OR "
        + "  (:entityType = 'SECURITY' AND a.action NOT IN ('STAFF_LOGIN', 'STAFF_LOGOUT') AND a.entityType = 'STAFF') OR "
        + "  (:entityType = 'REFUND' AND a.entityType = 'REFUND' AND a.action IN ('REFUND_APPROVED', 'REFUND_REJECTED')) OR "
        + "  (:entityType = 'PRICING_SETTINGS' AND a.entityType IN ('SETTING', 'MENU_ITEM', 'PROMOTION')) OR "
        + "  (:entityType = 'PAYROLL_HR' AND a.entityType IN ('HR_ATTENDANCE_PERIOD', 'HR_ATTENDANCE', 'HR_EMPLOYEE')) OR "
        + "  (:entityType NOT IN ('SENSITIVE_ALL', 'SECURITY', 'REFUND', 'PRICING_SETTINGS', 'PAYROLL_HR') AND a.entityType = :entityType)"
        + ") AND "
        + "(cast(:from as timestamp) IS NULL OR a.createdAt >= :from) AND "
        + "(cast(:to as timestamp) IS NULL OR a.createdAt < :to) "
        + "ORDER BY a.createdAt DESC, a.id DESC")
    Page<AuditLogEntity> search(
        @Param("branchId") Integer branchId,
        @Param("actorStaffId") Integer actorStaffId,
        @Param("action") String action,
        @Param("entityType") String entityType,
        @Param("from") LocalDateTime from,
        @Param("to") LocalDateTime to,
        Pageable pageable
    );

    default Page<AuditLogEntity> search(
        Integer branchId,
        String action,
        String entityType,
        LocalDateTime from,
        LocalDateTime to,
        Pageable pageable
    ) {
        return search(branchId, null, action, entityType, from, to, pageable);
    }
}
