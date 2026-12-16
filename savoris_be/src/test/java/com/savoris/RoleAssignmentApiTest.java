package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.StaffRole;
import com.savoris.entity.AuditLogEntity;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.AuditLogRepository;
import com.savoris.security.AssignmentPermissionResolver;
import com.savoris.security.Permission;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class RoleAssignmentApiTest extends IntegrationTestSupport {

    @Autowired private AssignmentPermissionResolver permissionResolver;
    @Autowired private AuditLogRepository auditLogRepository;

    @Test
    void ownerGrantsAndRevokesASecondBranchRoleWithImmediateEffect() throws Exception {
        BranchEntity a = createBranch(10);
        BranchEntity b = createBranch(10);
        StaffEntity owner = createStaff(StaffRole.OWNER, null);
        StaffEntity kitchen = createStaff(StaffRole.KITCHEN, a);

        String body = grant(owner, kitchen, "CASHIER", b.getId()).andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int assignmentId = JsonPath.read(body, "$.id");
        assertThat((String) JsonPath.read(body, "$.scopeType")).isEqualTo("BRANCH");
        assertThat((Boolean) JsonPath.read(body, "$.effective")).isTrue();

        // The extra role works only at B; the primary kitchen role at A is kept, not replaced
        assertThat(permissionResolver.hasAtBranch(kitchen.getId(), b.getId(), Permission.PAYMENT_TAKE)).isTrue();
        assertThat(permissionResolver.hasAtBranch(kitchen.getId(), a.getId(), Permission.PAYMENT_TAKE)).isFalse();
        assertThat(permissionResolver.hasAtBranch(kitchen.getId(), a.getId(), Permission.KITCHEN_WORK)).isTrue();
        assertThat(permissionResolver.hasAtBranch(kitchen.getId(), b.getId(), Permission.KITCHEN_WORK)).isFalse();

        String list = mockMvc.perform(get("/staff/" + kitchen.getId() + "/assignments").with(as(owner)))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        List<String> roles = JsonPath.read(list, "$[*].role");
        assertThat(roles).containsExactlyInAnyOrder("CASHIER", "KITCHEN");

        mockMvc.perform(delete("/staff/" + kitchen.getId() + "/assignments/" + assignmentId).with(as(owner)))
            .andExpect(status().isOk());
        assertThat(permissionResolver.hasAtBranch(kitchen.getId(), b.getId(), Permission.PAYMENT_TAKE)).isFalse();
        assertThat(permissionResolver.hasAtBranch(kitchen.getId(), a.getId(), Permission.KITCHEN_WORK)).isTrue();

        // Revoking twice is refused; history stays
        mockMvc.perform(delete("/staff/" + kitchen.getId() + "/assignments/" + assignmentId).with(as(owner)))
            .andExpect(status().isConflict());

        List<String> actions = auditLogRepository.findAll().stream()
            .filter(l -> kitchen.getId().equals(l.getEntityId()) && "STAFF".equals(l.getEntityType()))
            .map(AuditLogEntity::getAction).toList();
        assertThat(actions).contains("STAFF_ROLE_ASSIGNED", "STAFF_ROLE_REVOKED");
    }

    @Test
    void branchManagerGrantsOnlyBranchTeamRolesAtTheirOwnBranch() throws Exception {
        BranchEntity a = createBranch(10);
        BranchEntity b = createBranch(10);
        StaffEntity owner = createStaff(StaffRole.OWNER, null);
        StaffEntity manager = createStaff(StaffRole.BRANCH_MANAGER, a);
        StaffEntity kitchen = createStaff(StaffRole.KITCHEN, a);
        StaffEntity otherManager = createStaff(StaffRole.BRANCH_MANAGER, a);
        grant(owner, manager, "BRANCH_MANAGER", a.getId()).andExpect(status().isConflict()); // already primary

        grant(manager, kitchen, "CASHIER", a.getId()).andExpect(status().isCreated());
        // Another branch, a role at or above their own, a chain role, or an account above the branch team
        grant(manager, kitchen, "KITCHEN", b.getId()).andExpect(status().isForbidden());
        grant(manager, kitchen, "BRANCH_MANAGER", a.getId()).andExpect(status().isForbidden());
        grant(manager, kitchen, "OWNER", null).andExpect(status().isForbidden());
        grant(manager, otherManager, "KITCHEN", a.getId()).andExpect(status().isForbidden());
    }

    @Test
    void separationOfDutiesAndValidation() throws Exception {
        BranchEntity a = createBranch(10);
        StaffEntity owner = createStaff(StaffRole.OWNER, null);
        StaffEntity kitchen = createStaff(StaffRole.KITCHEN, a);
        StaffEntity cashier = createStaff(StaffRole.CASHIER, a);

        grant(owner, owner, "CASHIER", a.getId()).andExpect(status().isForbidden());   // self-grant
        grant(kitchen, cashier, "KITCHEN", a.getId()).andExpect(status().isForbidden()); // no STAFF_MANAGE
        grant(owner, kitchen, "OWNER", a.getId()).andExpect(status().isBadRequest());    // chain role + branch
        grant(owner, kitchen, "CASHIER", null).andExpect(status().isBadRequest());      // branch role, no branch

        grant(owner, kitchen, "CASHIER", a.getId()).andExpect(status().isCreated());
        grant(owner, kitchen, "CASHIER", a.getId()).andExpect(status().isConflict());  // overlapping duplicate

        // The primary assignment follows the staff form and cannot be revoked here
        String list = mockMvc.perform(get("/staff/" + kitchen.getId() + "/assignments").with(as(owner)))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        List<Integer> primaryIds = JsonPath.read(list, "$[?(@.primary == true)].id");
        assertThat(primaryIds).hasSize(1);
        mockMvc.perform(delete("/staff/" + kitchen.getId() + "/assignments/" + primaryIds.get(0)).with(as(owner)))
            .andExpect(status().isConflict());

        // Staff of another branch cannot read the assignments
        BranchEntity b = createBranch(10);
        StaffEntity outsider = createStaff(StaffRole.BRANCH_MANAGER, b);
        mockMvc.perform(get("/staff/" + kitchen.getId() + "/assignments").with(as(outsider)))
            .andExpect(status().isForbidden());
        // ... but everyone reads their own
        mockMvc.perform(get("/staff/" + kitchen.getId() + "/assignments").with(as(kitchen)))
            .andExpect(status().isOk());
    }

    private ResultActions grant(StaffEntity actor, StaffEntity target, String role, Integer branchId) throws Exception {
        String json = "{\"role\":\"" + role + "\"" + (branchId != null ? ",\"branchId\":" + branchId : "") + "}";
        return mockMvc.perform(post("/staff/" + target.getId() + "/assignments").with(as(actor))
            .contentType(MediaType.APPLICATION_JSON).content(json));
    }
}
