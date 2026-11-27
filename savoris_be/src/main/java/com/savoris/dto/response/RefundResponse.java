package com.savoris.dto.response;

import com.savoris.entity.RefundEntity;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public record RefundResponse(
    Integer id, Integer paymentId, Integer orderId, Integer branchId, BigDecimal amount, String method, String status,
    String reason, Integer approvalRequestId, Integer requestedBy, LocalDateTime requestedAt, Integer decidedBy,
    LocalDateTime decidedAt, Integer refundedBy, LocalDateTime refundedAt, String externalReference, String failureReason
) {
    public static RefundResponse from(RefundEntity r) {
        return new RefundResponse(r.getId(), r.getPaymentId(), r.getOrderId(), r.getBranchId(), r.getAmount(),
            r.getMethod().name(), r.getStatus().name(), r.getReason(), r.getApprovalRequestId(), r.getRequestedBy(),
            r.getRequestedAt(), r.getDecidedBy(), r.getDecidedAt(), r.getRefundedBy(), r.getRefundedAt(),
            r.getExternalReference(), r.getFailureReason());
    }
}
