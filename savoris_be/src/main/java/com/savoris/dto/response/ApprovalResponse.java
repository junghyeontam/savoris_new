package com.savoris.dto.response;

import com.savoris.constant.ApprovalStatus;
import com.savoris.constant.ApprovalType;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** One approval request with what it is about and who asked / decided, ready to show */
public record ApprovalResponse(
    Integer id, Integer branchId, ApprovalType type, ApprovalStatus status,
    Integer orderId, String orderCode, String tableName,
    Integer orderItemId, String itemName, Integer quantity,
    Integer paymentId, BigDecimal discountPercent, BigDecimal amount,
    String reason,
    Integer requestedBy, String requestedByName, String requestedByRole, LocalDateTime requestedAt,
    Integer decidedBy, String decidedByName, LocalDateTime decidedAt, String decisionNote,
    /** When the approved action was carried out or failed, and what happened */
    LocalDateTime executedAt, String executionResult, Integer refundId
) {
}
