package com.savoris.repository;

import com.savoris.entity.PurchaseOrderReceiptEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface PurchaseOrderReceiptRepository extends JpaRepository<PurchaseOrderReceiptEntity, Integer> {
    List<PurchaseOrderReceiptEntity> findByPurchaseOrderIdOrderByReceivedAtDescIdDesc(Integer purchaseOrderId);
}
