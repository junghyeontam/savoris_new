package com.savoris.repository;

import com.savoris.entity.StockTransferEntity;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface StockTransferRepository extends JpaRepository<StockTransferEntity, Integer> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select t from StockTransferEntity t where t.id = :id")
    Optional<StockTransferEntity> findByIdForUpdate(@Param("id") Integer id);

    List<StockTransferEntity> findAllByOrderByRequestedAtDescIdDesc();

    @Query("select t from StockTransferEntity t where t.fromBranchId = :branchId or t.toBranchId = :branchId "
        + "order by t.requestedAt desc, t.id desc")
    List<StockTransferEntity> findByBranchInvolved(@Param("branchId") Integer branchId);
}
