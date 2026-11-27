package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.PaymentStatus;
import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.PaymentEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.OrderRepository;
import com.savoris.repository.PaymentRepository;
import com.savoris.repository.RefundRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Phase 3: approvals that record their execution, partial refunds, idempotent payments, split bills, kitchen issues. */
class OperationsTest extends IntegrationTestSupport {

    @Autowired private PaymentRepository paymentRepository;
    @Autowired private RefundRepository refundRepository;
    @Autowired private OrderRepository orderRepository;

    private BranchEntity branch;
    private StaffEntity cashier;
    private StaffEntity manager;
    private StaffEntity waiter;
    private StaffEntity chef;
    private MenuItemEntity pho;
    private MenuItemEntity tea;

    @BeforeEach
    void setUp() {
        branch = createBranch(null);
        cashier = createStaff(StaffRole.CASHIER, branch);
        manager = createStaff(StaffRole.BRANCH_MANAGER, branch);
        waiter = createStaff(StaffRole.WAITER, branch);
        chef = createStaff(StaffRole.KITCHEN, branch);
        pho = createMenuItem("Phở " + unique(), 60000);
        tea = createMenuItem("Trà " + unique(), 50000);
    }

    // ------------------------------------------------------------------ refunds and approvals

    @Test
    void partialRefundsNeverExceedWhatWasPaid_andCashLeavesTheTill() throws Exception {
        mockMvc.perform(post("/payments/cash-session").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"openingCash\":500000}")).andExpect(status().isCreated());
        int orderId = takeaway(dish(pho, 1), dish(tea, 1)); // 110000
        int paymentId = id(pay(cashier, orderId, 110000).andExpect(status().isCreated()));

        int first = id(refund(paymentId, 30000).andExpect(status().isAccepted()));
        refund(paymentId, 90000).andExpect(status().isBadRequest());          // only 80000 left
        int second = id(refund(paymentId, 80000).andExpect(status().isAccepted()));
        refund(paymentId, 1).andExpect(status().isConflict());               // everything is held

        approve(first).andExpect(jsonPath("$.status").value("EXECUTED"));
        assertThat(paymentRepository.findById(paymentId).orElseThrow().getStatus()).isEqualTo(PaymentStatus.PAID);
        assertThat(paymentRepository.findById(paymentId).orElseThrow().getAmount()).isEqualByComparingTo("110000");

        mockMvc.perform(put("/approvals/" + second + "/reject").with(as(manager)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"note\":\"Khách đã nhận món\"}")).andExpect(jsonPath("$.status").value("REJECTED"));
        int third = id(refund(paymentId, 80000).andExpect(status().isAccepted())); // released by the rejection
        approve(third).andExpect(jsonPath("$.status").value("EXECUTED"));

