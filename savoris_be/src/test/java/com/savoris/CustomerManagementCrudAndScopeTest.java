package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.OrderStatus;
import com.savoris.constant.OrderType;
import com.savoris.constant.StaffRole;
import com.savoris.entity.AuditLogEntity;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.OrderEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.AuditLogRepository;
import com.savoris.repository.CustomerRepository;
import com.savoris.repository.OrderRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class CustomerManagementCrudAndScopeTest extends IntegrationTestSupport {

    @Autowired private CustomerRepository customerRepository;
    @Autowired private OrderRepository orderRepository;
    @Autowired private AuditLogRepository auditLogRepository;

    private BranchEntity branchA;
    private BranchEntity branchB;
    private StaffEntity owner;
    private StaffEntity managerA;
    private StaffEntity managerB;

    @BeforeEach
    void setUp() {
        branchA = createBranch(null);
        branchB = createBranch(null);
        owner = createStaff(StaffRole.OWNER, null);
        managerA = createStaff(StaffRole.BRANCH_MANAGER, branchA);
        managerB = createStaff(StaffRole.BRANCH_MANAGER, branchB);
    }

    private String uniquePhone() {
        return "09" + String.format("%08d", unique());
    }

    @Test
    void createCustomerWithPassword_allowsImmediateCustomerPortalLogin_andNeverLogsPlaintextPassword() throws Exception {
        String phone = uniquePhone();
        String email = "member" + unique() + "@savoris.vn";
        String secretPw = "SavorisMember2026";

        String created = mockMvc.perform(post("/customers").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Nguyễn Hội Viên\",\"phone\":\"" + phone + "\",\"email\":\"" + email
                    + "\",\"password\":\"" + secretPw + "\",\"registeredBranchId\":" + branchA.getId() + "}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.hasAccount").value(true))
            .andExpect(jsonPath("$.registeredBranchId").value(branchA.getId()))
            .andExpect(jsonPath("$.registeredBranchName", containsString(branchA.getCode())))
            .andReturn().getResponse().getContentAsString();

        Integer customerId = JsonPath.read(created, "$.id");

        // Customer logs in immediately on the public customer portal using the created phone & password
        mockMvc.perform(post("/customer/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"" + phone + "\",\"password\":\"" + secretPw + "\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.accessToken").isNotEmpty())
            .andExpect(jsonPath("$.customer.id").value(customerId));

        // Audit log records creation with branchId + byOwner, without plaintext password
        List<AuditLogEntity> logs = auditLogRepository.findAll().stream()
            .filter(l -> "CUSTOMER_CREATED".equals(l.getAction()) && customerId.equals(l.getEntityId()))
            .toList();
        assertThat(logs).hasSize(1);
        assertThat(logs.get(0).getBranchId()).isEqualTo(branchA.getId());
        assertThat(logs.get(0).getByOwner()).isTrue();
        assertThat(logs.get(0).getNewValue().toString()).doesNotContain(secretPw);

        // Weak password is rejected
        mockMvc.perform(post("/customers").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Yếu Mật Khẩu\",\"phone\":\"" + uniquePhone() + "\",\"password\":\"12345678\"}"))
            .andExpect(status().isBadRequest());

        // Password containing phone is rejected
        String phone2 = uniquePhone();
        mockMvc.perform(post("/customers").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Trùng SĐT\",\"phone\":\"" + phone2 + "\",\"password\":\"abc" + phone2 + "\"}"))
            .andExpect(status().isBadRequest());

        // Duplicate phone returns 409 CONFLICT
        mockMvc.perform(post("/customers").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Trùng SĐT\",\"phone\":\"" + phone + "\",\"password\":\"" + secretPw + "\"}"))
            .andExpect(status().isConflict());

        // Duplicate email returns 409 DUPLICATE_EMAIL
        mockMvc.perform(post("/customers").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Trùng Email\",\"phone\":\"" + uniquePhone() + "\",\"email\":\"" + email
                    + "\",\"password\":\"" + secretPw + "\"}"))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("DUPLICATE_EMAIL"));
    }

    @Test
    void branchIsolation_andOwnerChainAndBranchFiltering() throws Exception {
        String phoneA = uniquePhone();
        String emailA = "branch.a." + unique() + "@savoris.vn";
        String phoneB = uniquePhone();

        // Manager A attempts to spoof registeredBranchId=branchB -> backend forces branchA
        String resA = mockMvc.perform(post("/customers").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Khách Chi Nhánh A\",\"phone\":\"" + phoneA + "\",\"email\":\"" + emailA
                    + "\",\"password\":\"SavorisPass9\",\"registeredBranchId\":" + branchB.getId() + "}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.registeredBranchId").value(branchA.getId()))
            .andReturn().getResponse().getContentAsString();
        Integer custA = JsonPath.read(resA, "$.id");

        String resB = mockMvc.perform(post("/customers").with(as(managerB))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Khách Chi Nhánh B\",\"phone\":\"" + phoneB + "\",\"password\":\"SavorisPass9\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.registeredBranchId").value(branchB.getId()))
            .andReturn().getResponse().getContentAsString();
        Integer custB = JsonPath.read(resB, "$.id");

        // OWNER sees both chain-wide
        mockMvc.perform(get("/customers/search").with(as(owner)).param("q", ""))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].id", hasItem(custA)))
            .andExpect(jsonPath("$[*].id", hasItem(custB)));

        // OWNER filters by branchA -> sees custA, not custB
        mockMvc.perform(get("/customers/search").with(as(owner)).param("q", "").param("branchId", String.valueOf(branchA.getId())))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].id", hasItem(custA)))
            .andExpect(jsonPath("$[*].id", not(hasItem(custB))));

        // Search works by phone and email
        mockMvc.perform(get("/customers/search").with(as(owner)).param("q", phoneA))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].id", hasItem(custA)));
        mockMvc.perform(get("/customers/search").with(as(owner)).param("q", emailA))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].id", hasItem(custA)));

        // Branch manager requesting another branch gets 403
        mockMvc.perform(get("/customers/search").with(as(managerA)).param("q", "").param("branchId", String.valueOf(branchB.getId())))
            .andExpect(status().isForbidden());

        // Branch manager cannot edit or reset password of a customer outside their branch
        mockMvc.perform(put("/customers/" + custB).with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Sửa Trái Phép\",\"phone\":\"" + phoneB + "\"}"))
            .andExpect(status().isForbidden());
        mockMvc.perform(put("/customers/" + custB + "/password").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"password\":\"SavorisNew99\"}"))
            .andExpect(status().isForbidden());

        // Cross-branch VIP lookup by exact phone remains available at POS
        mockMvc.perform(get("/customers/by-phone").with(as(managerA)).param("phone", phoneB))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(custB));

        // When custA dines at branchB, OWNER filtering by branchB now sees custA too
        OrderEntity orderAtB = OrderEntity.builder()
            .code("ORD-CUST-" + unique())
            .branchId(branchB.getId())
            .type(OrderType.DINE_IN)
            .customerId(custA)
            .status(OrderStatus.OPEN)
            .subtotal(BigDecimal.ZERO)
            .discountAmount(BigDecimal.ZERO)
            .pointsUsed(0)
            .vatAmount(BigDecimal.ZERO)
            .totalAmount(BigDecimal.ZERO)
            .build();
        orderRepository.saveAndFlush(orderAtB);

        mockMvc.perform(get("/customers/search").with(as(owner)).param("q", "").param("branchId", String.valueOf(branchB.getId())))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].id", hasItem(custA)))
            .andExpect(jsonPath("$[*].id", hasItem(custB)));
    }

    @Test
    void editCustomer_normalizesBlankEmail_updatesPhone_andResetsPassword() throws Exception {
        String p1 = uniquePhone();
        String p2 = uniquePhone();
        String updatedPhone = uniquePhone();
        String oldPw = "OldPass2026";
        String newPw = "NewPass2026";

        String c1 = mockMvc.perform(post("/customers").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Hội Viên 1\",\"phone\":\"" + p1 + "\",\"email\":\"one" + unique()
                    + "@savoris.vn\",\"password\":\"" + oldPw + "\",\"registeredBranchId\":" + branchA.getId() + "}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        Integer id1 = JsonPath.read(c1, "$.id");

        String c2 = mockMvc.perform(post("/customers").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Hội Viên 2\",\"phone\":\"" + p2 + "\",\"email\":\"\",\"password\":\"" + oldPw + "\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.email").doesNotExist())
            .andReturn().getResponse().getContentAsString();
        Integer id2 = JsonPath.read(c2, "$.id");

        // Edit c1 with blank email ("") + new phone + new branchB; edit c2 with blank email ("") -> no unique collision on ""
        mockMvc.perform(put("/customers/" + id1).with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Hội Viên 1 Đã Sửa\",\"phone\":\"" + updatedPhone + "\",\"email\":\"\",\"registeredBranchId\":"
                    + branchB.getId() + "}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.fullName").value("Hội Viên 1 Đã Sửa"))
            .andExpect(jsonPath("$.phone").value(updatedPhone))
            .andExpect(jsonPath("$.email").doesNotExist())
            .andExpect(jsonPath("$.registeredBranchId").value(branchB.getId()));

        mockMvc.perform(put("/customers/" + id2).with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Hội Viên 2 Đã Sửa\",\"phone\":\"" + p2 + "\",\"email\":\"\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.email").doesNotExist());

        // Reset password of c1 -> old fails, new succeeds, audit never stores plaintext
        mockMvc.perform(put("/customers/" + id1 + "/password").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"password\":\"" + newPw + "\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.hasAccount").value(true));

        mockMvc.perform(post("/customer/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"" + updatedPhone + "\",\"password\":\"" + oldPw + "\"}"))
            .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/customer/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"" + updatedPhone + "\",\"password\":\"" + newPw + "\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.customer.id").value(id1));

        List<AuditLogEntity> pwLogs = auditLogRepository.findAll().stream()
            .filter(l -> "CUSTOMER_PASSWORD_UPDATED".equals(l.getAction()) && id1.equals(l.getEntityId()))
            .toList();
        assertThat(pwLogs).hasSize(1);
        assertThat(pwLogs.get(0).getNewValue().toString()).doesNotContain(newPw);
    }

    @Test
    void deleteCustomer_blocksLinkedHistoryWith409_andAllowsCleanDeleteByOwnerOnly() throws Exception {
        String linkedPhone = uniquePhone();
        String cleanPhone = uniquePhone();

        String linkedJson = mockMvc.perform(post("/customers").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Có Đơn Hàng\",\"phone\":\"" + linkedPhone + "\",\"password\":\"SavorisPass9\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        Integer linkedId = JsonPath.read(linkedJson, "$.id");

        orderRepository.saveAndFlush(OrderEntity.builder()
            .code("ORD-DEL-" + unique())
            .branchId(branchA.getId())
            .type(OrderType.DINE_IN)
            .customerId(linkedId)
            .status(OrderStatus.OPEN)
            .subtotal(BigDecimal.ZERO)
            .discountAmount(BigDecimal.ZERO)
            .pointsUsed(0)
            .vatAmount(BigDecimal.ZERO)
            .totalAmount(BigDecimal.ZERO)
            .build());

        // Linked customer returns clean 409 INVALID_STATE instead of crashing with FK violation
        mockMvc.perform(delete("/customers/" + linkedId).with(as(owner)))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("INVALID_STATE"))
            .andExpect(jsonPath("$.message", containsString("Không thể xóa khách hàng")));
        assertThat(customerRepository.existsById(linkedId)).isTrue();

        String cleanJson = mockMvc.perform(post("/customers").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Chưa Giao Dịch\",\"phone\":\"" + cleanPhone + "\",\"password\":\"SavorisPass9\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        Integer cleanId = JsonPath.read(cleanJson, "$.id");

        // Manager cannot delete
        mockMvc.perform(delete("/customers/" + cleanId).with(as(managerA)))
            .andExpect(status().isForbidden());

        // Owner deletes cleanly and writes CUSTOMER_DELETED audit log
        mockMvc.perform(delete("/customers/" + cleanId).with(as(owner)))
            .andExpect(status().isNoContent());
        assertThat(customerRepository.existsById(cleanId)).isFalse();
        assertThat(auditLogRepository.findAll().stream()
            .filter(l -> "CUSTOMER_DELETED".equals(l.getAction()) && cleanId.equals(l.getEntityId()))
            .count()).isEqualTo(1);
    }
}
