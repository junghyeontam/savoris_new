package com.savoris.security;

import com.savoris.repository.StaffRoleAssignmentRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

/** Resolves permissions from active, time-valid role assignments stored in the database. */
@Component
@RequiredArgsConstructor
public class AssignmentPermissionResolver {

    private final StaffRoleAssignmentRepository assignmentRepository;

    @Transactional(readOnly = true)
    public Set<Permission> permissions(Integer staffId) {
        return toPermissions(assignmentRepository.findActivePermissionCodes(staffId, LocalDateTime.now()));
    }

    @Transactional(readOnly = true)
    public Set<Permission> permissionsAtBranch(Integer staffId, Integer branchId) {
        return toPermissions(assignmentRepository.findActivePermissionCodesAtBranch(staffId, branchId, LocalDateTime.now()));
    }

    @Transactional(readOnly = true)
    public boolean hasAtBranch(Integer staffId, Integer branchId, Permission permission) {
        return permissionsAtBranch(staffId, branchId).contains(permission);
    }

    @Transactional(readOnly = true)
    public boolean hasGlobal(Integer staffId, Permission permission) {
        return toPermissions(assignmentRepository.findActiveGlobalPermissionCodes(staffId, LocalDateTime.now())).contains(permission);
    }

    @Transactional(readOnly = true)
    public List<String> roles(Integer staffId) {
        return assignmentRepository.findActiveRoleCodes(staffId, LocalDateTime.now());
    }

    @Transactional(readOnly = true)
    public List<String> rolesAtBranch(Integer staffId, Integer branchId) {
        return assignmentRepository.findActiveRoleCodesAtBranch(staffId, branchId, LocalDateTime.now());
    }

    @Transactional(readOnly = true)
    public boolean hasAssignments(Integer staffId) {
        return assignmentRepository.countActiveAssignments(staffId, LocalDateTime.now()) > 0;
    }

    @Transactional(readOnly = true)
    public boolean hasMultipleBranchScopes(Integer staffId) {
        return assignmentRepository.countActiveBranchScopes(staffId, LocalDateTime.now()) > 1;
    }

    @Transactional(readOnly = true)
    public List<Integer> branches(Integer staffId, Permission permission) {
        return assignmentRepository.findActiveBranchIdsForPermission(staffId, permission.name(), LocalDateTime.now());
    }

    private Set<Permission> toPermissions(List<String> codes) {
        Set<Permission> permissions = EnumSet.noneOf(Permission.class);
        for (String code : codes) {
            try {
                permissions.add(Permission.valueOf(code));
            } catch (IllegalArgumentException ignored) {
                // A future database permission does not grant access until this application knows it.
            }
        }
        return permissions;
    }
}
