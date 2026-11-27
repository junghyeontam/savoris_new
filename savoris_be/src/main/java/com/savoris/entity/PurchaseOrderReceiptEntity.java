package com.savoris.entity;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "purchase_order_receipts")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PurchaseOrderReceiptEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "purchase_order_id", nullable = false)
    private Integer purchaseOrderId;

    @Column(name = "branch_id", nullable = false)
    private Integer branchId;

    @Column(name = "total_received_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal totalReceivedAmount = BigDecimal.ZERO;

    @Column(length = 500)
    private String note;

    @Column(name = "received_by", nullable = false)
    private Integer receivedBy;

    @Column(name = "received_at", nullable = false)
    private LocalDateTime receivedAt;
}
