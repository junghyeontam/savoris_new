package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.StaffRole;
import com.savoris.entity.AuditLogEntity;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.AuditLogRepository;
import com.savoris.security.RequestCorrelation;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Sensitive changes leave an audit line, tied to the request that made them. */
class AuditCoverageTest extends IntegrationTestSupport {

    @Autowired private AuditLogRepository auditLogRepository;

    @Test
    void changingTheAccountGuestsPayIntoIsAuditedWithTheRequestId() throws Exception {
        BranchEntity a = createBranch(10);
        StaffEntity owner = createStaff(StaffRole.OWNER, null);
        String requestId = "audit-test-" + unique();

        mockMvc.perform(put("/settings/branches/" + a.getId() + "/bank-account").with(as(owner))
                .header(RequestCorrelation.HEADER, requestId)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"bank\":\"MBBank\",\"accountNumber\":\"0123456789\",\"accountName\":\"SAVORIS\"}"))
            .andExpect(status().isOk())
            .andExpect(header().string(RequestCorrelation.HEADER, requestId));

        List<AuditLogEntity> lines = lines("SETTING_CHANGED", null).stream()
            .filter(l -> a.getId().equals(l.getBranchId())).toList();
        assertThat(lines).hasSize(3); // bank code, account number, account holder
        assertThat(lines).allSatisfy(l -> {
            assertThat(l.getStaffId()).isEqualTo(owner.getId());
            assertThat(l.getRequestId()).isEqualTo(requestId);
        });
        assertThat(lines.stream().map(l -> l.getNewValue().get("value").asText()))
            .contains("0123456789");

        // Saving the same values again is not a change and writes nothing more
        mockMvc.perform(put("/settings/branches/" + a.getId() + "/bank-account").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"bank\":\"MBBank\",\"accountNumber\":\"0123456789\",\"accountName\":\"SAVORIS\"}"))
            .andExpect(status().isOk());
        assertThat(lines("SETTING_CHANGED", null).stream().filter(l -> a.getId().equals(l.getBranchId()))).hasSize(3);
    }

    @Test
    void aRefusedLoginStaysOnRecordEvenThoughTheRequestRollsBack() throws Exception {
        BranchEntity a = createBranch(10);
        StaffEntity waiter = createStaff(StaffRole.WAITER, a);

        mockMvc.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"" + waiter.getUsername() + "\",\"password\":\"wrong-password-1\"}"))
            .andExpect(status().isUnauthorized());

        List<AuditLogEntity> failed = lines("STAFF_LOGIN_FAILED", waiter.getId());
        assertThat(failed).hasSize(1);
        assertThat(failed.get(0).getNewValue().get("reason").asText()).isEqualTo("BAD_PASSWORD");
        // The typed password is never stored
        assertThat(failed.get(0).getNewValue().toString()).doesNotContain("wrong-password-1");
    }

    @Test
    void sharedCatalogAndCustomerChangesAreAudited() throws Exception {
        BranchEntity a = createBranch(10);
        StaffEntity manager = createStaff(StaffRole.BRANCH_MANAGER, a);

        String supplier = mockMvc.perform(post("/suppliers").with(as(manager)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"NCC " + unique() + "\"}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        Integer supplierId = JsonPath.read(supplier, "$.id");
        mockMvc.perform(put("/suppliers/" + supplierId + "/deactivate").with(as(manager)))
            .andExpect(status().isOk());
        assertThat(lines("SUPPLIER_CREATED", supplierId)).hasSize(1);
        assertThat(lines("SUPPLIER_DEACTIVATED", supplierId)).hasSize(1);

        String phone = "09" + String.format("%08d", unique());
        String customer = mockMvc.perform(post("/customers").with(as(manager)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Khách A\",\"phone\":\"" + phone + "\"}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        Integer customerId = JsonPath.read(customer, "$.id");
        mockMvc.perform(put("/customers/" + customerId).with(as(manager)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Khách B\",\"phone\":\"" + phone + "\"}"))
            .andExpect(status().isOk());
        List<AuditLogEntity> updated = lines("CUSTOMER_UPDATED", customerId);
        assertThat(updated).hasSize(1);
        assertThat(updated.get(0).getOldValue().get("fullName").asText()).isEqualTo("Khách A");
        assertThat(updated.get(0).getNewValue().get("fullName").asText()).isEqualTo("Khách B");
        assertThat(updated.get(0).getStaffId()).isEqualTo(manager.getId());
    }

    private List<AuditLogEntity> lines(String action, Integer entityId) {
        return auditLogRepository.findAll().stream()
            .filter(l -> action.equals(l.getAction()))
            .filter(l -> entityId == null || entityId.equals(l.getEntityId()))
            .toList();
    }
}
