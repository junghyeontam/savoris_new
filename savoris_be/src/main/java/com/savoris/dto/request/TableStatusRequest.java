package com.savoris.dto.request;

import com.savoris.constant.TableStatus;
import jakarta.validation.constraints.NotNull;

public record TableStatusRequest(@NotNull TableStatus status) {
}
