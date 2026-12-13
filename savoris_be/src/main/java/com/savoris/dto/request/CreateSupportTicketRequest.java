package com.savoris.dto.request;

import com.savoris.constant.VietnamesePhone;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateSupportTicketRequest(
    @NotBlank(message = "Họ tên là bắt buộc") @Size(max = 100) String customerName,
    @NotBlank(message = "Số điện thoại là bắt buộc")
    @VietnamesePhone String customerPhone,
    Integer branchId,
    @NotBlank(message = "Nội dung cần hỗ trợ là bắt buộc") @Size(max = 2000) String issue,
    @Size(max = 4000) String conversationContext
) {
}
