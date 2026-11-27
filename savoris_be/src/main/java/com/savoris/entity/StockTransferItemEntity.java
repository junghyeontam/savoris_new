package com.savoris.entity;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDate;

@Entity
@Table(name = "stock_transfer_items", uniqueConstraints = @UniqueConstraint(columnNames = {"stock_transfer_id", "ingredient_id"}))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class StockTransferItemEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "stock_transfer_id", nullable = false)
    private Integer stockTransferId;

    @Column(name = "ingredient_id", nullable = false)
    private Integer ingredientId;

    @Column(name = "requested_quantity", nullable = false, precision = 12, scale = 3)
    private BigDecimal requestedQuantity;

    @Column(name = "dispatched_quantity", precision = 12, scale = 3)
    private BigDecimal dispatchedQuantity;

    @Column(name = "received_quantity", precision = 12, scale = 3)
    private BigDecimal receivedQuantity;

    @Column(name = "unit_cost_snapshot", precision = 14, scale = 2)
    private BigDecimal unitCostSnapshot;

    @Column(name = "expiry_date")
    private LocalDate expiryDate;
}
