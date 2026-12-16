package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.OrderStatus;
import com.savoris.constant.ReservationStatus;
import com.savoris.constant.StaffRole;
import com.savoris.constant.SupportTicketStatus;
import com.savoris.constant.TableStatus;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.CustomerEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.OrderEntity;
import com.savoris.entity.ReservationEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.entity.SupportTicketEntity;
import com.savoris.repository.AuditLogRepository;
import com.savoris.repository.CashSessionRepository;
import com.savoris.repository.CustomerRepository;
import com.savoris.repository.OrderRepository;
import com.savoris.repository.PaymentRepository;
import com.savoris.repository.RefundRepository;
import com.savoris.repository.ReservationRepository;
import com.savoris.repository.SupportTicketRepository;
import com.savoris.service.SettingService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@TestPropertySource(properties = "savoris.sepay.api-key=test-sepay-key")
class CashierAuditBusinessLogicTest extends IntegrationTestSupport {

    @Autowired private CustomerRepository customerRepository;
    @Autowired private ReservationRepository reservationRepository;
    @Autowired private OrderRepository orderRepository;
    @Autowired private PaymentRepository paymentRepository;
    @Autowired private RefundRepository refundRepository;
    @Autowired private AuditLogRepository auditLogRepository;
    @Autowired private SupportTicketRepository supportTicketRepository;
    @Autowired private SettingService settingService;

    private BranchEntity branchA;
    private BranchEntity branchB;
    private StaffEntity owner;
    private StaffEntity managerA;
    private StaffEntity cashierA;
    private StaffEntity cashierB;
    private StaffEntity kitchenA;
    private MenuItemEntity pho;
    private MenuItemEntity tra;

    @BeforeEach
    void setUp() {
        branchA = createBranch(null);
        branchB = createBranch(null);
        owner = createStaff(StaffRole.OWNER, null);
        managerA = createStaff(StaffRole.BRANCH_MANAGER, branchA);
        cashierA = createStaff(StaffRole.CASHIER, branchA);
        cashierB = createStaff(StaffRole.CASHIER, branchB);
        kitchenA = createStaff(StaffRole.KITCHEN, branchA);
        pho = createMenuItem("Pho Bo Audit " + unique(), 80000);
        tra = createMenuItem("Tra Dao Audit " + unique(), 40000);
    }

    @AfterEach
    void tearDown() {
        try {
            settingService.updateBankAccount(owner.getId(), branchA.getId(), new SettingService.BankAccount("", "", ""));
            settingService.updateBankAccount(owner.getId(), branchB.getId(), new SettingService.BankAccount("", "", ""));
        } catch (Exception ignored) { }
    }

