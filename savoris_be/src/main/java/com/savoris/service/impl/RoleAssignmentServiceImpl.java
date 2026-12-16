package com.savoris.service.impl;

import com.savoris.constant.AssignmentScopeType;
import com.savoris.constant.AssignmentStatus;
import com.savoris.constant.StaffRole;
import com.savoris.constant.StaffStatus;
import com.savoris.dto.request.CreateRoleAssignmentRequest;
import com.savoris.dto.response.RoleAssignmentResponse;
import com.savoris.entity.RoleEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.entity.StaffRoleAssignmentEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.RoleRepository;
import com.savoris.repository.StaffRepository;
import com.savoris.repository.StaffRoleAssignmentRepository;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Permission;
import com.savoris.security.PrimaryAssignmentSynchronizer;
import com.savoris.security.RolePermissions;
import com.savoris.service.AuditLogger;
import com.savoris.service.RoleAssignmentService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Additional roles of a staff member, each bound to its own scope (a branch, or the whole chain for chain roles).
 * The rules are those of the staff form: the owner grants anything; a branch manager only grants branch-team roles
 * at a branch where they hold STAFF_MANAGE, to branch-team accounts. Nobody changes their own assignments
 * (separation of duties). The primary assignment mirrors staffs.role and is changed through the staff form only.
 * Authorities are resolved from the database on every request, so a grant or revoke applies at the next request.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class RoleAssignmentServiceImpl implements RoleAssignmentService {

    private final StaffRoleAssignmentRepository assignmentRepository;
    private final RoleRepository roleRepository;
    private final StaffRepository staffRepository;
    private final BranchRepository branchRepository;
    private final BranchAccessGuard branchAccessGuard;
    private final AuditLogger auditLogger;
    private final PrimaryAssignmentSynchronizer primaryAssignmentSynchronizer;

    @Override
    @Transactional(readOnly = true)
    public List<RoleAssignmentResponse> list(Integer actorId, Integer staffId) {
        StaffEntity staff = findStaff(staffId);
        LocalDateTime now = LocalDateTime.now();
        List<StaffRoleAssignmentEntity> rows = assignmentRepository.findByStaffIdOrderByIdDesc(staffId);
        boolean all = actorId.equals(staffId) || branchAccessGuard.hasGlobal(actorId, Permission.STAFF_VIEW);
        List<StaffRoleAssignmentEntity> visible = all ? rows : rows.stream()
            .filter(a -> a.getBranchId() != null
                && branchAccessGuard.hasAtBranch(actorId, a.getBranchId(), Permission.STAFF_VIEW))
            .toList();
        boolean homeBranchVisible = staff.getBranchId() != null
            && branchAccessGuard.hasAtBranch(actorId, staff.getBranchId(), Permission.STAFF_VIEW);
        if (!all && visible.isEmpty() && !homeBranchVisible) {
            throw new AppException(ErrorCode.FORBIDDEN, "Cannot view assignments of staff " + staffId);
        }
        return visible.stream().map(a -> toResponse(a, now)).toList();
    }

    @Override
    @Transactional
    public RoleAssignmentResponse assign(Integer actorId, Integer staffId, CreateRoleAssignmentRequest request) {
        notSelf(actorId, staffId);
        StaffEntity staff = staffRepository.findByIdForUpdate(staffId)
            .orElseThrow(() -> new AppException(ErrorCode.STAFF_NOT_FOUND, "Staff not found: " + staffId));
        if (staff.getStatus() == StaffStatus.RESIGNED) {
            throw new AppException(ErrorCode.INVALID_STATE, "A resigned account cannot receive roles");
        }

        StaffRole role = request.role();
        boolean global = RolePermissions.CHAIN_ROLES.contains(role);
        Integer branchId = global ? null : request.branchId();
        if (global && request.branchId() != null) {
            throw new AppException(ErrorCode.INVALID_REQUEST, role + " is a chain role and takes no branch");
        }
        if (!global) {
            if (branchId == null) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "A branch is required for role " + role);
            }
            com.savoris.entity.BranchEntity b = branchRepository.findById(branchId)
                .orElseThrow(() -> new AppException(ErrorCode.BRANCH_NOT_FOUND));
            if (b.getStatus() == com.savoris.constant.BranchStatus.CLOSED) {
                throw new AppException(ErrorCode.INVALID_STATE, "Không thể gán quyền cho chi nhánh đã lưu trữ");
            }
        }
        checkCanManage(actorId, staff, branchId, role);

        LocalDateTime now = LocalDateTime.now();
        LocalDateTime validFrom = request.validFrom() != null ? request.validFrom() : now;
        LocalDateTime validTo = request.validTo();
        if (validTo != null && !validTo.isAfter(validFrom)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "validTo must be after validFrom");
        }
        if (validTo != null && !validTo.isAfter(now)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "An assignment cannot end in the past");
        }

        RoleEntity roleEntity = roleRepository.findByCodeAndActiveTrue(role.name())
            .orElseThrow(() -> new AppException(ErrorCode.INVALID_STATE, "Active role is not configured: " + role));
        ensurePrimaryAssignment(staff, actorId);
        AssignmentScopeType scope = global ? AssignmentScopeType.GLOBAL : AssignmentScopeType.BRANCH;
        boolean overlaps = assignmentRepository.findByStaffIdOrderByIdDesc(staffId).stream()
            .filter(a -> a.getStatus() == AssignmentStatus.ACTIVE)
            .filter(a -> a.getRole().getId().equals(roleEntity.getId()))
            .filter(a -> a.getScopeType() == scope && Objects.equals(a.getBranchId(), branchId))
            .anyMatch(a -> (a.getValidTo() == null || a.getValidTo().isAfter(validFrom))
                && (validTo == null || a.getValidFrom().isBefore(validTo)));
        if (overlaps) {
            throw new AppException(ErrorCode.CONFLICT,
                "Staff already holds " + role + " in this scope for an overlapping period");
        }

        StaffRoleAssignmentEntity assignment = new StaffRoleAssignmentEntity();
        assignment.setStaffId(staffId);
        assignment.setRole(roleEntity);
        assignment.setScopeType(scope);
        assignment.setBranchId(branchId);
        assignment.setSource("MANUAL");
        assignment.setStatus(AssignmentStatus.ACTIVE);
        assignment.setValidFrom(validFrom);
        assignment.setValidTo(validTo);
        assignment.setCreatedBy(actorId);
        StaffRoleAssignmentEntity saved = assignmentRepository.save(assignment);

        auditLogger.log(actorId, branchId, "STAFF_ROLE_ASSIGNED", "STAFF", staffId, null,
            auditLogger.json(snapshot(saved)));
        log.info("Role {} granted to staff {} (branch {}) by staff {}", role, staffId, branchId, actorId);
        return toResponse(saved, now);
    }

    @Override
    @Transactional
    public RoleAssignmentResponse revoke(Integer actorId, Integer staffId, Integer assignmentId) {
        notSelf(actorId, staffId);
        StaffEntity staff = staffRepository.findByIdForUpdate(staffId)
            .orElseThrow(() -> new AppException(ErrorCode.STAFF_NOT_FOUND, "Staff not found: " + staffId));
        StaffRoleAssignmentEntity assignment = assignmentRepository.findById(assignmentId)
            .filter(a -> a.getStaffId().equals(staffId))
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Assignment not found: " + assignmentId));
        StaffRole role = StaffRole.valueOf(assignment.getRole().getCode());
        checkCanManage(actorId, staff, assignment.getBranchId(), role);
        if (PrimaryAssignmentSynchronizer.SOURCE.equals(assignment.getSource())) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "The primary role follows the staff profile; change it there");
        }
        if (assignment.getStatus() != AssignmentStatus.ACTIVE) {
            throw new AppException(ErrorCode.INVALID_STATE, "Assignment is already " + assignment.getStatus());
        }

        Map<String, Object> before = snapshot(assignment);
        LocalDateTime now = LocalDateTime.now();
        assignment.setStatus(AssignmentStatus.REVOKED);
        assignment.setRevokedAt(now);
        assignment.setRevokedBy(actorId);
        // Close the window at once; a future-dated assignment keeps its window (valid_to > valid_from) and is
        // inert through its REVOKED status alone
        if (assignment.getValidFrom().isBefore(now)
            && (assignment.getValidTo() == null || assignment.getValidTo().isAfter(now))) {
            assignment.setValidTo(now);
        }
        StaffRoleAssignmentEntity saved = assignmentRepository.save(assignment);

        auditLogger.log(actorId, assignment.getBranchId(), "STAFF_ROLE_REVOKED", "STAFF", staffId,
            auditLogger.json(before), auditLogger.json(snapshot(saved)));
        log.info("Role assignment {} of staff {} revoked by staff {}", assignmentId, staffId, actorId);
        return toResponse(saved, now);
    }

    /**
     * Global staff managers (the owner) manage everything. A branch staff manager needs STAFF_MANAGE at the very
     * branch of the assignment, may only grant branch-team roles, and only to accounts of the branch team, so nobody
     * raises an account to their own level or above.
     */
    private void checkCanManage(Integer actorId, StaffEntity target, Integer branchId, StaffRole role) {
        if (branchAccessGuard.hasGlobal(actorId, Permission.STAFF_MANAGE)) {
            return;
        }
        if (branchId == null) {
            throw new AppException(ErrorCode.FORBIDDEN, "Only a chain staff manager can grant chain roles");
        }
        branchAccessGuard.check(actorId, branchId, Permission.STAFF_MANAGE);
        if (target.getBranchId() == null || !Objects.equals(target.getBranchId(), branchId)) {
            throw new AppException(ErrorCode.FORBIDDEN,
                "A branch manager cannot manage staff from another branch");
        }
        if (!RolePermissions.BRANCH_TEAM.contains(role)) {
            throw new AppException(ErrorCode.FORBIDDEN, "A branch manager cannot grant " + role);
        }
        if (!RolePermissions.BRANCH_TEAM.contains(target.getRole())) {
            throw new AppException(ErrorCode.FORBIDDEN,
                "A branch manager cannot change roles of a " + target.getRole() + " account");
        }
    }

    /**
     * Once a staff member has any assignment, permissions come from assignments only. An account that predates the
     * backfill (no primary assignment) first gets one, so an extra role never silently removes the primary role.
     */
    private void ensurePrimaryAssignment(StaffEntity staff, Integer actorId) {
        boolean hasPrimary = assignmentRepository
            .findFirstByStaffIdAndSourceAndStatusOrderByIdDesc(staff.getId(), PrimaryAssignmentSynchronizer.SOURCE,
                AssignmentStatus.ACTIVE)
            .isPresent();
        boolean mappable = RolePermissions.CHAIN_ROLES.contains(staff.getRole()) || staff.getBranchId() != null;
        if (!hasPrimary && mappable) {
            primaryAssignmentSynchronizer.sync(staff, actorId);
        }
    }

    private StaffEntity findStaff(Integer staffId) {
        return staffRepository.findById(staffId)
            .orElseThrow(() -> new AppException(ErrorCode.STAFF_NOT_FOUND, "Staff not found: " + staffId));
    }

    private static void notSelf(Integer actorId, Integer staffId) {
        if (Objects.equals(actorId, staffId)) {
            throw new AppException(ErrorCode.FORBIDDEN, "You cannot change your own role assignments");
        }
    }

    private static RoleAssignmentResponse toResponse(StaffRoleAssignmentEntity a, LocalDateTime now) {
        return RoleAssignmentResponse.from(a, PrimaryAssignmentSynchronizer.SOURCE.equals(a.getSource()), now);
    }

    private static Map<String, Object> snapshot(StaffRoleAssignmentEntity a) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("assignmentId", a.getId());
        m.put("role", a.getRole().getCode());
        m.put("scopeType", a.getScopeType().name());
        m.put("branchId", a.getBranchId());
        m.put("status", a.getStatus().name());
        m.put("validFrom", String.valueOf(a.getValidFrom()));
        m.put("validTo", a.getValidTo() == null ? null : a.getValidTo().toString());
        return m;
    }
}
