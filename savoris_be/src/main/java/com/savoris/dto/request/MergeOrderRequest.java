package com.savoris.dto.request;

import jakarta.validation.constraints.NotNull;

/** Moves every dish of this order onto the target order (same branch), e.g. two tables pushed together */
public record MergeOrderRequest(@NotNull(message = "Target order is required") Integer targetOrderId) {
}
