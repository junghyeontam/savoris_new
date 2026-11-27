package com.savoris.dto.response;

import com.savoris.entity.SupplierPaymentEntity;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public record SupplierPaymentResponse(
    Integer id,
    Integer purchaseOrderId,
    Integer supplierId,
    Integer branchId,
    BigDecimal amount,
    String method,
    String reference,
    String note,
    Integer paidBy,
    LocalDateTime paidAt
) {
    public static SupplierPaymentResponse from(SupplierPaymentEntity p) {
        return new SupplierPaymentResponse(
            p.getId(), p.getPurchaseOrderId(), p.getSupplierId(), p.getBranchId(),
            p.getAmount(), p.getMethod(), p.getReference(), p.getNote(), p.getPaidBy(), p.getPaidAt()
        );
    }
}
