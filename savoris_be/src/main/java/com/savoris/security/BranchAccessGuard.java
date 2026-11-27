package com.savoris.security;

import com.savoris.entity.StaffEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.StaffRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Objects;

/**
 * Branch isolation. An account with CHAIN_SCOPE (owner, accountant) reads every branch; every other account only
 * ever touches the branch it belongs to, whatever branch id the request names.
 */
@Component
@RequiredArgsConstructor
public class BranchAccessGuard {

    private final StaffRepository staffRepository;
    private final AssignmentPermissionResolver permissionResolver;

    /** The branch named in the request must be one this account may see; returns the account */
    public StaffEntity check(Integer staffId, Integer branchId) {
        StaffEntity staff = staff(staffId);
        if (permissionResolver.hasAssignments(staffId)) {
            if (permissionResolver.hasMultipleBranchScopes(staffId)
                && !permissionResolver.hasGlobal(staffId, Permission.CHAIN_SCOPE)) {
                throw new AppException(ErrorCode.FORBIDDEN,
                    "A permission-aware branch check is required for multi-branch staff");
            }
            if (permissionResolver.permissionsAtBranch(staffId, branchId).isEmpty()) {
                throw new AppException(ErrorCode.FORBIDDEN, "Staff cannot access branch " + branchId);
            }
            return staff;
        }
        if (!RolePermissions.has(staff, Permission.CHAIN_SCOPE) && !Objects.equals(staff.getBranchId(), branchId)) {
            throw new AppException(ErrorCode.FORBIDDEN, "Staff does not belong to branch " + branchId);
        }
        return staff;
    }

    /** Requires the permission and branch scope to come from the same active assignment. */
    public StaffEntity check(Integer staffId, Integer branchId, Permission permission) {
        StaffEntity staff = staff(staffId);
        if (permissionResolver.hasAssignments(staffId)) {
            if (!permissionResolver.hasAtBranch(staffId, branchId, permission)) {
                throw new AppException(ErrorCode.FORBIDDEN,
                    "Missing " + permission + " permission at branch " + branchId);
            }
            return staff;
        }
        if (!RolePermissions.has(staff, permission)) {
            throw new AppException(ErrorCode.FORBIDDEN, "Missing permission " + permission);
        }
        if (!RolePermissions.has(staff, Permission.CHAIN_SCOPE) && !Objects.equals(staff.getBranchId(), branchId)) {
            throw new AppException(ErrorCode.FORBIDDEN, "Staff does not belong to branch " + branchId);
        }
        return staff;
    }

    public StaffEntity checkAny(Integer staffId, Integer branchId, Permission... permissions) {
        StaffEntity staff = staff(staffId);
        for (Permission permission : permissions) {
            if (hasAtBranch(staffId, branchId, permission)) {
                return staff;
            }
        }
        throw new AppException(ErrorCode.FORBIDDEN,
            "None of the required permissions is active at branch " + branchId);
    }

    public StaffEntity checkGlobal(Integer staffId, Permission permission) {
        StaffEntity staff = staff(staffId);
        if (permissionResolver.hasAssignments(staffId)) {
            if (!permissionResolver.hasGlobal(staffId, permission)) {
                throw new AppException(ErrorCode.FORBIDDEN, "Missing global permission " + permission);
            }
            return staff;
        }
        if (!RolePermissions.has(staff, Permission.CHAIN_SCOPE) || !RolePermissions.has(staff, permission)) {
            throw new AppException(ErrorCode.FORBIDDEN, "Missing global permission " + permission);
        }
        return staff;
    }

    /**
     * Which branch a list or report covers. A branch account always gets its own branch (the requested id is
     * ignored); a chain account gets the requested branch, or null for the whole chain.
     */
    public Integer scope(Integer staffId, Integer requestedBranchId) {
        StaffEntity staff = staff(staffId);
        if (permissionResolver.hasAssignments(staffId)) {
            if (permissionResolver.hasGlobal(staffId, Permission.CHAIN_SCOPE)) {
                return requestedBranchId;
            }
            if (permissionResolver.hasMultipleBranchScopes(staffId)) {
                throw new AppException(ErrorCode.FORBIDDEN,
                    "A permission-aware scope is required for multi-branch staff");
            }
            if (staff.getBranchId() == null
                || permissionResolver.permissionsAtBranch(staffId, staff.getBranchId()).isEmpty()) {
                throw new AppException(ErrorCode.FORBIDDEN, "This account has no active branch assignment");
            }
            return staff.getBranchId();
        }
        if (RolePermissions.has(staff, Permission.CHAIN_SCOPE)) {
            return requestedBranchId;
        }
        if (staff.getBranchId() == null) {
            throw new AppException(ErrorCode.FORBIDDEN, "This account is not assigned to a branch");
        }
        return staff.getBranchId();
    }

