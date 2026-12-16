package com.savoris.dto.response;

import com.savoris.constant.SupportTicketStatus;

import java.time.LocalDateTime;

public record SupportTicketPublicStatusResponse(
    String referenceCode,
    SupportTicketStatus status,
    Integer branchId,
    LocalDateTime updatedAt,
    LocalDateTime resolvedAt
) {}
