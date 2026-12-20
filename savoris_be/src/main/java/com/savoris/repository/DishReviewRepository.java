package com.savoris.repository;

import com.savoris.entity.DishReviewEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface DishReviewRepository extends JpaRepository<DishReviewEntity, Integer> {

    Optional<DishReviewEntity> findByMenuItemIdAndCustomerId(Integer menuItemId, Integer customerId);

    List<DishReviewEntity> findByMenuItemIdAndHiddenFalseOrderByUpdatedAtDesc(Integer menuItemId);

    List<DishReviewEntity> findAllByOrderByCreatedAtDesc();

    List<DishReviewEntity> findByCustomerIdOrderByUpdatedAtDesc(Integer customerId);

    boolean existsByCustomerId(Integer customerId);

    /** Rows of [menuItemId, reviewCount, averageRating] across all visible reviews */
    @Query("select r.menuItemId, count(r), avg(r.rating) from DishReviewEntity r where r.hidden = false group by r.menuItemId")
    List<Object[]> summarizeVisibleByDish();

    @Query("select count(i) > 0 from OrderItemEntity i join OrderEntity o on o.id = i.orderId "
        + "where o.customerId = :customerId and i.menuItemId = :menuItemId "
        + "and o.status = com.savoris.constant.OrderStatus.COMPLETED "
        + "and i.status <> com.savoris.constant.OrderItemStatus.CANCELLED")
    boolean hasCompletedPurchase(@Param("customerId") Integer customerId, @Param("menuItemId") Integer menuItemId);

    @Query("select distinct i.menuItemId from OrderItemEntity i join OrderEntity o on o.id = i.orderId "
        + "where o.customerId = :customerId "
        + "and o.status = com.savoris.constant.OrderStatus.COMPLETED "
        + "and i.status <> com.savoris.constant.OrderItemStatus.CANCELLED")
    List<Integer> findPurchasedMenuItemIds(@Param("customerId") Integer customerId);
}
