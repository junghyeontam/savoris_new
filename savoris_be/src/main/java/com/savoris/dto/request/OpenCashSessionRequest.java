package com.savoris.dto.request;

import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Min;

import java.math.BigDecimal;

public record OpenCashSessionRequest(
    @Min(0) @Digits(integer = 12, fraction = 0, message = "Tiền đầu ca phải là số nguyên VND") BigDecimal openingCash
) {
}
