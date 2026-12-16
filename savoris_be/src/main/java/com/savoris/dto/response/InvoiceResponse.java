package com.savoris.dto.response;

import com.savoris.constant.OrderType;
import com.savoris.constant.PaymentMethod;
import com.savoris.constant.PaymentStatus;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/** A paid bill as the till and the accountant see it */
public record InvoiceResponse(
    Integer paymentId, Integer orderId, String orderCode, Integer branchId, String branchCode,
    OrderType orderType, String tableName,
    BigDecimal subtotal, BigDecimal discount, BigDecimal vatAmount, BigDecimal amount,
    PaymentMethod method, PaymentStatus status, String referenceCode,
    Integer cashierId, String cashierName, LocalDateTime paidAt,
    LocalDateTime refundedAt, String refundedByName,
    /** Refunded so far (partial refunds included); the payment itself keeps its amount */
    BigDecimal refundedAmount,
    /** Refunds requested, approved or being sent back that are not done yet */
    BigDecimal refundPendingAmount,
    List<PaymentResponse.TenderLine> tenders
) {
}
