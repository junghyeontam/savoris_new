package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.KitchenStation;
import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.ReservationEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.ReservationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * End-to-end verification of the consolidated 4-role workflow (OWNER, BRANCH_MANAGER, CASHIER, KITCHEN),
 * multi-POS cash-session enforcement, and live synchronization between public website endpoints and the admin portal.
 */
class ConsolidatedRolesAndWebSyncTest extends IntegrationTestSupport {

    @Autowired private ReservationRepository reservationRepository;

    private BranchEntity branch;
    private StaffEntity owner;
    private StaffEntity manager;
    private StaffEntity cashier;
    private StaffEntity handheldPos;
    private StaffEntity kitchen;
    private MenuItemEntity food;
    private MenuItemEntity drink;
    private int tableId;

    @BeforeEach
    void setUp() {
        branch = createBranch(null);
        enableBranchTransfer(branch);
        owner = createStaff(StaffRole.OWNER, null);
        manager = createStaff(StaffRole.BRANCH_MANAGER, branch);
        cashier = createStaff(StaffRole.CASHIER, branch);
        handheldPos = createStaff(StaffRole.CASHIER, branch);
        kitchen = createStaff(StaffRole.KITCHEN, branch);

        food = createMenuItem("Bún chả " + unique(), 80000);
        drink = createMenuItem("Trà đào " + unique(), 40000);
        drink.setStation(KitchenStation.BAR);
        menuItemRepository.save(drink);

        tableId = table(branch, 1);
    }

    @Test
    void consolidatedDineInFlowAcrossAllFiveRolesAndPublicBooking() throws Exception {
        String today = LocalDate.now().toString();
        String bookingAt = LocalDate.now().plusDays(1).atTime(19, 0).toString();
        String guestPhone = "09" + String.format("%08d", unique());

        // 1. Guest books a table from public website
        String resJson = mockMvc.perform(post("/reservations/guest")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Anh Tuấn\",\"guestPhone\":\"" + guestPhone
                    + "\",\"reservationDate\":\"" + bookingAt + "\",\"numberOfGuests\":2}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.status").value("PENDING"))
            .andReturn().getResponse().getContentAsString();
        int reservationId = JsonPath.read(resJson, "$.id");

        // Simulate arriving on booking day so check-in & seating pass at any hour
        ReservationEntity resEntity = reservationRepository.findById(reservationId).orElseThrow();
        resEntity.setReservedAt(LocalDateTime.now().withSecond(0).withNano(0));
        reservationRepository.save(resEntity);

