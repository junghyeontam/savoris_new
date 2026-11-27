package com.savoris.dto.response;

import com.savoris.entity.IngredientEntity;
import com.savoris.entity.InventoryBatchEntity;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

public record InventoryBatchResponse(
    Integer id,
    Integer branchId,
    Integer ingredientId,
    String ingredientName,
    String unit,
    Integer purchaseOrderId,
    Integer stockTransferId,
    String batchCode,
    BigDecimal receivedQuantity,
    BigDecimal remainingQuantity,
    BigDecimal unitCost,
    LocalDate expiryDate,
    boolean expired,
    LocalDateTime receivedAt
) {
    public static InventoryBatchResponse from(InventoryBatchEntity b, IngredientEntity ingredient) {
        boolean expired = b.getExpiryDate() != null && b.getExpiryDate().isBefore(LocalDate.now());
        return new InventoryBatchResponse(
            b.getId(), b.getBranchId(), b.getIngredientId(),
            ingredient != null ? ingredient.getName() : null,
            ingredient != null ? ingredient.getUnit() : null,
            b.getPurchaseOrderId(), b.getStockTransferId(), b.getBatchCode(),
            b.getReceivedQuantity(), b.getRemainingQuantity(), b.getUnitCost(),
            b.getExpiryDate(), expired, b.getReceivedAt()
        );
    }
}