        // Fully refunded: the payment reads REFUNDED, its amount untouched, and the till lost the cash
        PaymentEntity payment = paymentRepository.findById(paymentId).orElseThrow();
        assertThat(payment.getStatus()).isEqualTo(PaymentStatus.REFUNDED);
        assertThat(payment.getAmount()).isEqualByComparingTo("110000");
        String refunds = mockMvc.perform(get("/payments/" + paymentId + "/refunds").with(as(cashier)))
            .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<String>>read(refunds, "$[*].status")).containsExactly("REFUNDED", "REJECTED", "REFUNDED");
        mockMvc.perform(get("/payments/cash-session").with(as(cashier)))
            .andExpect(jsonPath("$.totalRefundedCash").value(110000))
            .andExpect(jsonPath("$.expectedCash").value(500000));
    }

    @Test
    void cardRefundsWaitForTheBank_andAFailureReleasesTheAmount() throws Exception {
        int orderId = takeaway(dish(pho, 1));
        int paymentId = id(mockMvc.perform(post("/payments").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"orderId\":" + orderId + ",\"paymentMethod\":\"CARD\"}")).andExpect(status().isCreated()));

        approve(id(refund(paymentId, 60000))).andExpect(jsonPath("$.status").value("EXECUTED"));
        int refundId = refundRepository.findByPaymentIdOrderByIdAsc(paymentId).get(0).getId();
        assertThat(refundRepository.findById(refundId).orElseThrow().getStatus().name()).isEqualTo("PROCESSING");
        assertThat(paymentRepository.findById(paymentId).orElseThrow().getStatus()).isEqualTo(PaymentStatus.PAID);

        // The bank said no: the amount can be asked again
        mockMvc.perform(put("/payments/refunds/" + refundId + "/fail").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"reason\":\"Thẻ đã hủy\"}")).andExpect(jsonPath("$.status").value("FAILED"));
        approve(id(refund(paymentId, 60000))).andExpect(status().isOk());
        int retry = refundRepository.findByPaymentIdOrderByIdAsc(paymentId).get(1).getId();
        mockMvc.perform(put("/payments/refunds/" + retry + "/complete").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
            .content("{}")).andExpect(status().isBadRequest());                  // the bank reference is required
        mockMvc.perform(put("/payments/refunds/" + retry + "/complete").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"externalReference\":\"POS-778899\"}")).andExpect(jsonPath("$.status").value("REFUNDED"));
        assertThat(paymentRepository.findById(paymentId).orElseThrow().getStatus()).isEqualTo(PaymentStatus.REFUNDED);
    }

    @Test
    void anApprovalThatCannotBeCarriedOutEndsFailed_withItsDecisionKept() throws Exception {
        int orderId = takeaway(dish(pho, 1));
        int paymentId = id(pay(cashier, orderId, 60000));
        int approval = id(refund(paymentId, 60000));
        // Meanwhile the payment was refunded another way
        PaymentEntity payment = paymentRepository.findById(paymentId).orElseThrow();
        payment.setStatus(PaymentStatus.REFUNDED);
        paymentRepository.save(payment);

        approve(approval)
            .andExpect(jsonPath("$.status").value("FAILED"))
            .andExpect(jsonPath("$.decidedBy").value(manager.getId()))
            .andExpect(jsonPath("$.executionResult").exists());
        assertThat(refundRepository.findByPaymentIdOrderByIdAsc(paymentId).get(0).getStatus().name()).isEqualTo("FAILED");
        // Decided once: a second approval is refused
        approve(approval).andExpect(status().isConflict());
    }

    @Test
    void aRetriedPaymentWithTheSameKeyIsChargedOnce() throws Exception {
        int orderId = takeaway(dish(pho, 1));
        String body = "{\"orderId\":" + orderId + ",\"cashReceived\":100000}";
        String first = mockMvc.perform(post("/payments").with(as(cashier)).header("Idempotency-Key", "pay-" + orderId)
            .contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String again = mockMvc.perform(post("/payments").with(as(cashier)).header("Idempotency-Key", "pay-" + orderId)
            .contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        assertThat((Integer) JsonPath.read(again, "$.id")).isEqualTo(JsonPath.read(first, "$.id"));
        assertThat(paymentRepository.findByOrderId(orderId)).isPresent();
        // Without the key, paying twice is still refused
        pay(cashier, orderId, 100000).andExpect(status().isConflict());
        // The same key for another request is refused
        int other = takeaway(dish(tea, 1));
        mockMvc.perform(post("/payments").with(as(cashier)).header("Idempotency-Key", "pay-" + orderId)
            .contentType(MediaType.APPLICATION_JSON).content("{\"orderId\":" + other + ",\"cashReceived\":100000}"))
            .andExpect(status().isConflict());
    }

    // ------------------------------------------------------------------ split bill

    @Test
    void guestsPaySeparately_bySplittingTheBill() throws Exception {
        int t1 = table(branch, 1);
        String created = mockMvc.perform(post("/orders").with(as(waiter)).contentType(MediaType.APPLICATION_JSON)
            .content(orderJson(branch, "DINE_IN", t1, dish(pho, 2), dish(tea, 1)))).andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int orderId = JsonPath.read(created, "$.id");
        List<Integer> lines = JsonPath.read(created, "$.items[*].id");
        BigDecimal before = new BigDecimal(JsonPath.read(created, "$.totalAmount").toString());
        mockMvc.perform(put("/orders/" + orderId + "/request-bill").with(as(waiter))).andExpect(status().isOk());

        mockMvc.perform(post("/orders/" + orderId + "/split").with(as(waiter)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"itemIds\":" + lines + "}")).andExpect(status().isBadRequest());   // one dish must stay
        String split = mockMvc.perform(post("/orders/" + orderId + "/split").with(as(waiter)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"itemIds\":[" + lines.get(1) + "]}")).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int newId = JsonPath.read(split, "$.id");

        var source = orderRepository.findById(orderId).orElseThrow();
        var target = orderRepository.findById(newId).orElseThrow();
        assertThat(target.getTableId()).isEqualTo(t1);
        assertThat(target.getDiningSessionId()).isEqualTo(source.getDiningSessionId());
        assertThat(source.getBillRequestedAt()).isNull();                          // not final any more
        assertThat(source.getTotalAmount().add(target.getTotalAmount())).isEqualByComparingTo(before);
        assertThat(target.getTotalAmount()).isEqualByComparingTo("50000");

        // Once paid, a bill is not split any more
        pay(cashier, newId, 50000).andExpect(status().isCreated());
        mockMvc.perform(post("/orders/" + newId + "/split").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"itemIds\":[" + lines.get(1) + "]}")).andExpect(status().isConflict());
    }

    // ------------------------------------------------------------------ kitchen

    @Test
    void theKitchenReportsProblems_theWaiterSeesThem_andOutOfStockStopsNewOrders() throws Exception {
        int t2 = table(branch, 2);
        String created = mockMvc.perform(post("/orders").with(as(waiter)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"branchId\":" + branch.getId() + ",\"orderType\":\"DINE_IN\",\"tableId\":" + t2 + ",\"items\":["
                + "{\"menuItemId\":" + pho.getId() + ",\"quantity\":1,\"allergyNote\":\"Dị ứng đậu phộng\"},"
                + "{\"menuItemId\":" + tea.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int orderId = JsonPath.read(created, "$.id");
        int phoLine = JsonPath.read(created, "$.items[0].id");

        String queue = mockMvc.perform(get("/kitchen/branches/" + branch.getId() + "/queue").with(as(chef)))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<String>>read(queue, "$[?(@.itemId == " + phoLine + ")].allergyNote")).containsExactly("Dị ứng đậu phộng");

        mockMvc.perform(put("/kitchen/items/" + phoLine + "/issue").with(as(chef)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"type\":\"CANNOT_PREPARE\"}")).andExpect(status().isBadRequest());  // say what is wrong
        mockMvc.perform(put("/kitchen/items/" + phoLine + "/issue").with(as(waiter)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"type\":\"DELAYED\"}")).andExpect(status().isForbidden());
        mockMvc.perform(put("/kitchen/items/" + phoLine + "/issue").with(as(chef)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"type\":\"OUT_OF_STOCK\",\"note\":\"Hết bánh phở\"}"))
            .andExpect(jsonPath("$.priority").value("ISSUE"));

        mockMvc.perform(get("/orders/" + orderId).with(as(waiter)))
            .andExpect(jsonPath("$.items[0].issueType").value("OUT_OF_STOCK"));
        // Sold out at the branch: a new bill with it is refused
        mockMvc.perform(post("/orders").with(as(waiter)).contentType(MediaType.APPLICATION_JSON)
            .content(orderJson(branch, "DINE_IN", table(branch, 3), dish(pho, 1)))).andExpect(status().isConflict());

        mockMvc.perform(put("/kitchen/items/" + phoLine + "/issue/resolve").with(as(waiter))).andExpect(status().isOk());
        mockMvc.perform(put("/kitchen/items/" + phoLine + "/issue/resolve").with(as(waiter))).andExpect(status().isConflict());
        mockMvc.perform(get("/orders/" + orderId).with(as(waiter)))
            .andExpect(jsonPath("$.items[0].issueType").doesNotExist());
    }

    // ------------------------------------------------------------------ helpers

    private int takeaway(int[]... dishes) throws Exception {
        return id(mockMvc.perform(post("/orders").with(as(waiter)).contentType(MediaType.APPLICATION_JSON)
            .content(orderJson(branch, "TAKEAWAY", null, dishes))).andExpect(status().isCreated()));
    }

    private ResultActions refund(int paymentId, long amount) throws Exception {
        return mockMvc.perform(put("/payments/" + paymentId + "/refund").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"reason\":\"Khách trả món\",\"amount\":" + amount + "}"));
    }

    private ResultActions approve(int approvalId) throws Exception {
        return mockMvc.perform(put("/approvals/" + approvalId + "/approve").with(as(manager)));
    }

    private static int id(ResultActions result) throws Exception {
        return JsonPath.read(result.andReturn().getResponse().getContentAsString(), "$.id");
    }
}
