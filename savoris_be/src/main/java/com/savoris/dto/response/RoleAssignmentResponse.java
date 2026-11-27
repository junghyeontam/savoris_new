package com.savoris.dto.response;

import com.savoris.entity.StaffRoleAssignmentEntity;

import java.time.LocalDateTime;

public record RoleAssignmentResponse(
    Integer id,
    Integer staffId,
    String role,
    String roleName,
    String scopeType,
    Integer branchId,
    String source,
    String status,
    /** ACTIVE and inside its validity window right now */
    boolean effective,
    /** The assignment mirrored from staffs.role; it changes through the staff form, not here */
    boolean primary,
    LocalDateTime validFrom,
    LocalDateTime validTo,
    Integer createdBy,
    LocalDateTime revokedAt,
    Integer revokedBy
) {
    public static RoleAssignmentResponse from(StaffRoleAssignmentEntity a, boolean primary, LocalDateTime now) {
        boolean effective = a.getStatus() == com.savoris.constant.AssignmentStatus.ACTIVE
            && !a.getValidFrom().isAfter(now)
            && (a.getValidTo() == null || a.getValidTo().isAfter(now));
        return new RoleAssignmentResponse(a.getId(), a.getStaffId(), a.getRole().getCode(),
            a.getRole().getDisplayName(), a.getScopeType().name(), a.getBranchId(), a.getSource(),
            a.getStatus().name(), effective, primary, a.getValidFrom(), a.getValidTo(), a.getCreatedBy(),
            a.getRevokedAt(), a.getRevokedBy());
    }
}
