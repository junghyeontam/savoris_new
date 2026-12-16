package com.savoris.repository;

import com.savoris.constant.StockMovementType;
import com.savoris.entity.StockMovementEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.List;

@Repository
public interface StockMovementRepository extends JpaRepository<StockMovementEntity, Integer> {
    List<StockMovementEntity> findByOrderId(Integer orderId);

    List<StockMovementEntity> findTop100ByBranchIdOrderByCreatedAtDescIdDesc(Integer branchId);

    List<StockMovementEntity> findTop100ByBranchIdAndIngredientIdOrderByCreatedAtDescIdDesc(Integer branchId, Integer ingredientId);

    List<StockMovementEntity> findTop100ByOrderByCreatedAtDescIdDesc();

    List<StockMovementEntity> findTop100ByIngredientIdOrderByCreatedAtDescIdDesc(Integer ingredientId);

    @Query("select m from StockMovementEntity m where m.type = :type and m.createdAt >= :from and m.createdAt < :to "
        + "and (:branchId is null or m.branchId = :branchId)")
    List<StockMovementEntity> findByTypeInRange(@Param("branchId") Integer branchId,
                                                @Param("type") StockMovementType type,
                                                @Param("from") LocalDateTime from,
                                                @Param("to") LocalDateTime to);
}
