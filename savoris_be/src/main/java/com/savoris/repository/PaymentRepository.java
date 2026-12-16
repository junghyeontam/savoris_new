package com.savoris.repository;

import com.savoris.constant.PaymentStatus;
import com.savoris.entity.PaymentEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

@Repository
public interface PaymentRepository extends JpaRepository<PaymentEntity, Integer> {
    Optional<PaymentEntity> findByOrderId(Integer orderId);
    List<PaymentEntity> findByOrderIdIn(java.util.Collection<Integer> orderIds);
    List<PaymentEntity> findByStatus(PaymentStatus status);
    boolean existsByOrderIdAndStatus(Integer orderId, PaymentStatus status);
    boolean existsByReferenceCode(String referenceCode);

    @Query("select p.orderId from PaymentEntity p where p.orderId in :orderIds and p.status = com.savoris.constant.PaymentStatus.PAID")
    List<Integer> findPaidOrderIds(@Param("orderIds") java.util.Collection<Integer> orderIds);

    // Cash actually kept per branch since a point in time. Rows of [branchId, amount]
    @Query("select o.branchId, sum(p.amount) from PaymentEntity p join OrderEntity o on o.id = p.orderId "
        + "where p.status = com.savoris.constant.PaymentStatus.PAID and p.paidAt >= :since group by o.branchId")
    List<Object[]> sumPaidSinceGroupByBranch(@Param("since") LocalDateTime since);

    // Payments taken in a time window, with their order: rows of [PaymentEntity, OrderEntity]. branchId null = whole chain
    @Query("select p, o from PaymentEntity p join OrderEntity o on o.id = p.orderId "
        + "where (:branchId is null or o.branchId = :branchId) and p.paidAt >= :from and p.paidAt < :to order by p.paidAt desc")
    List<Object[]> findWithOrdersPaidBetween(@Param("branchId") Integer branchId, @Param("from") LocalDateTime from,
                                             @Param("to") LocalDateTime to);

    // Refunds made in a time window (counted on the day of the refund): rows of [PaymentEntity, OrderEntity]
    @Query("select p, o from PaymentEntity p join OrderEntity o on o.id = p.orderId "
        + "where (:branchId is null or o.branchId = :branchId) and p.status = com.savoris.constant.PaymentStatus.REFUNDED "
        + "and p.refundedAt >= :from and p.refundedAt < :to")
    List<Object[]> findWithOrdersRefundedBetween(@Param("branchId") Integer branchId, @Param("from") LocalDateTime from,
                                                 @Param("to") LocalDateTime to);

    // What one cashier took since a point in time at the session's branch
    @Query("select p from PaymentEntity p join OrderEntity o on o.id = p.orderId "
        + "where p.receivedBy = :cashierId and o.branchId = :branchId and p.paidAt >= :since")
    List<PaymentEntity> findByReceivedByAndBranchIdAndPaidAtGreaterThanEqual(@Param("cashierId") Integer cashierId,
                                                                               @Param("branchId") Integer branchId,
                                                                               @Param("since") LocalDateTime since);
}
