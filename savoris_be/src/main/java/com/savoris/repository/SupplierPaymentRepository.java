package com.savoris.repository;

import com.savoris.entity.SupplierPaymentEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface SupplierPaymentRepository extends JpaRepository<SupplierPaymentEntity, Integer> {
    List<SupplierPaymentEntity> findByPurchaseOrderIdOrderByPaidAtDescIdDesc(Integer purchaseOrderId);
}
