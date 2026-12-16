package com.savoris.dto.request;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

public record RecordWasteRequest(
    @NotNull(message = "Ingredient ID is required") Integer ingredientId,
    @NotNull(message = "Quantity is required") @DecimalMin(value = "0.001", message = "Quantity must be positive") BigDecimal quantity,
    Integer batchId,
    @NotBlank(message = "Reason is required") @Size(max = 255) String reason
) {}
