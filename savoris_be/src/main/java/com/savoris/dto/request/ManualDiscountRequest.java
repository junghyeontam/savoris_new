package com.savoris.dto.request;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

/** A manual discount on the whole bill, in percent; above the branch threshold it waits for the manager */
public record ManualDiscountRequest(
    @NotNull @DecimalMin("0") @DecimalMax("100") BigDecimal percent,
    @NotBlank(message = "Reason is required") @Size(max = 255) String reason
) {
}
