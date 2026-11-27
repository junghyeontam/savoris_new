package com.savoris.entity;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** A cashier's shift at the till: opened with a float, closed with the totals by payment method and a cash count */
@Entity
@Table(name = "cash_sessions")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CashSessionEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "branch_id", nullable = false)
    private Integer branchId;

    @Column(name = "cashier_id", nullable = false)
    private Integer cashierId;

    @Column(name = "opened_at", nullable = false)
    private LocalDateTime openedAt;

    @Builder.Default
    @Column(name = "opening_cash", nullable = false, precision = 12, scale = 0)
    private BigDecimal openingCash = BigDecimal.ZERO;

    @Column(name = "closed_at")
    private LocalDateTime closedAt;

    @Column(name = "invoice_count")
    private Integer invoiceCount;

    @Column(name = "total_cash", precision = 12, scale = 0)
    private BigDecimal totalCash;

    @Column(name = "total_card", precision = 12, scale = 0)
    private BigDecimal totalCard;

    @Column(name = "total_transfer", precision = 12, scale = 0)
    private BigDecimal totalTransfer;

    @Column(name = "total_other", precision = 12, scale = 0)
    private BigDecimal totalOther;

    /** Cash handed back to guests for approved refunds during the session */
    @Column(name = "total_refunded_cash", precision = 12, scale = 0)
    private BigDecimal totalRefundedCash;

    @Column(name = "expected_cash", precision = 12, scale = 0)
    private BigDecimal expectedCash;

    @Column(name = "counted_cash", precision = 12, scale = 0)
    private BigDecimal countedCash;

    @Column(length = 500)
    private String note;
}
