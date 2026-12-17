package com.savoris.service;

import com.savoris.constant.VietnamesePhone;
import com.savoris.constant.WaitlistStatus;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;
import java.util.List;

public interface WaitlistService {
    record CreateWaitlistRequest(
        @NotBlank(message = "Guest name is required") @Size(max = 120) String guestName,
        @NotBlank(message = "Guest phone is required") @VietnamesePhone String guestPhone,
        @NotNull(message = "Guest count is required") @Positive @Max(200) Integer guestCount,
        @Size(max = 500) String note
    ) {}
    record UpdateStatusRequest(@NotNull(message = "Status is required") WaitlistStatus status) {}
    record WaitlistEntryResponse(Integer id, Integer branchId, String guestName, String guestPhone, Integer guestCount,
                                 String note, WaitlistStatus status, int queuePosition,
                                 LocalDateTime createdAt, LocalDateTime notifiedAt, LocalDateTime seatedAt) {}

    WaitlistEntryResponse add(Integer staffId, Integer branchId, CreateWaitlistRequest request);
    List<WaitlistEntryResponse> list(Integer staffId, Integer branchId, boolean activeOnly);
    WaitlistEntryResponse updateStatus(Integer staffId, Integer waitlistId, WaitlistStatus nextStatus);
    int expireStale(int maxWaitMinutes);
}
