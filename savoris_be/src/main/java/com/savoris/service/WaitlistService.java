package com.savoris.service;

import com.savoris.constant.WaitlistStatus;

import java.time.LocalDateTime;
import java.util.List;

public interface WaitlistService {
    record CreateWaitlistRequest(String guestName, String guestPhone, Integer guestCount, String note) {}
    record UpdateStatusRequest(WaitlistStatus status) {}
    record WaitlistEntryResponse(Integer id, Integer branchId, String guestName, String guestPhone, Integer guestCount,
                                 String note, WaitlistStatus status, int queuePosition,
                                 LocalDateTime createdAt, LocalDateTime notifiedAt, LocalDateTime seatedAt) {}

    WaitlistEntryResponse add(Integer staffId, Integer branchId, CreateWaitlistRequest request);
    List<WaitlistEntryResponse> list(Integer staffId, Integer branchId, boolean activeOnly);
    WaitlistEntryResponse updateStatus(Integer staffId, Integer waitlistId, WaitlistStatus nextStatus);
}
