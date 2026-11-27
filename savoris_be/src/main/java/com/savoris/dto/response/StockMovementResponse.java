package com.savoris.dto.response;

import com.savoris.entity.IngredientEntity;
import com.savoris.entity.StockMovementEntity;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public record StockMovementResponse(
    Integer id,
    Integer branchId,
    Integer ingredientId,
    String ingredientName,
    String unit,
    String type,
    BigDecimal quantity,
    BigDecimal unitCost,
    Integer purchaseOrderId,
    Integer orderId,
    Integer relatedBranchId,
    String note,
    Integer createdBy,
    LocalDateTime createdAt
) {
    public static StockMovementResponse from(StockMovementEntity m, IngredientEntity ingredient) {
        return new StockMovementResponse(
            m.getId(), m.getBranchId(), m.getIngredientId(),
            ingredient != null ? ingredient.getName() : null,
            ingredient != null ? ingredient.getUnit() : null,
            m.getType() != null ? m.getType().name() : null,
            m.getQuantity(), m.getUnitCost(),
            m.getPurchaseOrderId(), m.getOrderId(), m.getRelatedBranchId(),
            m.getNote(), m.getCreatedBy(), m.getCreatedAt()
        );
    }
}
