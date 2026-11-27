package com.savoris.repository;

import com.savoris.entity.PaymentTenderEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

@Repository
public interface PaymentTenderRepository extends JpaRepository<PaymentTenderEntity, Integer> {
    List<PaymentTenderEntity> findByPaymentIdOrderByIdAsc(Integer paymentId);
    List<PaymentTenderEntity> findByPaymentIdIn(Collection<Integer> paymentIds);
}
