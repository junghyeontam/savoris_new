package com.savoris.dto.response;

import com.savoris.entity.SupportTicketEntity;

import java.time.LocalDateTime;

/** Staff view of a ticket */
public record SupportTicketResponse(
    Integer id, String referenceCode, String customerName, String customerPhone, Integer customerId,
    Integer branchId, String issue, String conversationContext, String status, Integer assignedStaffId,
    LocalDateTime createdAt, LocalDateTime updatedAt, LocalDateTime resolvedAt
) {
    public static SupportTicketResponse from(SupportTicketEntity t) {
        return new SupportTicketResponse(t.getId(), t.getReferenceCode(), t.getCustomerName(), t.getCustomerPhone(),
            t.getCustomerId(), t.getBranchId(), t.getIssue(), t.getConversationContext(), t.getStatus().name(),
            t.getAssignedStaffId(), t.getCreatedAt(), t.getUpdatedAt(), t.getResolvedAt());
    }
}
