package com.savoris.dto.request;

import jakarta.validation.constraints.NotBlank;

public record PromotionCodeRequest(@NotBlank(message = "Code is required") String code) {
}
