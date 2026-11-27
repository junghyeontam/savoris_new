package com.savoris.security;

import com.savoris.constant.AssignmentScopeType;
import com.savoris.constant.AssignmentStatus;
import com.savoris.constant.StaffRole;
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
        assignmentRepository
            .findFirstByStaffIdAndSourceAndStatusOrderByIdDesc(staff.getId(), SOURCE, AssignmentStatus.ACTIVE)
            .ifPresent(existing -> {
                existing.setStatus(AssignmentStatus.REVOKED);
                existing.setValidTo(now);
                existing.setRevokedAt(now);
                existing.setRevokedBy(actorId);
                assignmentRepository.save(existing);
            });

        StaffRoleAssignmentEntity assignment = new StaffRoleAssignmentEntity();
        assignment.setStaffId(staff.getId());
        assignment.setRole(roleRepository.findByCodeAndActiveTrue(staff.getRole().name())
            .orElseThrow(() -> new AppException(ErrorCode.INVALID_STATE,
                "Active role is not configured: " + staff.getRole())));
        boolean global = staff.getRole() == StaffRole.OWNER || staff.getRole() == StaffRole.ACCOUNTANT;
        assignment.setScopeType(global ? AssignmentScopeType.GLOBAL : AssignmentScopeType.BRANCH);
        assignment.setBranchId(global ? null : staff.getBranchId());
        assignment.setSource(SOURCE);
        assignment.setStatus(AssignmentStatus.ACTIVE);
        assignment.setValidFrom(now);
        assignment.setCreatedBy(actorId);
        assignmentRepository.save(assignment);
    }
}
