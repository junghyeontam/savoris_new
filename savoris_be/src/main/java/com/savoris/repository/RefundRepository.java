package com.savoris.repository;

import com.savoris.entity.RefundEntity;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

public interface RefundRepository extends JpaRepository<RefundEntity, Integer> {

    List<RefundEntity> findByPaymentIdOrderByIdAsc(Integer paymentId);

    List<RefundEntity> findByPaymentIdIn(java.util.Collection<Integer> paymentIds);

    List<RefundEntity> findByOrderIdInAndStatus(java.util.Collection<Integer> orderIds,
                                                com.savoris.constant.RefundStatus status);

    List<RefundEntity> findByOrderIdAndStatus(Integer orderId, com.savoris.constant.RefundStatus status);

    /** Amount already refunded or on its way back (requested, approved, processing, refunded) */
    @Query("select coalesce(sum(r.amount), 0) from RefundEntity r where r.paymentId = :paymentId and r.status in "
        + "(com.savoris.constant.RefundStatus.REQUESTED, com.savoris.constant.RefundStatus.APPROVED, "
        + "com.savoris.constant.RefundStatus.PROCESSING, com.savoris.constant.RefundStatus.REFUNDED)")
    BigDecimal heldAmount(@Param("paymentId") Integer paymentId);

    @Query("select coalesce(sum(r.amount), 0) from RefundEntity r where r.paymentId = :paymentId "
        + "and r.method = :method and r.status in "
        + "(com.savoris.constant.RefundStatus.REQUESTED, com.savoris.constant.RefundStatus.APPROVED, "
        + "com.savoris.constant.RefundStatus.PROCESSING, com.savoris.constant.RefundStatus.REFUNDED)")
    BigDecimal sumHeldByPaymentIdAndMethod(@Param("paymentId") Integer paymentId,
                                           @Param("method") com.savoris.constant.PaymentMethod method);

    @Query("select coalesce(sum(r.amount), 0) from RefundEntity r where r.paymentId = :paymentId "
        + "and r.status = com.savoris.constant.RefundStatus.REFUNDED")
    BigDecimal refundedAmount(@Param("paymentId") Integer paymentId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from RefundEntity r where r.id = :id")
    Optional<RefundEntity> findByIdForUpdate(@Param("id") Integer id);

    /** Refunds paid out in a time window: rows of [RefundEntity, OrderEntity]; branchId null = whole chain */
    @Query("select r, o from RefundEntity r join OrderEntity o on o.id = r.orderId "
        + "where (:branchId is null or r.branchId = :branchId) and r.status = com.savoris.constant.RefundStatus.REFUNDED "
        + "and r.refundedAt >= :from and r.refundedAt < :to")
    List<Object[]> findRefundedBetween(@Param("branchId") Integer branchId, @Param("from") LocalDateTime from,
                                       @Param("to") LocalDateTime to);

    @Query("select coalesce(sum(r.amount), 0) from RefundEntity r where r.cashSessionId = :sessionId "
        + "and r.method = com.savoris.constant.PaymentMethod.CASH and r.status = com.savoris.constant.RefundStatus.REFUNDED")
    BigDecimal cashRefundedForSession(@Param("sessionId") Integer sessionId);

    /** Legacy fallback for cash refunds without cashSessionId inside one branch & cashier shift window */
    @Query("select coalesce(sum(r.amount), 0) from RefundEntity r where r.cashSessionId is null and r.requestedBy = :staffId "
        + "and r.branchId = :branchId and r.method = com.savoris.constant.PaymentMethod.CASH "
        + "and r.status = com.savoris.constant.RefundStatus.REFUNDED "
        + "and r.refundedAt >= :since and r.refundedAt < :until")
    BigDecimal cashRefundedFromTill(@Param("staffId") Integer staffId, @Param("branchId") Integer branchId,
                                    @Param("since") LocalDateTime since, @Param("until") LocalDateTime until);
}
