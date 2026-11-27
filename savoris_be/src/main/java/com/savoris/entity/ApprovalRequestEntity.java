package com.savoris.entity;

import com.savoris.constant.ApprovalStatus;
import com.savoris.constant.ApprovalType;
import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * Something a waiter or cashier may not do alone (void a dish the kitchen has, a discount above the threshold,
 * a refund) and that waits for the branch manager.
 */
@Entity
@EntityListeners(com.savoris.live.LiveEntityListener.class)
@Table(name = "approval_requests")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ApprovalRequestEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "branch_id", nullable = false)
    private Integer branchId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private ApprovalType type;

    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private ApprovalStatus status = ApprovalStatus.PENDING;

    @Column(name = "order_id")
    private Integer orderId;

    @Column(name = "order_item_id")
    private Integer orderItemId;

    @Column(name = "payment_id")
    private Integer paymentId;

    @Column(name = "discount_percent", precision = 5, scale = 2)
    private BigDecimal discountPercent;

    @Column(precision = 12, scale = 0)
    private BigDecimal amount;

    @Column(nullable = false, length = 500)
    private String reason;

    @Column(name = "item_previous_status", length = 20)
    private String itemPreviousStatus;

    @Column(name = "requested_by", nullable = false)
    private Integer requestedBy;

    @Column(name = "requested_at", nullable = false)
    private LocalDateTime requestedAt;

    @Column(name = "decided_by")
    private Integer decidedBy;

    @Column(name = "decided_at")
    private LocalDateTime decidedAt;

    @Column(name = "decision_note", length = 500)
    private String decisionNote;

    /** When the approved action was carried out (EXECUTED) or found impossible (FAILED) */
    @Column(name = "executed_at")
    private LocalDateTime executedAt;

    /** What the execution did, or why it failed */
    @Column(name = "execution_result", length = 500)
    private String executionResult;

    @Column(name = "refund_id")
    private Integer refundId;

    // Reserved for delegated approvals: the manager this decision was made for
    @Column(name = "decided_on_behalf_of")
    private Integer decidedOnBehalfOf;
}
