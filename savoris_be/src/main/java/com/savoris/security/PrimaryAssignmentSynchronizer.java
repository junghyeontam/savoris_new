package com.savoris.security;

import com.savoris.constant.AssignmentScopeType;
import com.savoris.constant.AssignmentStatus;
import com.savoris.entity.StaffEntity;
import com.savoris.entity.StaffRoleAssignmentEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.RoleRepository;
import com.savoris.repository.StaffRoleAssignmentRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;

/** Keeps the transitional staffs.role column and its generated primary assignment consistent. */
@Component
@RequiredArgsConstructor
public class PrimaryAssignmentSynchronizer {
    public static final String SOURCE = "LEGACY_PRIMARY";

    private final StaffRoleAssignmentRepository assignmentRepository;
    private final RoleRepository roleRepository;

    public void sync(StaffEntity staff, Integer actorId) {
        LocalDateTime now = LocalDateTime.now();
        for (StaffRoleAssignmentEntity existing : assignmentRepository
            .findByStaffIdAndSourceAndStatus(staff.getId(), SOURCE, AssignmentStatus.ACTIVE)) {
            existing.setStatus(AssignmentStatus.REVOKED);
            LocalDateTime validTo = existing.getValidFrom() != null && !now.isAfter(existing.getValidFrom())
                ? existing.getValidFrom().plusNanos(1_000)
                : now;
            existing.setValidTo(validTo);
            existing.setRevokedAt(now);
            existing.setRevokedBy(actorId);
            assignmentRepository.save(existing);
        }

        StaffRoleAssignmentEntity assignment = new StaffRoleAssignmentEntity();
        assignment.setStaffId(staff.getId());
        assignment.setRole(roleRepository.findByCodeAndActiveTrue(staff.getRole().name())
            .orElseThrow(() -> new AppException(ErrorCode.INVALID_STATE,
                "Active role is not configured: " + staff.getRole())));
        boolean global = RolePermissions.CHAIN_ROLES.contains(staff.getRole());
        assignment.setScopeType(global ? AssignmentScopeType.GLOBAL : AssignmentScopeType.BRANCH);
        assignment.setBranchId(global ? null : staff.getBranchId());
        assignment.setSource(SOURCE);
        assignment.setStatus(AssignmentStatus.ACTIVE);
        assignment.setValidFrom(now);
        assignment.setCreatedBy(actorId);
        assignmentRepository.save(assignment);
    }
}
