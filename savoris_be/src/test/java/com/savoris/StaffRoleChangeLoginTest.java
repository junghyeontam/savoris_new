package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.StaffEntity;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Verifies that creating, promoting, or demoting a staff account across any of the 4 roles
 * (CASHIER -> BRANCH_MANAGER -> OWNER -> KITCHEN) takes effect immediately on login and /auth/me
 * regardless of JVM vs PostgreSQL session timezone differences.
 */
class StaffRoleChangeLoginTest extends IntegrationTestSupport {

    private BranchEntity branch;
    private StaffEntity owner;

    @BeforeEach
    void setUp() {
        branch = createBranch(null);
        owner = createStaff(StaffRole.OWNER, null);
    }

    @Test
    void promotingAndDemotingAcrossAllRolesImmediatelyUpdatesLoginPermissions() throws Exception {
        long u = unique();
        String username = "promo_" + u;
        String password = "Savoris#Pass" + (u % 10000);

        // 1. Create CASHIER via API and immediately log in
        String createdJson = mockMvc.perform(post("/staff").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"code":"POS%d","fullName":"Nhân viên Test","username":"%s","password":"%s","role":"CASHIER","branchId":%d}
                    """.formatted(u % 100000, username, password, branch.getId())))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int staffId = JsonPath.read(createdJson, "$.id");

        List<String> cashierPerms = loginAndReadPermissions(username, password, "CASHIER");
        assertThat(cashierPerms).contains("ORDER_TAKE", "PAYMENT_TAKE").doesNotContain("DASHBOARD_VIEW", "CHAIN_SCOPE");

        // 2. Promote CASHIER -> BRANCH_MANAGER and immediately log in
        mockMvc.perform(put("/staff/" + staffId).with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fullName":"Nhân viên Test","role":"BRANCH_MANAGER","branchId":%d}
                    """.formatted(branch.getId())))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.role").value("BRANCH_MANAGER"));

        List<String> managerPerms = loginAndReadPermissions(username, password, "BRANCH_MANAGER");
        assertThat(managerPerms)
            .contains("DASHBOARD_VIEW", "APPROVAL_DECIDE", "HR_MANAGE", "STAFF_MANAGE")
            .doesNotContain("CHAIN_SCOPE", "BRANCH_MANAGE");

        // 3. Promote BRANCH_MANAGER -> OWNER (chain scope) and immediately log in
        mockMvc.perform(put("/staff/" + staffId).with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fullName":"Nhân viên Test","role":"OWNER","branchId":null}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.role").value("OWNER"));

        List<String> ownerPerms = loginAndReadPermissions(username, password, "OWNER");
        assertThat(ownerPerms).contains("CHAIN_SCOPE", "BRANCH_MANAGE", "DASHBOARD_VIEW");

        // 4. Demote OWNER -> KITCHEN (branch scope) and immediately log in
        mockMvc.perform(put("/staff/" + staffId).with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fullName":"Nhân viên Test","role":"KITCHEN","branchId":%d}
                    """.formatted(branch.getId())))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.role").value("KITCHEN"));

        List<String> kitchenPerms = loginAndReadPermissions(username, password, "KITCHEN");
        assertThat(kitchenPerms)
            .contains("KITCHEN_WORK", "KITCHEN_VIEW")
            .doesNotContain("DASHBOARD_VIEW", "ORDER_TAKE", "CHAIN_SCOPE", "APPROVAL_DECIDE");
    }

    private List<String> loginAndReadPermissions(String username, String password, String expectedRole) throws Exception {
        String loginJson = mockMvc.perform(post("/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"" + username + "\",\"password\":\"" + password + "\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.staff.role").value(expectedRole))
            .andReturn().getResponse().getContentAsString();

        String accessToken = JsonPath.read(loginJson, "$.accessToken");
        List<String> loginPerms = JsonPath.read(loginJson, "$.staff.permissions");

        String meJson = mockMvc.perform(get("/auth/me")
                .header("Authorization", "Bearer " + accessToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.role").value(expectedRole))
            .andReturn().getResponse().getContentAsString();

        List<String> mePerms = JsonPath.read(meJson, "$.permissions");
        assertThat(mePerms).containsExactlyInAnyOrderElementsOf(loginPerms);
        return loginPerms;
    }
}
