package com.savoris.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record CreateSupportTicketRequest(
    @NotBlank(message = "Họ tên là bắt buộc") @Size(max = 100) String customerName,
    @NotBlank(message = "Số điện thoại là bắt buộc")
    @Pattern(regexp = "^\\+?[0-9 .()-]{8,20}$", message = "Số điện thoại không hợp lệ") String customerPhone,
    Integer branchId,
    @NotBlank(message = "Nội dung cần hỗ trợ là bắt buộc") @Size(max = 2000) String issue,
    @Size(max = 4000) String conversationContext
) {
}