    /**
     * Permission-aware variant of {@link #scope(Integer, Integer)} for lists and reports. A global grant returns the
     * requested branch (null = whole chain). A branch account gets the requested branch only when the permission is
     * active there; otherwise the request is quietly narrowed to the single branch that grants the permission, the
     * same way single-branch accounts always behaved. With several granting branches and no valid choice the
     * request is ambiguous and refused rather than guessed.
     */
    public Integer scope(Integer staffId, Integer requestedBranchId, Permission permission) {
        StaffEntity staff = staff(staffId);
        if (!permissionResolver.hasAssignments(staffId)) {
            if (!RolePermissions.has(staff, permission)) {
                throw new AppException(ErrorCode.FORBIDDEN, "Missing permission " + permission);
            }
            if (RolePermissions.has(staff, Permission.CHAIN_SCOPE)) {
                return requestedBranchId;
            }
            if (staff.getBranchId() == null) {
                throw new AppException(ErrorCode.FORBIDDEN, "This account is not assigned to a branch");
            }
            return staff.getBranchId();
        }
        if (permissionResolver.hasGlobal(staffId, permission)) {
            return requestedBranchId;
        }
        if (requestedBranchId != null && permissionResolver.hasAtBranch(staffId, requestedBranchId, permission)) {
            return requestedBranchId;
        }
        List<Integer> granting = permissionResolver.branches(staffId, permission);
        if (granting.size() == 1) {
            return granting.get(0);
        }
        throw new AppException(ErrorCode.FORBIDDEN, granting.isEmpty()
            ? "Missing " + permission + " permission in the requested scope"
            : "Choose one of the branches where " + permission + " is granted");
    }

    /**
     * Strict permission-aware scope resolver supporting multiple acceptable permissions.
     * - Global grant: returns requestedBranchId (null = whole chain).
     * - Branch grant with explicit requestedBranchId: verifies access to that exact branch (403 if outside scope).
     * - Branch grant with null requestedBranchId: returns the unique granting branch (403 if ambiguous or none).
     */
    public Integer scopeAny(Integer staffId, Integer requestedBranchId, Permission... permissions) {
        StaffEntity staff = staff(staffId);
        for (Permission permission : permissions) {
            if (hasGlobal(staffId, permission)) {
                return requestedBranchId;
            }
        }
        if (requestedBranchId != null) {
            checkAny(staffId, requestedBranchId, permissions);
            return requestedBranchId;
        }
        java.util.LinkedHashSet<Integer> granting = new java.util.LinkedHashSet<>();
        for (Permission permission : permissions) {
            granting.addAll(branchesWith(staffId, permission));
        }
        if (granting.size() == 1) {
            return granting.iterator().next();
        }
        throw new AppException(ErrorCode.FORBIDDEN, granting.isEmpty()
            ? "None of the required permissions is active in the requested scope"
            : "Choose a branch within your assigned scope");
    }

    public StaffEntity staff(Integer staffId) {
        return staffRepository.findById(staffId).orElseThrow(() -> new AppException(ErrorCode.UNAUTHORIZED));
    }

    public boolean has(Integer staffId, Permission permission) {
        StaffEntity staff = staff(staffId);
        return permissionResolver.hasAssignments(staffId)
            ? permissionResolver.permissions(staffId).contains(permission)
            : RolePermissions.has(staff, permission);
    }

    public boolean hasAtBranch(Integer staffId, Integer branchId, Permission permission) {
        StaffEntity staff = staff(staffId);
        return permissionResolver.hasAssignments(staffId)
            ? permissionResolver.hasAtBranch(staffId, branchId, permission)
            : RolePermissions.has(staff, permission)
                && (RolePermissions.has(staff, Permission.CHAIN_SCOPE) || Objects.equals(staff.getBranchId(), branchId));
    }

    public boolean hasGlobal(Integer staffId, Permission permission) {
        StaffEntity staff = staff(staffId);
        return permissionResolver.hasAssignments(staffId)
            ? permissionResolver.hasGlobal(staffId, permission)
            : RolePermissions.has(staff, Permission.CHAIN_SCOPE) && RolePermissions.has(staff, permission);
    }

    /**
     * Branches where this permission is active through a BRANCH assignment (or the home branch of a legacy account
     * holding it). A global grant is not listed here: check {@link #hasGlobal} first.
     */
    public List<Integer> branchesWith(Integer staffId, Permission permission) {
        StaffEntity staff = staff(staffId);
        if (!permissionResolver.hasAssignments(staffId)) {
            return staff.getBranchId() != null && RolePermissions.has(staff, permission)
                ? List.of(staff.getBranchId()) : List.of();
        }
        return permissionResolver.branches(staffId, permission);
    }

    /** Resolves a branch only when exactly one active assignment grants this permission. */
    public Integer singleBranch(Integer staffId, Permission permission) {
        StaffEntity staff = staff(staffId);
        if (!permissionResolver.hasAssignments(staffId)) {
            if (staff.getBranchId() != null && RolePermissions.has(staff, permission)) {
                return staff.getBranchId();
            }
            throw new AppException(ErrorCode.FORBIDDEN, "No branch grants " + permission);
        }
        java.util.List<Integer> branches = permissionResolver.branches(staffId, permission);
        if (branches.size() != 1) {
            throw new AppException(ErrorCode.FORBIDDEN,
                "Exactly one branch assignment granting " + permission + " is required");
        }
        return branches.get(0);
    }
}
