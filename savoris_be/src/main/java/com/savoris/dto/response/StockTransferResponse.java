package com.savoris.dto.response;

import com.savoris.constant.StockTransferStatus;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.IngredientEntity;
import com.savoris.entity.StockTransferEntity;
import com.savoris.entity.StockTransferItemEntity;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

public record StockTransferResponse(
    Integer id,
    String code,
    Integer fromBranchId,
    String fromBranchName,
    Integer toBranchId,
    String toBranchName,
    StockTransferStatus status,
    String note,
    Integer requestedBy,
    LocalDateTime requestedAt,
    Integer approvedBy,
    LocalDateTime approvedAt,
    Integer dispatchedBy,
    LocalDateTime dispatchedAt,
    Integer receivedBy,
    LocalDateTime receivedAt,
    List<Item> items
) {
    public record Item(
        Integer id,
        Integer ingredientId,
        String ingredientName,
        String unit,
        BigDecimal requestedQuantity,
        BigDecimal dispatchedQuantity,
        BigDecimal receivedQuantity,
        BigDecimal unitCostSnapshot,
        LocalDate expiryDate
    ) {}

    public static StockTransferResponse from(StockTransferEntity t, List<StockTransferItemEntity> items,
                                             Map<Integer, BranchEntity> branches,
                                             Map<Integer, IngredientEntity> ingredients) {
        BranchEntity from = branches.get(t.getFromBranchId());
        BranchEntity to = branches.get(t.getToBranchId());
        List<Item> lines = items.stream().map(i -> {
            IngredientEntity ing = ingredients.get(i.getIngredientId());
            return new Item(
                i.getId(), i.getIngredientId(),
                ing != null ? ing.getName() : null,
                ing != null ? ing.getUnit() : null,
                i.getRequestedQuantity(), i.getDispatchedQuantity(), i.getReceivedQuantity(),
                i.getUnitCostSnapshot(), i.getExpiryDate()
            );
        }).toList();
        return new StockTransferResponse(
            t.getId(), t.getCode(),
            t.getFromBranchId(), from != null ? from.getName() : null,
            t.getToBranchId(), to != null ? to.getName() : null,
            t.getStatus(), t.getNote(),
            t.getRequestedBy(), t.getRequestedAt(),
            t.getApprovedBy(), t.getApprovedAt(),
            t.getDispatchedBy(), t.getDispatchedAt(),
            t.getReceivedBy(), t.getReceivedAt(),
            lines
        );
    }
}
