package com.savoris.entity;

import com.savoris.constant.PaymentMethod;
import com.savoris.constant.RefundStatus;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** Money given back on a payment. The payment itself is never edited; refunds never add up past its amount. */
@Entity
@Table(name = "refunds")
@Getter
@Setter
@NoArgsConstructor
public class RefundEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "payment_id", nullable = false)
    private Integer paymentId;

    @Column(name = "order_id", nullable = false)
    private Integer orderId;

    @Column(name = "branch_id", nullable = false)
    private Integer branchId;

    @Column(nullable = false, precision = 12, scale = 0)
    private BigDecimal amount;

    /** Refunds go back the way the money came in */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private PaymentMethod method;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private RefundStatus status;

    @Column(nullable = false, length = 500)
    private String reason;

    @Column(name = "approval_request_id")
    private Integer approvalRequestId;

    @Column(name = "requested_by")
    private Integer requestedBy;

    @Column(name = "requested_at", nullable = false)
    private LocalDateTime requestedAt;

    @Column(name = "decided_by")
    private Integer decidedBy;

    @Column(name = "decided_at")
    private LocalDateTime decidedAt;

    @Column(name = "refunded_by")
    private Integer refundedBy;

    @Column(name = "refunded_at")
    private LocalDateTime refundedAt;

    @Column(name = "external_reference", length = 100)
    private String externalReference;

    @Column(name = "failure_reason", length = 500)
    private String failureReason;

    @Column(name = "cash_session_id")
    private Integer cashSessionId;
}
