package com.savoris.repository;

import com.savoris.entity.StockTransferItemEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface StockTransferItemRepository extends JpaRepository<StockTransferItemEntity, Integer> {
    List<StockTransferItemEntity> findByStockTransferIdOrderByIdAsc(Integer stockTransferId);
}
