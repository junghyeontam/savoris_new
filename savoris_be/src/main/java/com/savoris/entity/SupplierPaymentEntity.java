package com.savoris.entity;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "supplier_payments")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SupplierPaymentEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "purchase_order_id", nullable = false)
    private Integer purchaseOrderId;

    @Column(name = "supplier_id", nullable = false)
    private Integer supplierId;

    @Column(name = "branch_id", nullable = false)
    private Integer branchId;

    @Column(nullable = false, precision = 14, scale = 0)
    private BigDecimal amount;

    @Column(nullable = false, length = 20)
    private String method = "BANK_TRANSFER";

    @Column(length = 100)
    private String reference;

    @Column(length = 500)
    private String note;

    @Column(name = "paid_by", nullable = false)
    private Integer paidBy;

    @Column(name = "paid_at", nullable = false)
    private LocalDateTime paidAt;
}
