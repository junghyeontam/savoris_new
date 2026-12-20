package com.savoris.repository;

import com.savoris.constant.OrderItemStatus;
import com.savoris.entity.OrderItemEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;

@Repository
public interface OrderItemRepository extends JpaRepository<OrderItemEntity, Integer> {
    // Always in the order the dishes were taken, so a bill never reshuffles after one line changes
    @Query("select i from OrderItemEntity i where i.orderId = :orderId order by i.id")
    List<OrderItemEntity> findByOrderId(@Param("orderId") Integer orderId);

    @Query("select i from OrderItemEntity i where i.orderId in :orderIds order by i.id")
    List<OrderItemEntity> findByOrderIdIn(@Param("orderIds") Collection<Integer> orderIds);

    @Query("select i from OrderItemEntity i join OrderEntity o on o.id = i.orderId "
        + "where o.branchId = :branchId and i.status in :statuses and o.status = com.savoris.constant.OrderStatus.OPEN"
        + " and i.needsKitchen = true order by i.orderedAt, i.id")
    List<OrderItemEntity> findKitchenQueue(@Param("branchId") Integer branchId,
                                           @Param("statuses") Collection<OrderItemStatus> statuses);

    @Query("select i from OrderItemEntity i join OrderEntity o on o.id = i.orderId "
        + "where o.branchId = :branchId and i.status in :statuses and o.status = com.savoris.constant.OrderStatus.OPEN"
        + " and i.needsKitchen = true and i.station = :station order by i.orderedAt, i.id")
    List<OrderItemEntity> findStationQueue(@Param("branchId") Integer branchId,
                                           @Param("statuses") Collection<OrderItemStatus> statuses,
                                           @Param("station") com.savoris.constant.KitchenStation station);

    @Query("select i from OrderItemEntity i join OrderEntity o on o.id = i.orderId "
        + "where o.branchId = :branchId and i.status = com.savoris.constant.OrderItemStatus.CANCELLED "
        + "and o.status in (com.savoris.constant.OrderStatus.OPEN, com.savoris.constant.OrderStatus.CANCELLED) "
        + "and i.needsKitchen = true and i.updatedAt >= :since order by i.updatedAt desc, i.id desc")
    List<OrderItemEntity> findRecentCancelledKitchenItems(@Param("branchId") Integer branchId,
                                                          @Param("since") LocalDateTime since);

    @Query("select i from OrderItemEntity i join OrderEntity o on o.id = i.orderId "
        + "where o.branchId = :branchId and i.status = com.savoris.constant.OrderItemStatus.CANCELLED "
        + "and o.status in (com.savoris.constant.OrderStatus.OPEN, com.savoris.constant.OrderStatus.CANCELLED) "
        + "and i.needsKitchen = true and i.station = :station and i.updatedAt >= :since order by i.updatedAt desc, i.id desc")
    List<OrderItemEntity> findRecentCancelledStationItems(@Param("branchId") Integer branchId,
                                                          @Param("station") com.savoris.constant.KitchenStation station,
                                                          @Param("since") LocalDateTime since);

    // Compare-and-set: only one caller can move an item out of a given status
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("update OrderItemEntity i set i.status = :to, i.updatedAt = :now where i.id = :id and i.status = :from")
    int transition(@Param("id") Integer id, @Param("from") OrderItemStatus from,
                   @Param("to") OrderItemStatus to, @Param("now") LocalDateTime now);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("update OrderItemEntity i set i.status = com.savoris.constant.OrderItemStatus.CANCELLED, i.updatedAt = :now "
        + "where i.orderId = :orderId and i.status in :statuses")
    int cancelByOrderId(@Param("orderId") Integer orderId, @Param("statuses") Collection<OrderItemStatus> statuses,
                        @Param("now") LocalDateTime now);

    // Paid web takeaway joins the kitchen queue at the moment it was paid, not when it was ordered
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("update OrderItemEntity i set i.orderedAt = :now where i.orderId = :orderId")
    int requeue(@Param("orderId") Integer orderId, @Param("now") LocalDateTime now);

    long countByOrderIdAndStatusIn(Integer orderId, Collection<OrderItemStatus> statuses);

    // Portions waiting or cooking in one branch
    @Query("select coalesce(sum(i.quantity), 0) from OrderItemEntity i join OrderEntity o on o.id = i.orderId "
        + "where o.branchId = :branchId and i.status in :statuses and o.status = com.savoris.constant.OrderStatus.OPEN"
        + " and i.needsKitchen = true")
    long sumQuantityByBranchAndStatus(@Param("branchId") Integer branchId,
                                      @Param("statuses") Collection<OrderItemStatus> statuses);

    // Portions the kitchen of one branch finished since a point in time, and when the first of them was finished.
    // One row of [quantity, firstReadyAt]
    @Query("select coalesce(sum(i.quantity), 0), min(i.readyAt) from OrderItemEntity i join OrderEntity o on o.id = i.orderId "
        + "where o.branchId = :branchId and i.readyAt >= :since and i.needsKitchen = true")
    List<Object[]> readyStatsSince(@Param("branchId") Integer branchId, @Param("since") LocalDateTime since);

    // Same two metrics for every branch at once. Rows of [branchId, status, quantity]
    @Query("select o.branchId, i.status, sum(i.quantity) from OrderItemEntity i join OrderEntity o on o.id = i.orderId "
        + "where i.status in :statuses and o.status = com.savoris.constant.OrderStatus.OPEN"
        + " and i.needsKitchen = true group by o.branchId, i.status")
    List<Object[]> sumQuantityByStatusGroupByBranch(@Param("statuses") Collection<OrderItemStatus> statuses);

    // Rows of [branchId, quantity, firstReadyAt]
    @Query("select o.branchId, sum(i.quantity), min(i.readyAt) from OrderItemEntity i join OrderEntity o on o.id = i.orderId "
        + "where i.readyAt >= :since and i.needsKitchen = true group by o.branchId")
    List<Object[]> readyStatsSinceGroupByBranch(@Param("since") LocalDateTime since);

    // The longest-waiting dish not started yet, per branch: rows of [branchId, oldest orderedAt]
    @Query("select o.branchId, min(i.orderedAt) from OrderItemEntity i join OrderEntity o on o.id = i.orderId "
        + "where i.status = com.savoris.constant.OrderItemStatus.PENDING and i.needsKitchen = true "
        + "and o.status = com.savoris.constant.OrderStatus.OPEN group by o.branchId")
    List<Object[]> oldestPendingByBranch();

    // Order lines placed since a time, per branch: rows of [branchId, count]
    @Query("select o.branchId, count(o) from OrderEntity o where o.openedAt >= :since group by o.branchId")
    List<Object[]> countOrdersSinceGroupByBranch(@Param("since") java.time.LocalDateTime since);
}
