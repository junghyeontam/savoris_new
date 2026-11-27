package com.savoris.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;
import java.util.List;

public record CreateStockTransferRequest(
    @NotNull(message = "Source branch ID is required") Integer fromBranchId,
    @NotNull(message = "Destination branch ID is required") Integer toBranchId,
    String note,
    @NotEmpty(message = "At least one item is required") @Valid List<Item> items
) {
    public record Item(
        @NotNull(message = "Ingredient ID is required") Integer ingredientId,
        @NotNull(message = "Quantity is required") @DecimalMin(value = "0.001", message = "Quantity must be positive") BigDecimal quantity
    ) {}
}
