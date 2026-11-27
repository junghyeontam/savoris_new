package com.savoris.dto.request;

import com.savoris.constant.StaffRole;
import jakarta.validation.constraints.NotNull;

import java.time.LocalDateTime;

/**
 * An additional role for a staff member. Chain roles (owner, accountant) are global and take no branch;
 * every other role is granted at exactly one branch. validFrom defaults to now; validTo null = open-ended.
 */
public record CreateRoleAssignmentRequest(
    @NotNull(message = "Role is required") StaffRole role,
    Integer branchId,
    LocalDateTime validFrom,
    LocalDateTime validTo
) {
}