    @Test
    void customerScopeAndPasswordAudit_blockCrossBranchHijackAndRequirePasswordEndpoint() throws Exception {
        String phone = "09" + String.format("%08d", 30000000 + unique());
        String createdJson = mockMvc.perform(post("/customers").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Khach A\",\"phone\":\"" + phone + "\",\"password\":\"Abcdef12\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int customerId = JsonPath.read(createdJson, "$.id");

        // Another branch cashier tries to hijack via CANCELLED dummy reservation or createReservation with out-of-branch customerId
        ReservationEntity cancelled = new ReservationEntity();
        cancelled.setBranchId(branchB.getId());
        cancelled.setCustomerId(customerId);
        cancelled.setCustomerName("Khach A");
        cancelled.setCustomerPhone(phone);
        cancelled.setGuestCount(2);
        cancelled.setReservedAt(LocalDateTime.now().plusDays(1));
        cancelled.setStatus(ReservationStatus.CANCELLED);
        reservationRepository.save(cancelled);

        mockMvc.perform(get("/customers/search").param("q", phone).with(as(cashierB)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(0)));

        mockMvc.perform(post("/reservations").with(as(cashierB)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchB.getId() + ",\"customerId\":" + customerId
                    + ",\"customerName\":\"Khach A\",\"customerPhone\":\"" + phone
                    + "\",\"numberOfGuests\":2,\"reservationDate\":\""
                    + LocalDateTime.now().plusHours(4).withSecond(0).withNano(0) + "\"}"))
            .andExpect(status().isForbidden());

        // updateCustomer must NOT mutate password hash; dedicated /password endpoint does + logs audit
        String oldHash = customerRepository.findById(customerId).orElseThrow().getPasswordHash();
        mockMvc.perform(put("/customers/" + customerId).with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Khach A Updated\",\"phone\":\"" + phone + "\",\"password\":\"Hacked999\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.fullName").value("Khach A Updated"));
        assertThat(customerRepository.findById(customerId).orElseThrow().getPasswordHash()).isEqualTo(oldHash);

        mockMvc.perform(put("/customers/" + customerId + "/password").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"password\":\"NewPass123\"}"))
            .andExpect(status().isOk());
        assertThat(customerRepository.findById(customerId).orElseThrow().getPasswordHash()).isNotEqualTo(oldHash);
        assertThat(auditLogRepository.search(null, "CUSTOMER_PASSWORD_UPDATED", "CUSTOMER", null, null, PageRequest.of(0, 20)).getContent())
            .anyMatch(a -> Integer.valueOf(customerId).equals(a.getEntityId()));
    }

    @Test
    void waitlistFloorAndDiningSession_enforceFifoMaintenanceGuardsAndMergeReservationLinkage() throws Exception {
        ensureCashSessionOpen(cashierA);
        int t1 = table(branchA, 1);
        int t2 = table(branchA, 2);
        int t3 = table(branchA, 3);

        // Waitlist FIFO + invalid backward/no-op transition rejection
        String wl1 = mockMvc.perform(post("/branches/" + branchA.getId() + "/waitlist").with(as(cashierA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"guestName\":\"Cho 1\",\"guestPhone\":\"0911000001\",\"guestCount\":2}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String wl2 = mockMvc.perform(post("/branches/" + branchA.getId() + "/waitlist").with(as(cashierA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"guestName\":\"Cho 2\",\"guestPhone\":\"0911000002\",\"guestCount\":4}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int wl1Id = JsonPath.read(wl1, "$.id");
        int wl2Id = JsonPath.read(wl2, "$.id");

        mockMvc.perform(patch("/waitlist/" + wl1Id + "/status").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"NOTIFIED\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.queuePosition").value(1));
        mockMvc.perform(get("/branches/" + branchA.getId() + "/waitlist?activeOnly=false").with(as(cashierA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[?(@.id == " + wl2Id + ")].queuePosition").value(2));
        // Backward WAITING from NOTIFIED or non-pending update must fail
        mockMvc.perform(patch("/waitlist/" + wl1Id + "/status").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"WAITING\"}"))
            .andExpect(status().isConflict());

        // Active reservation holding t1 blocks MAINTENANCE and elapsed hold expires on markNoShow
        ReservationEntity held = new ReservationEntity();
        held.setBranchId(branchA.getId());
        held.setTableId(t1);
        held.setCustomerName("Khach Dat");
        held.setCustomerPhone("0912345001");
        held.setGuestCount(2);
        held.setReservedAt(LocalDateTime.now().plusMinutes(45));
        held.setDurationMinutes(90);
        held.setStatus(ReservationStatus.CONFIRMED);
        held = reservationRepository.save(held);

        mockMvc.perform(put("/tables/" + t1 + "/status").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"MAINTENANCE\"}"))
            .andExpect(status().isConflict());

        // Seated reservation at t2 moves to t3 and then merges into t3's seated order: reservation stays SEATED and relinks
        ReservationEntity seatedRes = new ReservationEntity();
        seatedRes.setBranchId(branchA.getId());
        seatedRes.setTableId(t2);
        seatedRes.setCustomerName("Khach Ngoi");
        seatedRes.setCustomerPhone("0912345002");
        seatedRes.setGuestCount(2);
        seatedRes.setReservedAt(LocalDateTime.now());
        seatedRes.setDurationMinutes(90);
        seatedRes.setStatus(ReservationStatus.CONFIRMED);
        seatedRes = reservationRepository.save(seatedRes);

        mockMvc.perform(put("/reservations/" + seatedRes.getId() + "/seat").with(as(cashierA))
                .contentType(MediaType.APPLICATION_JSON).content("{\"tableId\":" + t2 + "}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("SEATED"));

        int resOrderId = JsonPath.read(mockMvc.perform(post("/orders").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branchA, "DINE_IN", t2, dish(pho, 1)))).andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString(), "$.id");
        int otherOrderId = JsonPath.read(mockMvc.perform(post("/orders").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branchA, "DINE_IN", t3, dish(tra, 1)))).andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString(), "$.id");

        // Cannot move onto occupied table t3
        mockMvc.perform(put("/orders/" + resOrderId + "/move-table").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"tableId\":" + t3 + "}"))
            .andExpect(status().isConflict());

        // Merge resOrder into otherOrder: seatedRes stays SEATED and relinks to t3, ORDER_MERGED audited
        mockMvc.perform(put("/orders/" + resOrderId + "/merge").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"targetOrderId\":" + otherOrderId + "}"))
            .andExpect(status().isOk());
        ReservationEntity afterMerge = reservationRepository.findById(seatedRes.getId()).orElseThrow();
        assertThat(afterMerge.getStatus()).isEqualTo(ReservationStatus.SEATED);
        assertThat(afterMerge.getTableId()).isEqualTo(t3);
        assertThat(auditLogRepository.search(null, "ORDER_MERGED", "ORDER", null, null, PageRequest.of(0, 20)).getContent())
            .anyMatch(a -> Integer.valueOf(otherOrderId).equals(a.getEntityId()));

        // Expired pending reservation auto-expires instead of NO_SHOW
        ReservationEntity expiredPending = new ReservationEntity();
        expiredPending.setBranchId(branchA.getId());
        expiredPending.setCustomerName("Khach Tre");
        expiredPending.setCustomerPhone("0912345003");
        expiredPending.setGuestCount(2);
        expiredPending.setReservedAt(LocalDateTime.now().minusMinutes(5));
        expiredPending.setHoldExpiresAt(LocalDateTime.now().minusMinutes(1));
        expiredPending.setStatus(ReservationStatus.PENDING);
        expiredPending = reservationRepository.save(expiredPending);

        mockMvc.perform(put("/reservations/" + expiredPending.getId() + "/no-show").with(as(cashierA)))
            .andExpect(status().isConflict());
        assertThat(reservationRepository.findById(expiredPending.getId()).orElseThrow().getStatus())
            .isEqualTo(ReservationStatus.EXPIRED);

        // Support ticket reply binds unassigned IN_PROGRESS ticket to branch
        SupportTicketEntity ticket = new SupportTicketEntity();
        ticket.setReferenceCode("SUP-" + unique());
        ticket.setAccessTokenHash("hash-" + unique());
        ticket.setCustomerName("Ho tro");
        ticket.setCustomerPhone("0912345004");
        ticket.setIssue("Can hoa don do");
        ticket.setStatus(SupportTicketStatus.IN_PROGRESS);
        ticket.setCreatedAt(LocalDateTime.now());
        ticket.setUpdatedAt(LocalDateTime.now());
        ticket = supportTicketRepository.save(ticket);

        mockMvc.perform(post("/support-tickets/" + ticket.getId() + "/messages").with(as(cashierA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"body\":\"Da tiep nhan\",\"branchId\":" + branchA.getId() + "}"))
            .andExpect(status().isOk());
        assertThat(supportTicketRepository.findById(ticket.getId()).orElseThrow().getBranchId())
            .isEqualTo(branchA.getId());
    }

    @Test
    void orderLifecycleKitchenLoadAndPromotionScope_enforceBusinessInvariants() throws Exception {
        ensureCashSessionOpen(cashierA);
        int t1 = table(branchA, 1);

        // CASHIER can call kitchen /load (200) while /queue stays 403
        mockMvc.perform(get("/kitchen/branches/" + branchA.getId() + "/load").with(as(cashierA)))
            .andExpect(status().isOk());
        mockMvc.perform(get("/kitchen/branches/" + branchA.getId() + "/queue").with(as(cashierA)))
            .andExpect(status().isForbidden());

        // Promotions list filters out branchB-only promotions for cashierA
        String codeB = "ONLYB" + unique();
        mockMvc.perform(post("/promotions").with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"" + codeB + "\",\"name\":\"Promo B\",\"discountType\":\"PERCENT\","
                    + "\"discountValue\":10,\"startAt\":\"" + LocalDateTime.now().minusDays(1)
                    + "\",\"endAt\":\"" + LocalDateTime.now().plusDays(5)
                    + "\",\"branchIds\":[" + branchB.getId() + "]}"))
            .andExpect(status().isCreated());
        mockMvc.perform(get("/promotions").with(as(cashierA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].code", not(hasItem(codeB))));

        // Takeaway READY_FOR_PICKUP -> addItems with kitchen dish resets stage to PREPARING; markReady is idempotent
        String tkJson = mockMvc.perform(post("/orders").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branchA, "TAKEAWAY", null, dish(pho, 1))))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int tkId = JsonPath.read(tkJson, "$.id");
        int tkItemId = JsonPath.read(tkJson, "$.items[0].id");

        mockMvc.perform(put("/kitchen/items/" + tkItemId + "/start").with(as(kitchenA))).andExpect(status().isOk());
        mockMvc.perform(put("/kitchen/items/" + tkItemId + "/ready").with(as(kitchenA))).andExpect(status().isOk());
        mockMvc.perform(put("/orders/" + tkId + "/takeaway/pack").with(as(cashierA))).andExpect(status().isOk());
        mockMvc.perform(put("/orders/" + tkId + "/takeaway/ready").with(as(cashierA))).andExpect(status().isOk());
        mockMvc.perform(put("/orders/" + tkId + "/takeaway/ready").with(as(cashierA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.takeawayStage").value("READY_FOR_PICKUP"));

        mockMvc.perform(post("/orders/" + tkId + "/items").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"items\":[{\"menuItemId\":" + tra.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.takeawayStage").value("PREPARING"));

        // Non-DINE_IN split rejected
        mockMvc.perform(post("/orders/" + tkId + "/split").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"itemIds\":[" + tkItemId + "]}"))
            .andExpect(status().isConflict());

        // Pending DISCOUNT approval blocks lower manual discount and promotion code; void-requested item blocks cancelOrder; OrderResponse has tableName
        String dineJson = mockMvc.perform(post("/orders").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branchA, "DINE_IN", t1, dish(pho, 1), dish(tra, 1))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.tableName").value("T1"))
            .andReturn().getResponse().getContentAsString();
        int dineId = JsonPath.read(dineJson, "$.id");
        int dineItem1 = JsonPath.read(dineJson, "$.items[0].id");

        mockMvc.perform(put("/orders/" + dineId + "/discount").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"percent\":20,\"reason\":\"VIP\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.pendingApprovals", hasItem("DISCOUNT")));

        mockMvc.perform(put("/orders/" + dineId + "/discount").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"percent\":5,\"reason\":\"Override attempt\"}"))
            .andExpect(status().isConflict());

        mockMvc.perform(put("/orders/" + dineId + "/items/" + dineItem1 + "/void-request").with(as(cashierA))
                .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Doi mon\"}"))
            .andExpect(status().isOk());
        mockMvc.perform(put("/orders/" + dineId + "/cancel").with(as(cashierA)))
            .andExpect(status().isConflict());
    }

    @Test
    void splitPaymentMultiTenderRefundCashSessionAndSepayReplay_preserveFinancialIntegrity() throws Exception {
        ensureCashSessionOpen(cashierA);
        settingService.updateBankAccount(owner.getId(), branchA.getId(),
            new SettingService.BankAccount("MBBank", "0123456789", "SAVORIS"));
        int t1 = table(branchA, 1);

        String orderJson = mockMvc.perform(post("/orders").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branchA, "DINE_IN", t1, dish(pho, 1), dish(tra, 1))))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int orderId = JsonPath.read(orderJson, "$.id");

        // Duplicate method or missing cashReceived in split tender -> 400
        mockMvc.perform(post("/payments").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + orderId + ",\"tenders\":[{\"method\":\"CASH\",\"amount\":60000,\"cashReceived\":60000},{\"method\":\"CASH\",\"amount\":60000,\"cashReceived\":60000}]}"))
            .andExpect(status().isBadRequest());
        mockMvc.perform(post("/payments").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + orderId + ",\"tenders\":[{\"method\":\"CASH\",\"amount\":60000},{\"method\":\"CARD\",\"amount\":60000}]}"))
            .andExpect(status().isBadRequest());

        // Valid split: 50,000 CASH + 70,000 CARD -> GET /payments/{id} and /payments include tenders
        String payRes = mockMvc.perform(post("/payments").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + orderId + ",\"tenders\":[{\"method\":\"CASH\",\"amount\":50000,\"cashReceived\":100000},{\"method\":\"CARD\",\"amount\":70000}]}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.changeAmount").value(50000))
            .andReturn().getResponse().getContentAsString();
        int paymentId = JsonPath.read(payRes, "$.id");

        mockMvc.perform(get("/payments/" + paymentId).with(as(cashierA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.tenders", hasSize(2)));
        String today = LocalDate.now().toString();
        mockMvc.perform(get("/payments").param("branchId", String.valueOf(branchA.getId()))
                .param("from", today).param("to", today).with(as(cashierA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[?(@.paymentId == " + paymentId + ")].tenders", hasSize(1)));

        // Cannot refund 60,000 from CASH tender (capacity is 50,000), valid 30,000 CASH refund attaches cashSessionId
        mockMvc.perform(put("/payments/" + paymentId + "/refund").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"reason\":\"Hoan qua muc TM\",\"amount\":60000,\"method\":\"CASH\"}"))
            .andExpect(status().isBadRequest());

        String reqRes = mockMvc.perform(put("/payments/" + paymentId + "/refund").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"reason\":\"Hoan mot phan\",\"amount\":30000,\"method\":\"CASH\"}"))
            .andExpect(status().isAccepted())
            .andReturn().getResponse().getContentAsString();
        int approvalId = JsonPath.read(reqRes, "$.id");
        mockMvc.perform(put("/approvals/" + approvalId + "/approve").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"note\":\"OK\"}"))
            .andExpect(status().isOk());

        var cashRefund = refundRepository.findByPaymentIdOrderByIdAsc(paymentId).get(0);
        assertThat(cashRefund.getCashSessionId()).isNotNull();

        // SePay missing tx.id -> 400; replay does NOT reset refundSettledAt
        mockMvc.perform(post("/public/sepay/webhook").header("Authorization", "Apikey test-sepay-key")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"accountNumber\":\"0123456789\",\"transferType\":\"in\",\"transferAmount\":80000,\"content\":\"NOID\"}"))
            .andExpect(status().isBadRequest());

        String web = mockMvc.perform(post("/public/takeaway-orders").contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"guestName\":\"Web Replay\",\"guestPhone\":\"0919999888\","
                    + "\"payMethod\":\"BANK_TRANSFER\",\"items\":[{\"menuItemId\":" + pho.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String webCode = JsonPath.read(web, "$.code");
        OrderEntity webEntity = orderRepository.findByCode(webCode).orElseThrow();
        mockMvc.perform(put("/orders/" + webEntity.getId() + "/cancel").with(as(cashierA))).andExpect(status().isOk());

        long txId = 900000L + unique();
        String hookBody = "{\"id\":" + txId + ",\"accountNumber\":\"0123456789\",\"transferType\":\"in\",\"transferAmount\":80000,\"content\":\"" + webCode + "\"}";
        mockMvc.perform(post("/public/sepay/webhook").header("Authorization", "Apikey test-sepay-key")
                .contentType(MediaType.APPLICATION_JSON).content(hookBody))
            .andExpect(status().isOk());
        mockMvc.perform(put("/orders/" + webEntity.getId() + "/refund-settled").with(as(cashierA))
                .contentType(MediaType.APPLICATION_JSON).content("{\"reference\":\"FT123\",\"note\":\"Da CK\"}"))
            .andExpect(status().isOk());

        // Replay of SAME sepay txId must NOT reopen refundDueAt!
        mockMvc.perform(post("/public/sepay/webhook").header("Authorization", "Apikey test-sepay-key")
                .contentType(MediaType.APPLICATION_JSON).content(hookBody))
            .andExpect(status().isOk());
        assertThat(orderRepository.findById(webEntity.getId()).orElseThrow().getRefundSettledAt()).isNotNull();
    }
}
