package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.StaffEntity;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

import static org.hamcrest.Matchers.greaterThan;
import static org.hamcrest.Matchers.notNullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Verifies end-to-end role handoffs for Web Takeaway (estimate -> customer link -> cashier pay ->
 * kitchen cook -> cashier handover & complete -> customer order history) and dine-in SERVE separation.
 */
class TakeawayAndRoleFlowTest extends IntegrationTestSupport {

    private BranchEntity branch;
    private StaffEntity cashier;
    private StaffEntity kitchen;
    private StaffEntity handheldPos;
    private int tableId;
    private MenuItemEntity pho;

    @BeforeEach
    void setUp() {
        branch = createBranch(null);
        cashier = createStaff(StaffRole.CASHIER, branch);
        kitchen = createStaff(StaffRole.KITCHEN, branch);
        handheldPos = createStaff(StaffRole.CASHIER, branch);
        tableId = table(branch, 1);
        pho = createMenuItem("Phở mang về " + unique(), 90000);
    }

    @Test
    void webTakeawayEndToEnd_estimateLinkCustomerPayCookHandoverComplete() throws Exception {
        String phone = "09" + String.format("%08d", unique());

        // 1. Registered customer signs up
        String authBody = mockMvc.perform(post("/customer/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"" + phone + "\",\"fullName\":\"Khách Mang Về\",\"password\":\"Secret123!\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        String customerToken = JsonPath.read(authBody, "$.accessToken");

        // 2. Public takeaway pickup estimate succeeds
        mockMvc.perform(post("/public/takeaway-orders/estimate")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"items\":[{\"menuItemId\":" + pho.getId() + ",\"quantity\":2}]}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.canAccept").value(true))
            .andExpect(jsonPath("$.estimatedMinutes", greaterThan(0)))
            .andExpect(jsonPath("$.pickupAt", notNullValue()));

        // 3. Customer places web takeaway order (CASH at counter)
        String placeBody = mockMvc.perform(post("/public/takeaway-orders")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Khách Mang Về\",\"guestPhone\":\"" + phone
                    + "\",\"payMethod\":\"CASH\",\"items\":[{\"menuItemId\":" + pho.getId() + ",\"quantity\":2}]}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.status").value("AWAITING_PAYMENT"))
            .andReturn().getResponse().getContentAsString();
        String code = JsonPath.read(placeBody, "$.code");

        // 4. Cashier sees the unpaid order (paid=false) and collects payment -> sent to kitchen
        String listBefore = mockMvc.perform(get("/orders/branch/" + branch.getId()).with(as(cashier)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].code").value(code))
            .andExpect(jsonPath("$[0].paid").value(false))
            .andExpect(jsonPath("$[0].customerId", notNullValue()))
            .andReturn().getResponse().getContentAsString();
        int orderId = JsonPath.read(listBefore, "$[0].id");
        int itemId = JsonPath.read(listBefore, "$[0].items[0].id");
        int totalAmount = ((Number) JsonPath.read(listBefore, "$[0].totalAmount")).intValue();

        ensureCashSessionOpen(cashier);
        mockMvc.perform(post("/payments").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + orderId + ",\"paymentMethod\":\"CASH\",\"cashReceived\":" + totalAmount + "}"))
            .andExpect(status().isCreated());

        // Cashier reloads open orders: paid=true is persisted from server
        mockMvc.perform(get("/orders/branch/" + branch.getId()).with(as(cashier)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].status").value("OPEN"))
            .andExpect(jsonPath("$[0].paid").value(true));

        // 5. Kitchen starts and marks ready
        mockMvc.perform(put("/kitchen/items/" + itemId + "/start").with(as(kitchen)))
            .andExpect(status().isOk());
        mockMvc.perform(put("/kitchen/items/" + itemId + "/ready").with(as(kitchen)))
            .andExpect(status().isOk());

        // 6. Cashier hands over ready takeaway item and completes the order
        mockMvc.perform(put("/kitchen/items/" + itemId + "/served").with(as(cashier)))
            .andExpect(status().isOk());
        mockMvc.perform(put("/orders/" + orderId + "/complete").with(as(cashier)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("COMPLETED"));

        // 7. Customer sees completed order in /customer/me/orders
        mockMvc.perform(get("/customer/me/orders").header("Authorization", "Bearer " + customerToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].code").value(code))
            .andExpect(jsonPath("$[0].status").value("COMPLETED"));
    }

    @Test
    void posAccountsServeDineInItems_whileKitchenCannotServeDineIn() throws Exception {
        ensureCashSessionOpen(cashier);
        // Handheld POS creates DINE_IN order once branch cash session is open
        String orderJson = mockMvc.perform(post("/orders").with(as(handheldPos))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"orderType\":\"DINE_IN\",\"tableId\":" + tableId
                    + ",\"items\":[{\"menuItemId\":" + pho.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int itemId = JsonPath.read(orderJson, "$.items[0].id");

        mockMvc.perform(put("/kitchen/items/" + itemId + "/start").with(as(kitchen))).andExpect(status().isOk());
        mockMvc.perform(put("/kitchen/items/" + itemId + "/ready").with(as(kitchen))).andExpect(status().isOk());

        // Kitchen cannot serve DINE_IN tables
        mockMvc.perform(put("/kitchen/items/" + itemId + "/served").with(as(kitchen)))
            .andExpect(status().isForbidden());

        // Handheld POS (or primary POS) can serve table item
        mockMvc.perform(put("/kitchen/items/" + itemId + "/served").with(as(handheldPos)))
            .andExpect(status().isOk());
    }

    @Test
    void cashierCanCreateCounterTakeawayAndDineInAfterCashSession_whileDeliveryRejected() throws Exception {
        // Blocked before cash session opened
        mockMvc.perform(post("/orders").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"orderType\":\"TAKEAWAY\",\"items\":[{\"menuItemId\":" + pho.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isConflict());

        ensureCashSessionOpen(cashier);
        // Cashier creates a counter TAKEAWAY order
        String orderJson = mockMvc.perform(post("/orders").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"orderType\":\"TAKEAWAY\",\"notes\":\"Khách mua tại quầy\",\"items\":[{\"menuItemId\":" + pho.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.orderType").value("TAKEAWAY"))
            .andReturn().getResponse().getContentAsString();
        int orderId = JsonPath.read(orderJson, "$.id");
        int totalAmount = ((Number) JsonPath.read(orderJson, "$.totalAmount")).intValue();

        // Cashier immediately collects CASH at the counter
        mockMvc.perform(post("/payments").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + orderId + ",\"paymentMethod\":\"CASH\",\"cashReceived\":" + (totalAmount + 20000) + "}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.method").value("CASH"))
            .andExpect(jsonPath("$.changeAmount").value(20000));

        // Consolidated CASHIER (Máy POS Quầy) is now allowed to open DINE_IN table orders
        mockMvc.perform(post("/orders").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"orderType\":\"DINE_IN\",\"tableId\":" + tableId
                    + ",\"items\":[{\"menuItemId\":" + pho.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated());

        // Retired DELIVERY order type is rejected
        mockMvc.perform(post("/orders").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"orderType\":\"DELIVERY\",\"items\":[{\"menuItemId\":" + pho.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }
}
