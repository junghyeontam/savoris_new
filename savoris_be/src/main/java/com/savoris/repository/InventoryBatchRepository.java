package com.savoris.repository;

import com.savoris.entity.InventoryBatchEntity;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

@Repository
public interface InventoryBatchRepository extends JpaRepository<InventoryBatchEntity, Integer> {

    /** Active batches ordered FEFO (earliest expiry first, null expiry last, then oldest received) */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select b from InventoryBatchEntity b "
        + "where b.branchId = :branchId and b.ingredientId = :ingredientId and b.remainingQuantity > 0 "
        + "order by case when b.expiryDate is null then 1 else 0 end, b.expiryDate asc, b.receivedAt asc, b.id asc")
    List<InventoryBatchEntity> findAvailableFefoForUpdate(@Param("branchId") Integer branchId,
                                                          @Param("ingredientId") Integer ingredientId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select b from InventoryBatchEntity b where b.id = :id")
    Optional<InventoryBatchEntity> findByIdForUpdate(@Param("id") Integer id);

    @Query("select b from InventoryBatchEntity b where b.branchId = :branchId and b.remainingQuantity > 0 "
        + "order by case when b.expiryDate is null then 1 else 0 end, b.expiryDate asc, b.receivedAt asc")
    List<InventoryBatchEntity> findActiveByBranch(@Param("branchId") Integer branchId);

    @Query("select b from InventoryBatchEntity b where b.branchId = :branchId and b.remainingQuantity > 0 "
        + "and b.expiryDate is not null and b.expiryDate <= :cutoff "
        + "order by b.expiryDate asc, b.receivedAt asc")
    List<InventoryBatchEntity> findExpiringByBranch(@Param("branchId") Integer branchId,
                                                    @Param("cutoff") LocalDate cutoff);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select b from InventoryBatchEntity b "
        + "where b.branchId = :branchId and b.ingredientId = :ingredientId "
        + "and (b.expiryDate is null or b.expiryDate >= :today) "
        + "order by b.receivedAt desc, b.id desc")
    List<InventoryBatchEntity> findLatestNonExpiredForUpdate(@Param("branchId") Integer branchId,
                                                              @Param("ingredientId") Integer ingredientId,
                                                              @Param("today") LocalDate today);
}
