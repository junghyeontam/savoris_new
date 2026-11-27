package com.savoris.dto.request;

import jakarta.validation.constraints.NotNull;

public record MoveTableRequest(@NotNull(message = "Target table is required") Integer tableId) {
}