        // 2. Main POS (Máy POS Quầy) confirms, checks in, seats guests, and opens branch cash session
        mockMvc.perform(put("/reservations/" + reservationId + "/confirm").with(as(cashier)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("CONFIRMED"));
        mockMvc.perform(put("/reservations/" + reservationId + "/check-in").with(as(cashier)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("CHECKED_IN"));
        mockMvc.perform(put("/reservations/" + reservationId + "/seat").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"tableId\":" + tableId + "}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("SEATED"));

        // Must fail before any cash session is opened in branch
        mockMvc.perform(post("/orders").with(as(handheldPos))
                .contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "DINE_IN", tableId, dish(food, 1), dish(drink, 1))))
            .andExpect(status().isConflict());

        ensureCashSessionOpen(cashier);

        // 3. Handheld POS (same branch, no own cash session yet) opens dine-in order with 1 food (KITCHEN) + 1 drink (BAR)
        String orderJson = mockMvc.perform(post("/orders").with(as(handheldPos))
                .contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "DINE_IN", tableId, dish(food, 1), dish(drink, 1))))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int orderId = JsonPath.read(orderJson, "$.id");
        List<Integer> itemIds = JsonPath.read(orderJson, "$.items[*].id");

        // 4. Merged KITCHEN (Bếp & Quầy bar) sees both stations by default, and can filter KITCHEN vs BAR
        String allQueue = mockMvc.perform(get("/kitchen/branches/" + branch.getId() + "/queue").with(as(kitchen)))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<String>>read(allQueue, "$[*].itemName")).containsExactlyInAnyOrder(food.getName(), drink.getName());

        String onlyKitchen = mockMvc.perform(get("/kitchen/branches/" + branch.getId() + "/queue?station=KITCHEN").with(as(kitchen)))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<String>>read(onlyKitchen, "$[*].itemName")).containsExactly(food.getName());

        String onlyBar = mockMvc.perform(get("/kitchen/branches/" + branch.getId() + "/queue?station=BAR").with(as(kitchen)))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<String>>read(onlyBar, "$[*].itemName")).containsExactly(drink.getName());

        for (Integer itemId : itemIds) {
            mockMvc.perform(put("/kitchen/items/" + itemId + "/start").with(as(kitchen))).andExpect(status().isOk());
            mockMvc.perform(put("/kitchen/items/" + itemId + "/ready").with(as(kitchen))).andExpect(status().isOk());
        }

        // 5. Handheld POS serves items; obsolete /request-bill endpoint is gone
        for (Integer itemId : itemIds) {
            mockMvc.perform(put("/kitchen/items/" + itemId + "/served").with(as(handheldPos))).andExpect(status().isOk());
        }
        mockMvc.perform(put("/orders/" + orderId + "/request-bill").with(as(cashier)))
            .andExpect(status().is4xxClientError());

        // 6. CASHIER requests 15% discount (exceeds 10% threshold) -> must NOT self-approve; BRANCH_MANAGER approves
        mockMvc.perform(put("/orders/" + orderId + "/discount").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"percent\":15,\"reason\":\"Khách VIP\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.pendingApprovals[0]").value("DISCOUNT"));

        String approvalsJson = mockMvc.perform(get("/approvals").with(as(manager)))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        int approvalId = JsonPath.<List<Integer>>read(approvalsJson, "$[?(@.orderId == " + orderId + ")].id").get(0);

        mockMvc.perform(put("/approvals/" + approvalId + "/approve").with(as(cashier)))
            .andExpect(status().isForbidden());
        mockMvc.perform(put("/approvals/" + approvalId + "/approve").with(as(manager))
                .contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"Đồng ý\"}"))
            .andExpect(status().isOk());

        String updatedOrder = mockMvc.perform(get("/orders/" + orderId).with(as(cashier)))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        long finalTotal = ((Number) JsonPath.read(updatedOrder, "$.totalAmount")).longValue();

        // 7. Handheld without its own cash session cannot collect payment (409), while Main POS collects -> OWNER reads reports
        mockMvc.perform(post("/payments").with(as(handheldPos))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + orderId + ",\"paymentMethod\":\"CASH\",\"cashReceived\":" + finalTotal + "}"))
            .andExpect(status().isConflict());
        ensureCashSessionOpen(cashier);
        mockMvc.perform(post("/payments").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + orderId + ",\"paymentMethod\":\"CASH\",\"cashReceived\":" + finalTotal + "}"))
            .andExpect(status().isCreated());

        mockMvc.perform(get("/payments").with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[?(@.orderId == " + orderId + ")].amount").value((int) finalTotal));
        mockMvc.perform(get("/reports/revenue?from=" + today + "&to=" + today).with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.totals.invoices").isNumber());
        mockMvc.perform(post("/payments").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + orderId + ",\"paymentMethod\":\"CASH\",\"cashReceived\":" + finalTotal + "}"))
            .andExpect(status().isForbidden());
    }

    @Test
    void publicWebTakeawaySupportReviewsAndSoldOutStaySyncedWithAdmin() throws Exception {
        // 1. Public takeaway -> Admin orders & billing -> Kitchen prep -> Completed on public tracker
        String phone = "09" + String.format("%08d", unique());
        String placeJson = mockMvc.perform(post("/public/takeaway-orders")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Chị Lan\",\"guestPhone\":\"" + phone
                    + "\",\"payMethod\":\"BANK_TRANSFER\",\"items\":["
                    + "{\"menuItemId\":" + food.getId() + ",\"quantity\":1},"
                    + "{\"menuItemId\":" + drink.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int orderId = JsonPath.read(placeJson, "$.orderId");
        String code = JsonPath.read(placeJson, "$.code");
        String token = JsonPath.read(placeJson, "$.token");

        // Visible on admin order management for CASHIER, BRANCH_MANAGER, and OWNER
        mockMvc.perform(get("/orders/manage?orderType=TAKEAWAY").with(as(cashier)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.orders[*].code", hasItem(code)));
        mockMvc.perform(get("/orders/manage?orderType=TAKEAWAY").with(as(manager)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.orders[*].code", hasItem(code)));
        mockMvc.perform(get("/orders/manage?orderType=TAKEAWAY").with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.orders[*].code", hasItem(code)));

        // OWNER cannot mutate takeaway (view-only); CASHIER cannot send unpaid transfer order to kitchen before confirming payment
        mockMvc.perform(put("/orders/" + orderId + "/takeaway/confirm").with(as(owner)))
            .andExpect(status().isForbidden());
        mockMvc.perform(put("/orders/" + orderId + "/takeaway/confirm").with(as(cashier)))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("ORDER_NOT_PAID"));

        payTransfer(cashier, orderId).andExpect(status().isCreated());
        String confirmedJson = mockMvc.perform(get("/orders/" + orderId).with(as(cashier)))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        List<Integer> itemIds = JsonPath.read(confirmedJson, "$.items[*].id");

        // KITCHEN prepares both food & drink items -> auto-advances to READY_FOR_PICKUP
        for (Integer id : itemIds) {
            mockMvc.perform(put("/kitchen/items/" + id + "/start").with(as(kitchen))).andExpect(status().isOk());
            mockMvc.perform(put("/kitchen/items/" + id + "/ready").with(as(kitchen))).andExpect(status().isOk());
        }
        mockMvc.perform(get("/public/takeaway-orders/" + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.takeawayStage").value("READY_FOR_PICKUP"));
        mockMvc.perform(put("/orders/" + orderId + "/takeaway/dispatch").with(as(cashier)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.takeawayStage").value("HANDED_OVER"));
        mockMvc.perform(post("/public/takeaway-orders/" + token + "/confirm-received"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("COMPLETED"));

        mockMvc.perform(get("/public/takeaway-orders/" + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.takeawayStage").value("COMPLETED"))
            .andExpect(jsonPath("$.paid").value(true));

        // 2. Kitchen sold-out toggle syncs immediately to public branch menu & blocks web takeaway
        mockMvc.perform(put("/branches/" + branch.getId() + "/menu/" + drink.getId() + "/availability").with(as(kitchen))
                .contentType(MediaType.APPLICATION_JSON).content("{\"available\":false}"))
            .andExpect(status().isOk());
        mockMvc.perform(get("/public/branches/" + branch.getId() + "/menu"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.menu[?(@.menuItemId == " + drink.getId() + ")].available", hasItem(false)));
        mockMvc.perform(post("/public/takeaway-orders")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Khách\",\"guestPhone\":\"0911223344\","
                    + "\"payMethod\":\"BANK_TRANSFER\",\"items\":[{\"menuItemId\":" + drink.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isConflict());

        // 3. Public support ticket <-> CASHIER inbox sync
        String ticketJson = mockMvc.perform(post("/public/support-tickets")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"customerName\":\"Anh Bình\",\"customerPhone\":\"09"
                    + String.format("%08d", unique()) + "\",\"issue\":\"Xin hỏi hóa đơn\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        String ticketCode = JsonPath.read(ticketJson, "$.referenceCode");
        String supportToken = JsonPath.read(ticketJson, "$.accessToken");

        String listJson = mockMvc.perform(get("/support-tickets").with(as(cashier)))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        int ticketId = JsonPath.<List<Integer>>read(listJson, "$[?(@.referenceCode == '" + ticketCode + "')].id").get(0);

        mockMvc.perform(post("/support-tickets/" + ticketId + "/messages").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"body\":\"Quầy thu ngân đã tiếp nhận và kiểm tra cho anh ạ\"}"))
            .andExpect(status().isOk());
        mockMvc.perform(get("/public/support-tickets/" + ticketCode + "/messages").header("X-Support-Token", supportToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].senderType", hasItem("STAFF")));

        // 4. Customer review <-> OWNER moderation <-> public review feed sync
        String custPhone = "09" + String.format("%08d", unique());
        String custAuth = mockMvc.perform(post("/customer/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"" + custPhone + "\",\"fullName\":\"Chị Hoa\",\"password\":\"Secret123!\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        String custToken = JsonPath.read(custAuth, "$.accessToken");
        Integer custId = JsonPath.read(custAuth, "$.customer.id");

        // Blocked before purchasing the dish
        mockMvc.perform(post("/customer/reviews")
                .header("Authorization", "Bearer " + custToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"menuItemId\":" + food.getId() + ",\"rating\":5,\"comment\":\"Chưa mua\"}"))
            .andExpect(status().isForbidden());

        // Complete a counter takeaway order for this customer containing food
        String custOrderJson = mockMvc.perform(post("/orders").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"orderType\":\"TAKEAWAY\",\"customerId\":" + custId
                    + ",\"items\":[{\"menuItemId\":" + food.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int custOrderId = JsonPath.read(custOrderJson, "$.id");
        int custItemId = JsonPath.read(custOrderJson, "$.items[0].id");
        Number custTotal = JsonPath.read(custOrderJson, "$.totalAmount");
        mockMvc.perform(put("/kitchen/items/" + custItemId + "/ready").with(as(kitchen))).andExpect(status().isOk());
        pay(cashier, custOrderId, custTotal.longValue()).andExpect(status().isCreated());
        mockMvc.perform(put("/orders/" + custOrderId + "/takeaway/handover").with(as(cashier))).andExpect(status().isOk());

        String reviewJson = mockMvc.perform(post("/customer/reviews")
                .header("Authorization", "Bearer " + custToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"menuItemId\":" + food.getId() + ",\"rating\":5,\"comment\":\"Rất ngon và nóng hổi\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.verifiedPurchase").value(true))
            .andReturn().getResponse().getContentAsString();
        int reviewId = JsonPath.read(reviewJson, "$.id");

        mockMvc.perform(get("/public/reviews/dish/" + food.getId()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.reviews[*].id", hasItem(reviewId)));

        mockMvc.perform(patch("/reviews/" + reviewId + "/visibility").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"hidden\":true,\"note\":\"Ẩn thử nghiệm\"}"))
            .andExpect(status().isOk());

        mockMvc.perform(get("/public/reviews/dish/" + food.getId()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.reviews[*].id", not(hasItem(reviewId))));
    }
}
