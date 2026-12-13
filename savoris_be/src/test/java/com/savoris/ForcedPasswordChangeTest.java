package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.AuditLogRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** SEC-002: a password someone else knows is replaced before the account can do anything. Real JWTs, no shortcuts. */
class ForcedPasswordChangeTest extends IntegrationTestSupport {

    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private AuditLogRepository auditLogRepository;

    @Test
    void aNewAccountChangesTheInitialPasswordBeforeWorking() throws Exception {
        BranchEntity a = createBranch(10);
        StaffEntity manager = createStaff(StaffRole.BRANCH_MANAGER, a);
        int n = unique();
        String username = "moi" + n;
        String created = mockMvc.perform(post("/staff").with(as(manager)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"M" + n + "\",\"fullName\":\"Nhân viên mới\",\"username\":\"" + username + "\","
                    + "\"email\":\"moi" + n + "@savoris.vn\",\"phone\":\"0911" + String.format("%06d", n) + "\",\"role\":\"CASHIER\","
                    + "\"branchId\":" + a.getId() + ",\"hourlyRate\":30000,\"password\":\"Welcome@123\"}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int staffId = JsonPath.read(created, "$.id");

        String session = login(username, "Welcome@123");
        assertThat((Boolean) JsonPath.read(session, "$.staff.mustChangePassword")).isTrue();
        String bearer = "Bearer " + JsonPath.read(session, "$.accessToken");

        // Only the own profile and the password change are open
        mockMvc.perform(get("/staff/" + staffId).header("Authorization", bearer))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("PASSWORD_CHANGE_REQUIRED"));
        mockMvc.perform(get("/auth/me").header("Authorization", bearer)).andExpect(status().isOk());

        // The rule applies to the new password: too weak, the username, a known default, or unchanged
        for (String weak : new String[] {"abcdefgh", username + "99", "savoris123", "Welcome@123"}) {
            mockMvc.perform(put("/auth/me/password").header("Authorization", bearer).contentType(MediaType.APPLICATION_JSON)
                    .content("{\"currentPassword\":\"Welcome@123\",\"newPassword\":\"" + weak + "\"}"))
                .andExpect(status().isBadRequest());
        }
        mockMvc.perform(put("/auth/me/password").header("Authorization", bearer).contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"Welcome@123\",\"newPassword\":\"Fresh2026x\"}"))
            .andExpect(status().is2xxSuccessful());

        String fresh = login(username, "Fresh2026x");
        assertThat((Boolean) JsonPath.read(fresh, "$.staff.mustChangePassword")).isFalse();
        mockMvc.perform(get("/staff/" + staffId).header("Authorization", "Bearer " + JsonPath.read(fresh, "$.accessToken")))
            .andExpect(status().isOk());

        // A reset by the manager makes the employee change it again
        mockMvc.perform(put("/staff/" + staffId + "/password").with(as(manager)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"newPassword\":\"Reset2026y\"}"))
            .andExpect(status().isNoContent());
        assertThat((Boolean) JsonPath.read(login(username, "Reset2026y"), "$.staff.mustChangePassword")).isTrue();
    }

    @Test
    void signingInWithTheOldSharedDefaultForcesAChange() throws Exception {
        BranchEntity a = createBranch(10);
        StaffEntity waiter = createStaff(StaffRole.WAITER, a);
        waiter.setPasswordHash(passwordEncoder.encode("savoris123"));
        staffRepository.save(waiter);

        String session = login(waiter.getUsername(), "savoris123");
        assertThat((Boolean) JsonPath.read(session, "$.staff.mustChangePassword")).isTrue();
        assertThat(auditLogRepository.findAll().stream()
            .filter(l -> "STAFF_PASSWORD_CHANGE_REQUIRED".equals(l.getAction()) && waiter.getId().equals(l.getEntityId())))
            .hasSize(1);
    }

    @Test
    void managersCannotHandOutWeakPasswords() throws Exception {
        BranchEntity a = createBranch(10);
        StaffEntity manager = createStaff(StaffRole.BRANCH_MANAGER, a);
        StaffEntity cashier = createStaff(StaffRole.CASHIER, a);
        for (String weak : new String[] {"savoris123", "12345678", "onlyletters"}) {
            mockMvc.perform(put("/staff/" + cashier.getId() + "/password").with(as(manager))
                    .contentType(MediaType.APPLICATION_JSON).content("{\"newPassword\":\"" + weak + "\"}"))
                .andExpect(status().isBadRequest());
        }
    }

    private String login(String username, String password) throws Exception {
        return mockMvc.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"" + username + "\",\"password\":\"" + password + "\"}"))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
    }
}
