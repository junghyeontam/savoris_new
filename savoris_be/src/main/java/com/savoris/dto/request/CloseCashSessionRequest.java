package com.savoris.dto.request;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

public record CloseCashSessionRequest(@Min(0) BigDecimal countedCash, @Size(max = 500) String note) {
}
