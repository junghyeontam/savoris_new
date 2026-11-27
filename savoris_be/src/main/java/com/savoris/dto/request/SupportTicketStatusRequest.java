package com.savoris.dto.request;

import com.savoris.constant.SupportTicketStatus;
import jakarta.validation.constraints.NotNull;

/**
 * branchId: only used when the ticket has no branch yet; the branch that takes it over (it must be one where the
 * staff member handles support). Left out, the only branch where they do is used.
 */
public record SupportTicketStatusRequest(@NotNull SupportTicketStatus status, Integer branchId) {
}
