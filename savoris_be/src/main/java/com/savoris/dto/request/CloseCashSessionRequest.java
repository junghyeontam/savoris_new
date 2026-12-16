package com.savoris.dto.request;

import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

public record CloseCashSessionRequest(
    @Min(0) @Digits(integer = 12, fraction = 0, message = "Tiền kiểm đếm phải là số nguyên VND") BigDecimal countedCash,
    @Size(max = 500) String note
) {
}
