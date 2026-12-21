package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.ReservationStatus;
import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.CustomerEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.OrderEntity;
import com.savoris.entity.ReservationEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.CustomerRepository;
import com.savoris.repository.OrderRepository;
import com.savoris.repository.ReservationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class WebsiteEndToEndBusinessLogicTest extends IntegrationTestSupport {

    @Autowired private CustomerRepository customerRepository;
    @Autowired private ReservationRepository reservationRepository;
    @Autowired private OrderRepository orderRepository;

    private BranchEntity branch;
    private StaffEntity owner;
    private StaffEntity cashier;
    private StaffEntity chef;
    private int tableId;
    private MenuItemEntity dishA;
    private MenuItemEntity dishB;

    @BeforeEach
    void setUp() throws Exception {
        branch = createBranch(null);
        owner = createStaff(StaffRole.OWNER, null);
        cashier = createStaff(StaffRole.CASHIER, branch);
        chef = createStaff(StaffRole.KITCHEN, branch);
        tableId = table(branch, 1);
        dishA = createMenuItem("Bún đậu mắm tôm " + unique(), 100000);
        dishB = createMenuItem("Nem cua bể " + unique(), 100000);
        ensureCashSessionOpen(cashier);

        mockMvc.perform(put("/settings/branches/" + branch.getId() + "/transfer-qr").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"url\":\"https://example.com/qr.png\"}"))
            .andExpect(status().isOk());
    }

    private String uniquePhone() {
        return "09" + String.format("%08d", unique());
    }

    @Test
    void dineInOrderFromReservationAndSplitBill_earnLoyaltyPointsAndVerifiedReview() throws Exception {
        String phone = uniquePhone();
        String regJson = mockMvc.perform(post("/customer/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"" + phone + "\",\"fullName\":\"Nguyễn Khách Đặt Bàn\",\"password\":\"MemberPass9\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        String customerToken = JsonPath.read(regJson, "$.accessToken");
        Integer customerId = JsonPath.read(regJson, "$.customer.id");

        // Customer books table while signed in -> reservation has customerId
        String bookingAt = LocalDate.now().plusDays(1).atTime(19, 0).toString();
        String resJson = mockMvc.perform(post("/reservations/guest")
                .header("Authorization", "Bearer " + customerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Nguyễn Khách Đặt Bàn\",\"guestPhone\":\"" + phone
                    + "\",\"reservationDate\":\"" + bookingAt + "\",\"numberOfGuests\":2}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.customerId").value(customerId))
            .andReturn().getResponse().getContentAsString();
        Integer reservationId = JsonPath.read(resJson, "$.id");

        ReservationEntity res = reservationRepository.findById(reservationId).orElseThrow();
        res.setReservedAt(LocalDateTime.now().withSecond(0).withNano(0));
        reservationRepository.saveAndFlush(res);

        // Staff confirm -> check-in -> seat
        mockMvc.perform(put("/reservations/" + reservationId + "/confirm").with(as(cashier))).andExpect(status().isOk());
        mockMvc.perform(put("/reservations/" + reservationId + "/check-in").with(as(cashier))).andExpect(status().isOk());
        mockMvc.perform(put("/reservations/" + reservationId + "/seat").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"tableId\":" + tableId + "}"))
            .andExpect(status().isOk());

        // POS opens dine-in order at that table WITHOUT passing customerId -> auto-inherited from reservation
        String orderJson = mockMvc.perform(post("/orders").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "DINE_IN", tableId, dish(dishA, 1), dish(dishB, 1))))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        Integer order1Id = JsonPath.read(orderJson, "$.id");
        List<Integer> itemIds = JsonPath.read(orderJson, "$.items[*].id");

        OrderEntity order1 = orderRepository.findById(order1Id).orElseThrow();
        assertThat(order1.getCustomerId()).isEqualTo(customerId);

        // Split second dish into a second bill -> keeps customerId
        String splitJson = mockMvc.perform(post("/orders/" + order1Id + "/split").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"itemIds\":[" + itemIds.get(1) + "]}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        Integer order2Id = JsonPath.read(splitJson, "$.id");
        assertThat(orderRepository.findById(order2Id).orElseThrow().getCustomerId()).isEqualTo(customerId);

        // Cook & serve items, then pay and complete both orders
        for (Integer itemId : itemIds) {
            mockMvc.perform(put("/kitchen/items/" + itemId + "/start").with(as(chef))).andExpect(status().isOk());
            mockMvc.perform(put("/kitchen/items/" + itemId + "/ready").with(as(chef))).andExpect(status().isOk());
            mockMvc.perform(put("/kitchen/items/" + itemId + "/served").with(as(cashier))).andExpect(status().isOk());
        }
        pay(cashier, order1Id, 200000).andExpect(status().isCreated());
        mockMvc.perform(put("/orders/" + order1Id + "/complete").with(as(cashier))).andExpect(status().isOk());
        pay(cashier, order2Id, 200000).andExpect(status().isCreated());
        mockMvc.perform(put("/orders/" + order2Id + "/complete").with(as(cashier))).andExpect(status().isOk());

        // Member earned points and totalSpent from both split bills + verifiedPurchase on dishB
        CustomerEntity reloaded = customerRepository.findById(customerId).orElseThrow();
        assertThat(reloaded.getPoints()).isGreaterThan(0);
        assertThat(reloaded.getTotalSpent()).isGreaterThan(BigDecimal.ZERO);

        mockMvc.perform(post("/customer/reviews")
                .header("Authorization", "Bearer " + customerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"menuItemId\":" + dishB.getId() + ",\"rating\":5,\"comment\":\"Tuyệt vời\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.verifiedPurchase").value(true));
    }

    @Test
    void postOrderRegisteredGuest_earnsPointsOnTakeawayHandover() throws Exception {
        String phone = uniquePhone();

        // Guest places web takeaway before registering an account (prepaid BANK_TRANSFER)
        String placed = mockMvc.perform(post("/public/takeaway-orders")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Khách Mang Về\",\"guestPhone\":\"" + phone
                    + "\",\"payMethod\":\"BANK_TRANSFER\",\"items\":[{\"menuItemId\":" + dishA.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        String code = JsonPath.read(placed, "$.code");
        String token = JsonPath.read(placed, "$.token");
        Integer orderId = orderRepository.findByCode(code).orElseThrow().getId();

        // Guest registers on /tai-khoan with same phone after ordering
        String regJson = mockMvc.perform(post("/customer/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"" + phone + "\",\"fullName\":\"Khách Mang Về\",\"password\":\"MemberPass9\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        Integer customerId = JsonPath.read(regJson, "$.customer.id");

        // Staff confirms transfer payment -> kitchen prepares -> staff hands over -> links customer by phone and awards points
        payTransfer(cashier, orderId).andExpect(status().isCreated());
        String orderDetail = mockMvc.perform(get("/orders/" + orderId).with(as(cashier))).andReturn().getResponse().getContentAsString();
        Integer itemId = JsonPath.read(orderDetail, "$.items[0].id");
        mockMvc.perform(put("/kitchen/items/" + itemId + "/start").with(as(chef))).andExpect(status().isOk());
        mockMvc.perform(put("/kitchen/items/" + itemId + "/ready").with(as(chef))).andExpect(status().isOk());
        mockMvc.perform(put("/orders/" + orderId + "/takeaway/dispatch").with(as(cashier))).andExpect(status().isOk());
        mockMvc.perform(post("/public/takeaway-orders/" + token + "/confirm-received")).andExpect(status().isOk());

        CustomerEntity reloaded = customerRepository.findById(customerId).orElseThrow();
        assertThat(reloaded.getPoints()).isGreaterThan(0);
        assertThat(reloaded.getTotalSpent()).isGreaterThan(BigDecimal.ZERO);
    }

    @Test
    void bookingSlotsRespectOnlineToggle_andExpiredHoldCannotBeAssignedOrCancelledAsCancelled() throws Exception {
        branch.setOnlineBookingEnabled(false);
        branchRepository.saveAndFlush(branch);

        mockMvc.perform(get("/reservations/guest/slots")
                .param("branchId", String.valueOf(branch.getId()))
                .param("date", LocalDate.now().plusDays(1).toString()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(0)));

        branch.setOnlineBookingEnabled(true);
        branchRepository.saveAndFlush(branch);

        String phone = uniquePhone();
        String regJson = mockMvc.perform(post("/customer/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"" + phone + "\",\"fullName\":\"Khách Hết Hạn\",\"password\":\"MemberPass9\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        String customerToken = JsonPath.read(regJson, "$.accessToken");

        String resJson = mockMvc.perform(post("/reservations/guest")
                .header("Authorization", "Bearer " + customerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Khách Hết Hạn\",\"guestPhone\":\"" + phone
                    + "\",\"reservationDate\":\"" + LocalDate.now().plusDays(1).atTime(19, 0) + "\",\"numberOfGuests\":2}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        Integer resId = JsonPath.read(resJson, "$.id");

        ReservationEntity r = reservationRepository.findById(resId).orElseThrow();
        r.setHoldExpiresAt(LocalDateTime.now().minusMinutes(5));
        reservationRepository.saveAndFlush(r);

        // assignTable rejects elapsed hold and commits EXPIRED
        mockMvc.perform(put("/reservations/" + resId + "/table").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"tableId\":" + tableId + "}"))
            .andExpect(status().isConflict());
        assertThat(reservationRepository.findById(resId).orElseThrow().getStatus()).isEqualTo(ReservationStatus.EXPIRED);

        // Create second expired PENDING booking and test member cancel endpoint expires it cleanly instead of CANCELLED
        String res2Json = mockMvc.perform(post("/reservations/guest")
                .header("Authorization", "Bearer " + customerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Khách Hết Hạn\",\"guestPhone\":\"" + phone
                    + "\",\"reservationDate\":\"" + LocalDate.now().plusDays(2).atTime(19, 0) + "\",\"numberOfGuests\":2}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        Integer res2Id = JsonPath.read(res2Json, "$.id");
        ReservationEntity r2 = reservationRepository.findById(res2Id).orElseThrow();
        r2.setHoldExpiresAt(LocalDateTime.now().minusMinutes(5));
        reservationRepository.saveAndFlush(r2);

        mockMvc.perform(put("/customer/me/reservations/" + res2Id + "/cancel")
                .header("Authorization", "Bearer " + customerToken))
            .andExpect(status().isConflict());
        assertThat(reservationRepository.findById(res2Id).orElseThrow().getStatus()).isEqualTo(ReservationStatus.EXPIRED);
    }

    @Test
    void hiddenReviewBlockedFromResubmit_andSupportTicketPublicStatusReflectsResolved() throws Exception {
        String phone = uniquePhone();
        String regJson = mockMvc.perform(post("/customer/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"" + phone + "\",\"fullName\":\"Khách Review\",\"password\":\"MemberPass9\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        String customerToken = JsonPath.read(regJson, "$.accessToken");
        Integer customerId = JsonPath.read(regJson, "$.customer.id");

        // Blocked before purchasing dishA
        mockMvc.perform(post("/customer/reviews")
                .header("Authorization", "Bearer " + customerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"menuItemId\":" + dishA.getId() + ",\"rating\":4,\"comment\":\"Chưa mua\"}"))
            .andExpect(status().isForbidden());

        // Complete an order for this customer containing dishA
        ensureCashSessionOpen(cashier);
        String ordJson = mockMvc.perform(post("/orders").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"orderType\":\"TAKEAWAY\",\"customerId\":" + customerId
                    + ",\"items\":[{\"menuItemId\":" + dishA.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int ordId = JsonPath.read(ordJson, "$.id");
        int ordItemId = JsonPath.read(ordJson, "$.items[0].id");
        Number ordTotal = JsonPath.read(ordJson, "$.totalAmount");
        mockMvc.perform(put("/kitchen/items/" + ordItemId + "/ready").with(as(chef))).andExpect(status().isOk());
        pay(cashier, ordId, ordTotal.longValue()).andExpect(status().isCreated());
        mockMvc.perform(put("/orders/" + ordId + "/takeaway/handover").with(as(cashier))).andExpect(status().isOk());

        String revJson = mockMvc.perform(post("/customer/reviews")
                .header("Authorization", "Bearer " + customerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"menuItemId\":" + dishA.getId() + ",\"rating\":4,\"comment\":\"Bình luận thử\"}"))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        Integer reviewId = JsonPath.read(revJson, "$.id");

        // Owner hides the review
        mockMvc.perform(patch("/reviews/" + reviewId + "/visibility").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"hidden\":true,\"note\":\"Vi phạm nội quy\"}"))
            .andExpect(status().isOk());

        // Customer cannot silently overwrite hidden review
        mockMvc.perform(post("/customer/reviews")
                .header("Authorization", "Bearer " + customerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"menuItemId\":" + dishA.getId() + ",\"rating\":5,\"comment\":\"Sửa lại\"}"))
            .andExpect(status().isForbidden());

        // Support ticket live status endpoint
        String ticketJson = mockMvc.perform(post("/public/support-tickets")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"customerName\":\"Khách Hỗ Trợ\",\"customerPhone\":\"" + phone + "\",\"branchId\":"
                    + branch.getId() + ",\"issue\":\"Cần kiểm tra đơn hàng\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        String refCode = JsonPath.read(ticketJson, "$.referenceCode");
        String supportToken = JsonPath.read(ticketJson, "$.accessToken");

        // Find ticket id from staff inbox and resolve it
        String inboxJson = mockMvc.perform(get("/support-tickets").with(as(cashier)))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        List<Integer> matchingIds = JsonPath.read(inboxJson, "$[?(@.referenceCode == '" + refCode + "')].id");
        Integer ticketId = matchingIds.get(0);

        mockMvc.perform(patch("/support-tickets/" + ticketId).with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"RESOLVED\",\"branchId\":" + branch.getId() + "}"))
            .andExpect(status().isOk());

        mockMvc.perform(get("/public/support-tickets/" + refCode)
                .header("X-Support-Token", supportToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("RESOLVED"))
            .andExpect(jsonPath("$.resolvedAt").isNotEmpty());

        mockMvc.perform(get("/public/support-tickets/" + refCode)
                .header("X-Support-Token", "wrong-token"))
            .andExpect(status().isNotFound());
    }

    @Test
    void cancelledClaimedTransferOpenOrder_setsRefundDueAt() throws Exception {
        String phone = uniquePhone();
        String placed = mockMvc.perform(post("/public/takeaway-orders")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Khách CK\",\"guestPhone\":\"" + phone
                    + "\",\"payMethod\":\"BANK_TRANSFER\",\"items\":[{\"menuItemId\":" + dishA.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        String token = JsonPath.read(placed, "$.token");
        String code = JsonPath.read(placed, "$.code");
        Integer orderId = orderRepository.findByCode(code).orElseThrow().getId();

        // Guest claims transfer -> status AWAITING_PAYMENT, transferClaimedAt != null
        mockMvc.perform(post("/public/takeaway-orders/" + token + "/transferred")).andExpect(status().isOk());

        // Staff cannot confirm unpaid web takeaway before cashier verifies bank transfer
        mockMvc.perform(put("/orders/" + orderId + "/takeaway/confirm").with(as(cashier)))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("ORDER_NOT_PAID"));

        // Staff cancels unpaid claimed-transfer order -> refundDueAt MUST be set
        mockMvc.perform(put("/orders/" + orderId + "/cancel").with(as(cashier))).andExpect(status().isOk());
        OrderEntity cancelled = orderRepository.findById(orderId).orElseThrow();
        assertThat(cancelled.getRefundDueAt()).isNotNull();
    }
}
