package com.savoris.dto.request;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

public record RecordSupplierPaymentRequest(
    @NotNull(message = "Amount is required") @DecimalMin(value = "1", message = "Amount must be positive") BigDecimal amount,
    String method,
    String reference,
    String note
) {}
