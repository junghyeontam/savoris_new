package com.savoris.repository;

import com.savoris.constant.ApprovalStatus;
import com.savoris.constant.ApprovalType;
import com.savoris.entity.ApprovalRequestEntity;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

public interface ApprovalRequestRepository extends JpaRepository<ApprovalRequestEntity, Integer> {

    List<ApprovalRequestEntity> findByBranchIdAndStatusOrderByRequestedAtAsc(Integer branchId, ApprovalStatus status);

    List<ApprovalRequestEntity> findByBranchIdAndRequestedAtAfterOrderByRequestedAtDesc(Integer branchId, LocalDateTime since);

    List<ApprovalRequestEntity> findByStatusOrderByRequestedAtAsc(ApprovalStatus status);

    List<ApprovalRequestEntity> findByRequestedAtAfterOrderByRequestedAtDesc(LocalDateTime since);

    List<ApprovalRequestEntity> findByRequestedByAndRequestedAtAfterOrderByRequestedAtDesc(Integer staffId, LocalDateTime since);

    boolean existsByOrderItemIdAndStatus(Integer orderItemId, ApprovalStatus status);

    boolean existsByOrderIdAndTypeAndStatus(Integer orderId, ApprovalType type, ApprovalStatus status);

    boolean existsByPaymentIdAndStatus(Integer paymentId, ApprovalStatus status);

    long countByBranchIdAndStatus(Integer branchId, ApprovalStatus status);

    List<ApprovalRequestEntity> findByOrderIdInAndStatus(java.util.Collection<Integer> orderIds, ApprovalStatus status);

    // Two managers pressing approve at once: one decides, the other sees it already decided
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from ApprovalRequestEntity a where a.id = :id")
    Optional<ApprovalRequestEntity> findByIdForUpdate(@Param("id") Integer id);

    // [branchId, requesterId, type, count] since a time, for the "needs attention" alerts
    @Query("select a.branchId, a.requestedBy, a.type, count(a) from ApprovalRequestEntity a "
        + "where a.requestedAt >= :since group by a.branchId, a.requestedBy, a.type")
    List<Object[]> countSinceByBranchStaffType(@Param("since") LocalDateTime since);
}
