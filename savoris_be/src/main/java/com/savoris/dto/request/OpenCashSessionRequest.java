package com.savoris.dto.request;

import jakarta.validation.constraints.Min;

import java.math.BigDecimal;

public record OpenCashSessionRequest(@Min(0) BigDecimal openingCash) {
}
