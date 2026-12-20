package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.LoyaltyTier;
import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.CustomerEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.AuditLogRepository;
import com.savoris.repository.CustomerRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class CustomerAuthAndReviewTest extends IntegrationTestSupport {

    @Autowired private CustomerRepository customerRepository;
    @Autowired private AuditLogRepository auditLogRepository;

    private BranchEntity branch;
    private StaffEntity owner;
    private StaffEntity cashier;
    private int tableId;
    private MenuItemEntity pho;

    @BeforeEach
    void setUp() {
        branch = createBranch(null);
        owner = createStaff(StaffRole.OWNER, null);
        cashier = createStaff(StaffRole.CASHIER, branch);
        tableId = table(branch, 1);
        pho = createMenuItem("Phở Bò " + unique(), 120000);
    }

    @Test
    void customerRegistrationClaimsExistingLoyaltyProfile_andEnforcesStrictJwtIsolation() throws Exception {
        String phone = "09" + String.format("%08d", unique());

        // Pre-existing guest record from prior dine-in visits (no password yet)
        customerRepository.save(CustomerEntity.builder()
            .phone(phone)
            .fullName("Khách cũ")
            .points(250)
            .totalSpent(new BigDecimal("6000000"))
            .tier(LoyaltyTier.SILVER)
            .build());

        // Weak password is rejected by PasswordPolicy
        mockMvc.perform(post("/customer/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"" + phone + "\",\"fullName\":\"Nguyễn Minh Anh\",\"password\":\"12345678\"}"))
            .andExpect(status().isBadRequest());

        // Register claims existing customer row and preserves points + SILVER tier
        String regBody = mockMvc.perform(post("/customer/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"" + phone + "\",\"fullName\":\"Nguyễn Minh Anh\",\"email\":\"minh" + unique() + "@savoris.vn\",\"password\":\"SavorisPass99\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.accessToken").isNotEmpty())
            .andExpect(jsonPath("$.customer.points").value(250))
            .andExpect(jsonPath("$.customer.tier").value("SILVER"))
            .andReturn().getResponse().getContentAsString();
        String customerToken = JsonPath.read(regBody, "$.accessToken");

        // Duplicate registration with same phone is rejected
        mockMvc.perform(post("/customer/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"" + phone + "\",\"fullName\":\"Khác\",\"password\":\"AnotherPass99\"}"))
            .andExpect(status().isConflict());

        // Customer can read & update own profile and change password
        mockMvc.perform(get("/customer/me").header("Authorization", "Bearer " + customerToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.fullName").value("Nguyễn Minh Anh"));

        mockMvc.perform(put("/customer/me").header("Authorization", "Bearer " + customerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Minh Anh Updated\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.fullName").value("Minh Anh Updated"));

        mockMvc.perform(put("/customer/me/password").header("Authorization", "Bearer " + customerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"SavorisPass99\",\"newPassword\":\"NewStrongPass88\"}"))
            .andExpect(status().isNoContent());

        // Login with new password succeeds; old password fails
        mockMvc.perform(post("/customer/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"" + phone + "\",\"password\":\"SavorisPass99\"}"))
            .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/customer/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"" + phone + "\",\"password\":\"NewStrongPass88\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.accessToken").isNotEmpty());

        // STRICT ISOLATION: Customer JWT cannot reach any staff endpoints (403)
        mockMvc.perform(get("/branches").header("Authorization", "Bearer " + customerToken))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/staff").header("Authorization", "Bearer " + customerToken))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/orders/branch/" + branch.getId()).header("Authorization", "Bearer " + customerToken))
            .andExpect(status().isForbidden());

        // STRICT ISOLATION: Staff JWT cannot reach customer-only endpoints (403)
        mockMvc.perform(get("/customer/me").with(as(owner)))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/customer/me/orders").with(as(cashier)))
            .andExpect(status().isForbidden());

        // Unauthenticated cannot reach /customer/me (401)
        mockMvc.perform(get("/customer/me"))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void dishReviewsTrackVerifiedPurchase_enforceOwnership_andSupportStaffModerationAudit() throws Exception {
        String phoneA = "091" + String.format("%07d", unique());
        String phoneB = "092" + String.format("%07d", unique());

        String regA = mockMvc.perform(post("/customer/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"" + phoneA + "\",\"fullName\":\"Khách A\",\"password\":\"CustomerPass1\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        String tokenA = JsonPath.read(regA, "$.accessToken");
        Integer customerAId = JsonPath.read(regA, "$.customer.id");

        String regB = mockMvc.perform(post("/customer/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"" + phoneB + "\",\"fullName\":\"Khách B\",\"password\":\"CustomerPass2\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        String tokenB = JsonPath.read(regB, "$.accessToken");
        Integer customerBId = JsonPath.read(regB, "$.customer.id");

        // Customer A completes a real dine-in order containing pho (kitchen cooks -> POS serves, pays & completes)
        StaffEntity kitchen = createStaff(StaffRole.KITCHEN, branch);
        ensureCashSessionOpen(cashier);
        String orderBody = mockMvc.perform(post("/orders").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"orderType\":\"DINE_IN\",\"tableId\":" + tableId
                    + ",\"customerId\":" + customerAId
                    + ",\"items\":[{\"menuItemId\":" + pho.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int orderId = JsonPath.read(orderBody, "$.id");
        int itemId = JsonPath.read(orderBody, "$.items[0].id");
        Number total = JsonPath.read(orderBody, "$.totalAmount");

        mockMvc.perform(put("/kitchen/items/" + itemId + "/start").with(as(kitchen))).andExpect(status().isOk());
        mockMvc.perform(put("/kitchen/items/" + itemId + "/ready").with(as(kitchen))).andExpect(status().isOk());
        mockMvc.perform(put("/kitchen/items/" + itemId + "/served").with(as(cashier))).andExpect(status().isOk());

        ensureCashSessionOpen(cashier);
        mockMvc.perform(post("/payments").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + orderId + ",\"paymentMethod\":\"CASH\",\"cashReceived\":" + total + "}"))
            .andExpect(status().isCreated());
        mockMvc.perform(put("/orders/" + orderId + "/complete").with(as(cashier)))
            .andExpect(status().isOk());

        // Customer A sees their order; Customer B sees none
        mockMvc.perform(get("/customer/me/orders").header("Authorization", "Bearer " + tokenA))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].id").value(orderId));
        mockMvc.perform(get("/customer/me/orders").header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(0)));

        // Eligible-dishes check: Customer A has pho, Customer B has none
        mockMvc.perform(get("/customer/reviews/eligible-dishes").header("Authorization", "Bearer " + tokenA))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0]").value(pho.getId()));
        mockMvc.perform(get("/customer/reviews/eligible-dishes").header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(0)));

        // Customer B CANNOT review pho before purchasing & completing an order containing it
        mockMvc.perform(post("/customer/reviews").header("Authorization", "Bearer " + tokenB)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"menuItemId\":" + pho.getId() + ",\"rating\":3,\"comment\":\"Chưa mua thử\"}"))
            .andExpect(status().isForbidden());

        // Customer A reviews pho -> verifiedPurchase=true
        String revA = mockMvc.perform(post("/customer/reviews").header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"menuItemId\":" + pho.getId() + ",\"rating\":5,\"comment\":\"Tuyệt vời\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.verifiedPurchase").value(true))
            .andReturn().getResponse().getContentAsString();
        int reviewAId = JsonPath.read(revA, "$.id");

        // Customer B completes a takeaway order containing pho -> now eligible and can review
        String orderBBody = mockMvc.perform(post("/orders").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"orderType\":\"TAKEAWAY\",\"customerId\":" + customerBId
                    + ",\"items\":[{\"menuItemId\":" + pho.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int orderBId = JsonPath.read(orderBBody, "$.id");
        int itemBId = JsonPath.read(orderBBody, "$.items[0].id");
        Number totalB = JsonPath.read(orderBBody, "$.totalAmount");
        mockMvc.perform(put("/kitchen/items/" + itemBId + "/ready").with(as(kitchen))).andExpect(status().isOk());
        mockMvc.perform(post("/payments").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + orderBId + ",\"paymentMethod\":\"CASH\",\"cashReceived\":" + totalB + "}"))
            .andExpect(status().isCreated());
        mockMvc.perform(put("/orders/" + orderBId + "/takeaway/handover").with(as(cashier))).andExpect(status().isOk());

        String revB = mockMvc.perform(post("/customer/reviews").header("Authorization", "Bearer " + tokenB)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"menuItemId\":" + pho.getId() + ",\"rating\":3,\"comment\":\"Khá ổn\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.verifiedPurchase").value(true))
            .andReturn().getResponse().getContentAsString();
        int reviewBId = JsonPath.read(revB, "$.id");

        // Public feed & summary reflect average = (5 + 3) / 2 = 4.0
        mockMvc.perform(get("/public/reviews/dish/" + pho.getId()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.count").value(2))
            .andExpect(jsonPath("$.average").value(4.0))
            .andExpect(jsonPath("$.reviews", hasSize(2)));

        mockMvc.perform(get("/public/reviews/summary"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$['" + pho.getId() + "'].count").value(2))
            .andExpect(jsonPath("$['" + pho.getId() + "'].average").value(4.0));

        // Customer B cannot delete Customer A's review
        mockMvc.perform(delete("/customer/reviews/" + reviewAId).header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isForbidden());

        // POS cannot moderate reviews; Owner (CUSTOMER_MANAGE) hides review B with audit log
        mockMvc.perform(patch("/reviews/" + reviewBId + "/visibility").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"hidden\":true,\"note\":\"spam\"}"))
            .andExpect(status().isForbidden());

        mockMvc.perform(patch("/reviews/" + reviewBId + "/visibility").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"hidden\":true,\"note\":\"Spam content\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.hidden").value(true));

        // Public feed now excludes hidden review B (average becomes 5.0, count 1)
        mockMvc.perform(get("/public/reviews/dish/" + pho.getId()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.count").value(1))
            .andExpect(jsonPath("$.average").value(5.0));

        // Audit log recorded REVIEW_MODERATED
        assertThat(auditLogRepository.findAll())
            .anyMatch(a -> "REVIEW_MODERATED".equals(a.getAction()) && Integer.valueOf(reviewBId).equals(a.getEntityId()));

        // Customer A deletes own review cleanly
        mockMvc.perform(delete("/customer/reviews/" + reviewAId).header("Authorization", "Bearer " + tokenA))
            .andExpect(status().isNoContent());

        mockMvc.perform(get("/public/reviews/dish/" + pho.getId()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.count").value(0));
    }
}
