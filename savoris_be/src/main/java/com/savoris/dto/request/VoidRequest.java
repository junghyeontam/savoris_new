package com.savoris.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Asking the manager to take off a dish the kitchen already has: the reason is mandatory */
public record VoidRequest(@NotBlank(message = "Reason is required") @Size(max = 500) String reason) {
}
