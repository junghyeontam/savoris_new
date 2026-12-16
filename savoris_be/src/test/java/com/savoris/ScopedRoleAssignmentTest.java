package com.savoris;

import com.savoris.constant.AssignmentScopeType;
import com.savoris.constant.AssignmentStatus;
import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.entity.StaffRoleAssignmentEntity;
import com.savoris.exception.AppException;
import com.savoris.repository.RoleRepository;
import com.savoris.repository.StaffRoleAssignmentRepository;
import com.savoris.security.AssignmentPermissionResolver;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Permission;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.LocalDateTime;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ScopedRoleAssignmentTest extends IntegrationTestSupport {

    @Autowired private StaffRoleAssignmentRepository assignmentRepository;
    @Autowired private RoleRepository roleRepository;
    @Autowired private AssignmentPermissionResolver permissionResolver;
    @Autowired private BranchAccessGuard branchAccessGuard;

    @Test
    void permissionsRemainBoundToTheBranchOfTheGrantingRole() {
        BranchEntity branchA = createBranch(10);
        BranchEntity branchB = createBranch(10);
        StaffEntity staff = createStaff(StaffRole.KITCHEN, branchA);

        assign(staff, StaffRole.KITCHEN, branchA, AssignmentStatus.ACTIVE, null);
        assign(staff, StaffRole.CASHIER, branchB, AssignmentStatus.ACTIVE, null);

        assertTrue(permissionResolver.hasAtBranch(staff.getId(), branchA.getId(), Permission.KITCHEN_WORK));
        assertFalse(permissionResolver.hasAtBranch(staff.getId(), branchB.getId(), Permission.KITCHEN_WORK));
        assertFalse(permissionResolver.hasAtBranch(staff.getId(), branchA.getId(), Permission.PAYMENT_TAKE));
        assertTrue(permissionResolver.hasAtBranch(staff.getId(), branchB.getId(), Permission.PAYMENT_TAKE));

        assertDoesNotThrow(() -> branchAccessGuard.check(
            staff.getId(), branchB.getId(), Permission.PAYMENT_TAKE));
        assertThrows(AppException.class, () -> branchAccessGuard.check(
            staff.getId(), branchA.getId(), Permission.PAYMENT_TAKE));

        // Permission-less legacy checks fail closed once a user spans more than one branch.
        assertThrows(AppException.class, () -> branchAccessGuard.check(staff.getId(), branchA.getId()));
    }

    @Test
    void listScopeNarrowsToTheOnlyGrantingBranchAndRefusesAmbiguity() {
        BranchEntity branchA = createBranch(10);
        BranchEntity branchB = createBranch(10);
        StaffEntity staff = createStaff(StaffRole.KITCHEN, branchA);
        assign(staff, StaffRole.KITCHEN, branchA, AssignmentStatus.ACTIVE, null);
        assign(staff, StaffRole.CASHIER, branchB, AssignmentStatus.ACTIVE, null);

        // PAYMENT_VIEW only comes from the cashier role at B: naming A or nothing still yields B, never A
        assertEquals(branchB.getId(), branchAccessGuard.scope(staff.getId(), branchA.getId(), Permission.PAYMENT_VIEW));
        assertEquals(branchB.getId(), branchAccessGuard.scope(staff.getId(), null, Permission.PAYMENT_VIEW));
        // Nothing grants a chain report
        assertThrows(AppException.class, () -> branchAccessGuard.scope(staff.getId(), null, Permission.REPORT_VIEW));

        // MENU_VIEW is granted at both branches: an explicit valid choice is honoured, no choice is ambiguous
        assertEquals(branchA.getId(), branchAccessGuard.scope(staff.getId(), branchA.getId(), Permission.MENU_VIEW));
        assertThrows(AppException.class, () -> branchAccessGuard.scope(staff.getId(), null, Permission.MENU_VIEW));
    }

    @Test
    void inactiveAndExpiredAssignmentsGrantNothing() {
        BranchEntity branch = createBranch(10);
        StaffEntity staff = createStaff(StaffRole.KITCHEN, branch);

        assign(staff, StaffRole.CASHIER, branch, AssignmentStatus.INACTIVE, null);
        assign(staff, StaffRole.CASHIER, branch, AssignmentStatus.ACTIVE, LocalDateTime.now().minusDays(1));

        assertFalse(permissionResolver.hasAtBranch(staff.getId(), branch.getId(), Permission.PAYMENT_TAKE));
        assertThrows(AppException.class, () -> branchAccessGuard.check(
            staff.getId(), branch.getId(), Permission.PAYMENT_TAKE));
    }

    private void assign(
        StaffEntity staff,
        StaffRole role,
        BranchEntity branch,
        AssignmentStatus status,
        LocalDateTime expiredAt
    ) {
        StaffRoleAssignmentEntity assignment = new StaffRoleAssignmentEntity();
        assignment.setStaffId(staff.getId());
        assignment.setRole(roleRepository.findByCodeAndActiveTrue(role.name()).orElseThrow());
        assignment.setScopeType(AssignmentScopeType.BRANCH);
        assignment.setBranchId(branch.getId());
        assignment.setSource("TEST");
        assignment.setStatus(status);
        assignment.setValidFrom(expiredAt != null ? expiredAt.minusDays(1) : LocalDateTime.now().minusMinutes(1));
        assignment.setValidTo(expiredAt);
        assignmentRepository.saveAndFlush(assignment);
    }
}
