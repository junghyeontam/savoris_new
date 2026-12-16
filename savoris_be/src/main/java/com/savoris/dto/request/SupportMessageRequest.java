package com.savoris.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record SupportMessageRequest(
    @NotBlank(message = "Tin nhắn trống") @Size(max = 2000) String body,
    Integer branchId
) {
    public SupportMessageRequest(String body) {
        this(body, null);
    }
}
