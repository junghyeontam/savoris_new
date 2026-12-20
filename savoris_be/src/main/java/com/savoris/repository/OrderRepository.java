package com.savoris.repository;

import com.savoris.constant.OrderStatus;
import com.savoris.constant.OrderType;
import com.savoris.entity.OrderEntity;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Repository
public interface OrderRepository extends JpaRepository<OrderEntity, Integer> {
    List<OrderEntity> findByBranchIdAndStatus(Integer branchId, OrderStatus status);
    List<OrderEntity> findByBranchIdAndStatusInOrderByIdAsc(Integer branchId, List<OrderStatus> statuses);
    Optional<OrderEntity> findByPublicToken(String publicToken);
    Optional<OrderEntity> findByBranchIdAndIdempotencyKey(Integer branchId, String idempotencyKey);

    Optional<OrderEntity> findByCode(String code);

    List<OrderEntity> findByBranchIdAndRefundDueAtIsNotNullAndRefundSettledAtIsNullOrderByIdAsc(Integer branchId);

    @Query("select o from OrderEntity o where o.status = com.savoris.constant.OrderStatus.AWAITING_PAYMENT "
        + "and o.publicToken is not null and o.transferClaimedAt is null and o.openedAt < :cutoff")
    List<OrderEntity> findExpiredWebTakeaways(@Param("cutoff") LocalDateTime cutoff);

    @Query("select o from OrderEntity o where o.status = com.savoris.constant.OrderStatus.OPEN "
        + "and o.takeawayStage = com.savoris.constant.TakeawayStage.HANDED_OVER "
        + "and o.handedOverAt is not null and o.handedOverAt < :cutoff")
    List<OrderEntity> findHandedOverTakeawaysBefore(@Param("cutoff") LocalDateTime cutoff);
    List<OrderEntity> findByBranchIdAndOpenedAtBetween(Integer branchId, LocalDateTime start, LocalDateTime end);
    List<OrderEntity> findByCustomerId(Integer customerId);
    boolean existsByCustomerId(Integer customerId);
    List<OrderEntity> findByCustomerIdAndBranchId(Integer customerId, Integer branchId);

    @Query("select o from OrderEntity o where o.customerId = :customerId or (:phone is not null and o.guestPhone = :phone) order by o.openedAt desc, o.id desc")
    List<OrderEntity> findForCustomer(@Param("customerId") Integer customerId, @Param("phone") String phone);

    @Query("select o from OrderEntity o where (:branchId is null or o.branchId = :branchId) "
        + "and (:type is null or o.type = :type) "
        + "and (:status is null or o.status = :status) "
        + "and o.openedAt >= :from and o.openedAt < :to "
        + "order by o.openedAt desc, o.id desc")
    List<OrderEntity> findManagedOrders(@Param("branchId") Integer branchId,
                                        @Param("type") OrderType type,
                                        @Param("status") OrderStatus status,
                                        @Param("from") LocalDateTime from,
                                        @Param("to") LocalDateTime to);

    boolean existsByTableIdAndStatus(Integer tableId, OrderStatus status);

    List<OrderEntity> findByDiningSessionIdAndStatus(Integer diningSessionId, OrderStatus status);

    List<OrderEntity> findByDiningSessionIdOrderByIdAsc(Integer diningSessionId);
    boolean existsByTableId(Integer tableId);
    Optional<OrderEntity> findFirstByTableIdAndStatusOrderByIdDesc(Integer tableId, OrderStatus status);

    // Rows of [branchId, orderCount]
    @Query("select o.branchId, count(o) from OrderEntity o where o.status = :status group by o.branchId")
    List<Object[]> countByStatusGroupByBranch(@Param("status") OrderStatus status);

    @Query("select o.branchId, count(o) from OrderEntity o where o.status in :statuses group by o.branchId")
    List<Object[]> countByStatusInGroupByBranch(@Param("statuses") Collection<OrderStatus> statuses);

    // Rows of [branchId, orderCount]
    @Query("select o.branchId, count(o) from OrderEntity o "
        + "where o.status = com.savoris.constant.OrderStatus.COMPLETED and o.closedAt >= :since group by o.branchId")
    List<Object[]> countCompletedSinceGroupByBranch(@Param("since") LocalDateTime since);

    // Locks the order row so pay / complete / cancel on the same order run one after another
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select o from OrderEntity o where o.id = :id")
    Optional<OrderEntity> findByIdForUpdate(@Param("id") Integer id);
}
