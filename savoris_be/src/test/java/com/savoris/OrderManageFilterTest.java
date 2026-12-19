package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.LoyaltyTier;
import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.CustomerEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.CustomerRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;

import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class OrderManageFilterTest extends IntegrationTestSupport {

    @Autowired private CustomerRepository customerRepository;
    @Autowired private JdbcTemplate jdbcTemplate;

    private BranchEntity branch;
    private StaffEntity manager;
    private StaffEntity cashier;
    private MenuItemEntity drink;
    private CustomerEntity member;

    @BeforeEach
    void setUp() {
        branch = createBranch(null);
        enableBranchTransfer(branch);
        manager = createStaff(StaffRole.BRANCH_MANAGER, branch);
        cashier = createStaff(StaffRole.CASHIER, branch);
        ensureCashSessionOpen(cashier);
        drink = createMenuItem("Trà đào cam sả " + unique(), 45000);
        // Set needsKitchen=false so POS orders can be cleanly paid/cancelled as ready-made items
        drink.setNeedsKitchen(false);
        drink = menuItemRepository.save(drink);

        member = customerRepository.save(CustomerEntity.builder()
            .phone("0988" + String.format("%06d", unique()))
            .fullName("Nguyễn Thành Viên " + unique())
            .points(0)
            .totalSpent(BigDecimal.ZERO)
            .tier(LoyaltyTier.BRONZE)
            .build());
    }

    @Test
    void manageOrdersFilters_memberEnrichment_paidExclusionAndDateValidation() throws Exception {
        // 1. Dine-in order attached to a registered customer (guestName/guestPhone empty in DB)
        String dineInJson = mockMvc.perform(post("/orders").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"orderType\":\"DINE_IN\",\"tableId\":" + table(branch, 1)
                    + ",\"customerId\":" + member.getId()
                    + ",\"items\":[{\"menuItemId\":" + drink.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int dineInId = JsonPath.read(dineInJson, "$.id");
        String dineInCode = JsonPath.read(dineInJson, "$.code");
        long dineInTotal = ((Number) JsonPath.read(dineInJson, "$.totalAmount")).longValue();
        pay(cashier, dineInId, dineInTotal).andExpect(status().isCreated());

        // 2. Pending takeaway order via public web (AWAITING_PAYMENT / PENDING / UNPAID)
        String webTakeawayJson = mockMvc.perform(post("/public/takeaway-orders")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId()
                    + ",\"guestName\":\"Trần Minh Anh\",\"guestPhone\":\"0912345678\",\"payMethod\":\"BANK_TRANSFER\""
                    + ",\"items\":[{\"menuItemId\":" + drink.getId() + ",\"quantity\":2}]}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        String pendingCode = JsonPath.read(webTakeawayJson, "$.code");

        // 3. Cancelled takeaway order (must NOT match paid=false because it is CANCELLED, not UNPAID)
        String cancelTakeawayJson = mockMvc.perform(post("/public/takeaway-orders")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId()
                    + ",\"guestName\":\"Khách Đã Hủy\",\"guestPhone\":\"0919998887\",\"payMethod\":\"BANK_TRANSFER\""
                    + ",\"items\":[{\"menuItemId\":" + drink.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int cancelOrderId = JsonPath.read(cancelTakeawayJson, "$.orderId");
        String cancelCode = JsonPath.read(cancelTakeawayJson, "$.code");
        mockMvc.perform(put("/orders/" + cancelOrderId + "/takeaway/reject").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"reason\":\"Khách đổi ý\"}"))
            .andExpect(status().isOk());

        // 4. Older takeaway order shifted 10 days back (outside default 7-day window)
        String oldTakeawayJson = mockMvc.perform(post("/orders").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "TAKEAWAY", null, dish(drink, 1))))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int oldOrderId = JsonPath.read(oldTakeawayJson, "$.id");
        String oldCode = JsonPath.read(oldTakeawayJson, "$.code");
        jdbcTemplate.update("UPDATE orders SET opened_at = ? WHERE id = ?",
            Timestamp.valueOf(LocalDateTime.now().minusDays(10)), oldOrderId);

        LocalDate today = LocalDate.now();
        String fromToday = today.minusDays(2).toString();
        String toToday = today.toString();

        // Search by member name finds the DINE_IN order with enriched member fullName & phone
        mockMvc.perform(get("/orders/manage")
                .param("from", fromToday).param("to", toToday)
                .param("search", member.getFullName())
                .with(as(manager)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.orders[*].code", hasItem(dineInCode)))
            .andExpect(jsonPath("$.orders[?(@.code=='" + dineInCode + "')].guestName", hasItem(member.getFullName())))
            .andExpect(jsonPath("$.orders[?(@.code=='" + dineInCode + "')].guestPhone", hasItem(member.getPhone())));

        // Summary stays consistent across date window even when filtering to DINE_IN
        mockMvc.perform(get("/orders/manage")
                .param("from", fromToday).param("to", toToday)
                .param("orderType", "DINE_IN")
                .with(as(manager)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.orders[*].code", hasItem(dineInCode)))
            .andExpect(jsonPath("$.orders[*].code", not(hasItem(pendingCode))))
            .andExpect(jsonPath("$.summary.totalOrders").value(3))
            .andExpect(jsonPath("$.summary.takeawayTotal").value(2))
            .andExpect(jsonPath("$.summary.takeawayPending").value(1))
            .andExpect(jsonPath("$.summary.takeawayCancelled").value(1));

        // paid=false returns UNPAID orders (pendingCode) and excludes PAID (dineInCode) & CANCELLED (cancelCode)
        mockMvc.perform(get("/orders/manage")
                .param("from", fromToday).param("to", toToday)
                .param("paid", "false")
                .with(as(manager)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.orders[*].code", hasItem(pendingCode)))
            .andExpect(jsonPath("$.orders[*].code", not(hasItem(dineInCode))))
            .andExpect(jsonPath("$.orders[*].code", not(hasItem(cancelCode))));

        // paid=true returns only PAID orders
        mockMvc.perform(get("/orders/manage")
                .param("from", fromToday).param("to", toToday)
                .param("paid", "true")
                .with(as(manager)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.orders[*].code", hasItem(dineInCode)))
            .andExpect(jsonPath("$.orders[*].code", not(hasItem(pendingCode))));

        // Status + takeawayStage filter
        mockMvc.perform(get("/orders/manage")
                .param("from", fromToday).param("to", toToday)
                .param("status", "AWAITING_PAYMENT")
                .param("takeawayStage", "PENDING")
                .with(as(manager)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.orders[*].code", hasItem(pendingCode)))
            .andExpect(jsonPath("$.orders[*].code", not(hasItem(dineInCode))));

        // Wide date range reveals oldOrderId, while recent range excludes it
        mockMvc.perform(get("/orders/manage")
                .param("from", fromToday).param("to", toToday)
                .with(as(manager)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.orders[*].code", not(hasItem(oldCode))));

        mockMvc.perform(get("/orders/manage")
                .param("from", today.minusDays(15).toString()).param("to", toToday)
                .with(as(manager)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.orders[*].code", hasItem(oldCode)));

        // Invalid range (from > to) -> 400 Bad Request
        mockMvc.perform(get("/orders/manage")
                .param("from", today.toString())
                .param("to", today.minusDays(3).toString())
                .with(as(manager)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }
}
