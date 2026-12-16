package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.AuditLogRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class SupportTicketTest extends IntegrationTestSupport {

    private static final String TOKEN = "X-Support-Token";

    @Autowired private AuditLogRepository auditLogRepository;

    @Test
    void theGuestFollowsTheirOwnConversationWithTheBranchThatHandlesIt() throws Exception {
        BranchEntity a = createBranch(10);
        BranchEntity b = createBranch(10);
        StaffEntity hostA = createStaff(StaffRole.CASHIER, a);
        StaffEntity hostB = createStaff(StaffRole.CASHIER, b);

        String created = open(a.getId(), phone()).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String code = JsonPath.read(created, "$.referenceCode");
        String token = JsonPath.read(created, "$.accessToken");
        assertThat(code).matches("HT\\d{6}-[A-Z2-9]{4}");

        // The request is the first message; only the right token reads it, and an unknown code looks the same
        mockMvc.perform(get("/public/support-tickets/" + code).header(TOKEN, token))
            .andExpect(status().isOk());
        String thread = mockMvc.perform(get("/public/support-tickets/" + code + "/messages").header(TOKEN, token))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<String>>read(thread, "$[*].senderType")).containsExactly("CUSTOMER");
        mockMvc.perform(get("/public/support-tickets/" + code + "/messages").header(TOKEN, "wrong"))
            .andExpect(status().isNotFound());
        mockMvc.perform(get("/public/support-tickets/" + code + "/messages")).andExpect(status().isNotFound());
        mockMvc.perform(get("/public/support-tickets/HT000000-ZZZZ/messages").header(TOKEN, token))
            .andExpect(status().isNotFound());

        int id = ticketId(hostA, code);
        // Another branch neither lists, reads nor changes it
        assertThat(codes(hostB)).doesNotContain(code);
        mockMvc.perform(get("/support-tickets/" + id + "/messages").with(as(hostB))).andExpect(status().isForbidden());
        mockMvc.perform(patch("/support-tickets/" + id).with(as(hostB)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"status\":\"IN_PROGRESS\"}")).andExpect(status().isForbidden());

        // Answering a waiting request takes it
        reply(hostA, id, "Chào anh/chị, em kiểm tra ngay ạ").andExpect(status().isOk());
        assertThat(ticketField(hostA, code, "status")).isEqualTo("IN_PROGRESS");
        assertThat((Integer) ticketField(hostA, code, "assignedStaffId")).isEqualTo(hostA.getId());

        // Resolved: staff cannot write until it is reopened, but the guest writing reopens it
        setStatus(hostA, id, "RESOLVED").andExpect(status().isOk());
        reply(hostA, id, "Thêm nữa").andExpect(status().isConflict());
        mockMvc.perform(post("/public/support-tickets/" + code + "/messages").header(TOKEN, token)
                .contentType(MediaType.APPLICATION_JSON).content("{\"body\":\"Vẫn chưa ổn ạ\"}"))
            .andExpect(status().isOk());
        assertThat(ticketField(hostA, code, "status")).isEqualTo("IN_PROGRESS");

        // The guest sees who wrote, never which staff member
        thread = mockMvc.perform(get("/public/support-tickets/" + code + "/messages").header(TOKEN, token))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<String>>read(thread, "$[*].senderType")).containsExactly("CUSTOMER", "STAFF", "CUSTOMER");
        assertThat(thread).doesNotContain("staffId").doesNotContain(String.valueOf(hostA.getUsername()));

        // Going back to OPEN by hand is not a staff action
        setStatus(hostA, id, "OPEN").andExpect(status().isBadRequest());
        assertThat(auditLogRepository.findAll().stream()
            .filter(l -> "SUPPORT_TICKET_STATUS_CHANGED".equals(l.getAction()) && l.getEntityId() == id)).hasSize(2);
    }

    @Test
    void aTicketWithoutBranchIsSharedUntilABranchTakesIt() throws Exception {
        BranchEntity a = createBranch(10);
        BranchEntity b = createBranch(10);
        StaffEntity cashierA = createStaff(StaffRole.CASHIER, a);
        StaffEntity hostB = createStaff(StaffRole.CASHIER, b);

        String created = open(null, phone()).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String code = JsonPath.read(created, "$.referenceCode");
        assertThat(codes(cashierA)).contains(code);
        assertThat(codes(hostB)).contains(code);

        int id = ticketId(cashierA, code);
        // Taking it for a branch where one does not handle support is refused
        mockMvc.perform(patch("/support-tickets/" + id).with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"status\":\"IN_PROGRESS\",\"branchId\":" + b.getId() + "}")).andExpect(status().isForbidden());
        setStatus(cashierA, id, "IN_PROGRESS").andExpect(status().isOk());
        assertThat((Integer) ticketField(cashierA, code, "branchId")).isEqualTo(a.getId());

        // Now it is branch A's
        assertThat(codes(hostB)).doesNotContain(code);
        reply(hostB, id, "?").andExpect(status().isForbidden());
    }

    @Test
    void onlySupportHandlersAndALimitPerPhone() throws Exception {
        BranchEntity a = createBranch(10);
        StaffEntity kitchen = createStaff(StaffRole.KITCHEN, a);
        mockMvc.perform(get("/support-tickets").with(as(kitchen))).andExpect(status().isForbidden());

        String phone = phone();
        for (int i = 0; i < 3; i++) {
            open(a.getId(), phone).andExpect(status().isCreated());
        }
        open(a.getId(), phone).andExpect(status().isTooManyRequests());
        // Spacing does not make it another number
        open(a.getId(), phone.substring(0, 4) + " " + phone.substring(4)).andExpect(status().isTooManyRequests());

        open(Integer.MAX_VALUE, phone()).andExpect(status().isNotFound()); // unknown branch
    }

    private ResultActions open(Integer branchId, String phone) throws Exception {
        String json = "{\"customerName\":\"Khách hỗ trợ\",\"customerPhone\":\"" + phone + "\","
            + (branchId != null ? "\"branchId\":" + branchId + "," : "")
            + "\"issue\":\"Tôi cần hỗ trợ về đơn hàng\"}";
        return mockMvc.perform(post("/public/support-tickets").contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private ResultActions reply(StaffEntity staff, int id, String body) throws Exception {
        return mockMvc.perform(post("/support-tickets/" + id + "/messages").with(as(staff))
            .contentType(MediaType.APPLICATION_JSON).content("{\"body\":\"" + body + "\"}"));
    }

    private ResultActions setStatus(StaffEntity staff, int id, String status) throws Exception {
        return mockMvc.perform(patch("/support-tickets/" + id).with(as(staff))
            .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"" + status + "\"}"));
    }

    private List<String> codes(StaffEntity staff) throws Exception {
        String list = mockMvc.perform(get("/support-tickets").with(as(staff)))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(list, "$[*].referenceCode");
    }

    private int ticketId(StaffEntity staff, String code) throws Exception {
        return (Integer) ticketField(staff, code, "id");
    }

    private Object ticketField(StaffEntity staff, String code, String field) throws Exception {
        String list = mockMvc.perform(get("/support-tickets").with(as(staff)))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        List<Object> values = JsonPath.read(list, "$[?(@.referenceCode == '" + code + "')]." + field);
        assertThat(values).hasSize(1);
        return values.get(0);
    }

    private static String phone() {
        return "09" + String.format("%08d", unique());
    }
}
