package com.savoris;

import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.StaffEntity;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class CashPaymentTest extends IntegrationTestSupport {

    private BranchEntity branch;
    private StaffEntity cashier;
    private StaffEntity manager;
    private MenuItemEntity pho;
    private int orderId;

    @BeforeEach
    void setUp() throws Exception {
        branch = createBranch(null);
        cashier = createStaff(StaffRole.CASHIER, branch);
        manager = createStaff(StaffRole.BRANCH_MANAGER, branch);
        pho = createMenuItem("Pho bo", 55000);
        // Open and close a temporary till session on another POS so cashier starts with no open session in branch
        StaffEntity setupPos = createStaff(StaffRole.CASHIER, branch);
        ensureCashSessionOpen(setupPos);
        // 2 x 55.000 = 110.000
        String created = mockMvc.perform(post("/orders").with(as(setupPos)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "TAKEAWAY", null, dish(pho, 2))))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        orderId = JsonPath.read(created, "$.id");
        mockMvc.perform(put("/payments/cash-session/close").with(as(setupPos)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"countedCash\":0}"))
            .andExpect(status().isOk());
    }

    @Test
    void cashierEntersCashReceived_andServerWorksOutTheChange() throws Exception {
        pay(cashier, orderId, 200000)
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.method").value("CASH"))
            .andExpect(jsonPath("$.amount").value(110000))
            .andExpect(jsonPath("$.cashReceived").value(200000))
            .andExpect(jsonPath("$.changeAmount").value(90000))
            .andExpect(jsonPath("$.receivedBy").value(cashier.getId()));

        mockMvc.perform(get("/payments/order/" + orderId).with(as(cashier)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.changeAmount").value(90000));
    }

    @Test
    void kitchenCannotTakeMoney() throws Exception {
        StaffEntity kitchen = createStaff(StaffRole.KITCHEN, branch);
        mockMvc.perform(post("/payments").with(as(kitchen)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + orderId + ",\"cashReceived\":110000}"))
            .andExpect(status().isForbidden());
    }

    @Test
    void cardAndTransferArePaymentMethodsOfTheBill() throws Exception {
        ensureCashSessionOpen(cashier);
        mockMvc.perform(post("/payments").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + orderId + ",\"paymentMethod\":\"E_WALLET\"}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("PAYMENT_METHOD_NOT_SUPPORTED"));
        mockMvc.perform(post("/payments").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + orderId + ",\"paymentMethod\":\"BANK_TRANSFER\",\"referenceCode\":\"VQR123\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.method").value("BANK_TRANSFER"))
            .andExpect(jsonPath("$.amount").value(110000));
    }

    @Test
    void notEnoughCash_isRejected() throws Exception {
        pay(cashier, orderId, 100000)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("INSUFFICIENT_CASH"));
    }

    @Test
    void anOrderIsPaidOnlyOnce_evenWhenTwoCashiersPressPayAtTheSameTime() throws Exception {
        List<StaffEntity> cashiers = List.of(cashier, createStaff(StaffRole.CASHIER, branch),
            createStaff(StaffRole.CASHIER, branch), createStaff(StaffRole.CASHIER, branch));
        ExecutorService pool = Executors.newFixedThreadPool(cashiers.size());
        try {
            List<Callable<Integer>> attempts = cashiers.stream()
                .<Callable<Integer>>map(c -> () -> pay(c, orderId, 110000).andReturn().getResponse().getStatus())
                .toList();
            List<Integer> statuses = new ArrayList<>();
            for (Future<Integer> f : pool.invokeAll(attempts)) statuses.add(f.get());
            assertThat(statuses).filteredOn(s -> s == 201).hasSize(1);
            assertThat(statuses).filteredOn(s -> s == 409).hasSize(cashiers.size() - 1);
        } finally {
            pool.shutdown();
        }
    }

    @Test
    void refundIsAskedByTheCashierAndOnlyDoneOnceTheManagerApproves() throws Exception {
        String paid = pay(cashier, orderId, 110000).andReturn().getResponse().getContentAsString();
        int paymentId = JsonPath.read(paid, "$.id");

        mockMvc.perform(put("/orders/" + orderId + "/cancel").with(as(cashier)))
            .andExpect(status().isConflict());

        // A refund always needs a reason and the manager
        mockMvc.perform(put("/payments/" + paymentId + "/refund").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"\"}"))
            .andExpect(status().isBadRequest());
        String asked = mockMvc.perform(put("/payments/" + paymentId + "/refund").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Khách đổi ý\"}"))
            .andExpect(status().isAccepted())
            .andExpect(jsonPath("$.type").value("REFUND"))
            .andExpect(jsonPath("$.status").value("PENDING"))
            .andReturn().getResponse().getContentAsString();
        int approvalId = JsonPath.read(asked, "$.id");
        mockMvc.perform(get("/payments/order/" + orderId).with(as(cashier)))
            .andExpect(jsonPath("$.status").value("PAID"));
        // The manager cannot refund straight away either: refunds go through the request
        mockMvc.perform(put("/payments/" + paymentId + "/refund").with(as(manager))
                .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"x\"}"))
            .andExpect(status().isForbidden());

        // Approved, then carried out at once (cash): the request ends EXECUTED with what was done
        mockMvc.perform(put("/approvals/" + approvalId + "/approve").with(as(manager)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("EXECUTED"))
            .andExpect(jsonPath("$.executionResult").exists());
        mockMvc.perform(get("/payments/order/" + orderId).with(as(cashier)))
            .andExpect(jsonPath("$.status").value("REFUNDED"))
            .andExpect(jsonPath("$.refundedBy").value(manager.getId()));

        mockMvc.perform(put("/orders/" + orderId + "/cancel").with(as(cashier)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("CANCELLED"));
    }

    @Test
    void cannotPayForAnotherBranchOrACancelledOrder() throws Exception {
        StaffEntity outsider = createStaff(StaffRole.CASHIER, createBranch(null));
        pay(outsider, orderId, 110000).andExpect(status().isForbidden());

        mockMvc.perform(put("/orders/" + orderId + "/cancel").with(as(cashier))).andExpect(status().isOk());
        pay(cashier, orderId, 110000).andExpect(status().isConflict());

        pay(cashier, 999999, 1000).andExpect(status().isNotFound());
    }

    @Test
    void cashierOpensAndClosesTheTill_withTotalsByMethod() throws Exception {
        mockMvc.perform(get("/payments/cash-session").with(as(cashier))).andExpect(status().isNoContent());
        mockMvc.perform(post("/payments/cash-session").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"openingCash\":500000}"))
            .andExpect(status().isCreated());
        pay(cashier, orderId, 200000).andExpect(status().isCreated());
        mockMvc.perform(put("/payments/cash-session/close").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"countedCash\":610000}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.invoiceCount").value(1))
            .andExpect(jsonPath("$.totalCash").value(110000))
            .andExpect(jsonPath("$.expectedCash").value(610000))
            .andExpect(jsonPath("$.difference").value(0));
        // The owner reads the bill, never takes money
        StaffEntity owner = createStaff(StaffRole.OWNER, null);
        mockMvc.perform(get("/payments").with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[?(@.orderId == " + orderId + ")].amount").value(110000));
        mockMvc.perform(post("/payments/cash-session").with(as(owner))).andExpect(status().isForbidden());
    }

    @Test
    void cashierMustOpenCashSessionBeforeTakingPaymentOrCreatingCounterOrder() throws Exception {
        // Without an open cash session, neither taking payment nor creating a counter order is allowed
        mockMvc.perform(post("/payments").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + orderId + ",\"cashReceived\":110000}"))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("INVALID_STATE"));

        mockMvc.perform(post("/orders").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "TAKEAWAY", null, dish(pho, 1))))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("INVALID_STATE"));

        // After opening a cash session, both counter order creation and payment succeed
        mockMvc.perform(post("/payments/cash-session").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"openingCash\":200000}"))
            .andExpect(status().isCreated());

        String counterOrder = mockMvc.perform(post("/orders").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "TAKEAWAY", null, dish(pho, 1))))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int counterOrderId = JsonPath.read(counterOrder, "$.id");

        mockMvc.perform(post("/payments").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + counterOrderId + ",\"cashReceived\":60000}"))
            .andExpect(status().isCreated());

        // Closing the cash session blocks counter order creation and payment again
        mockMvc.perform(put("/payments/cash-session/close").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"countedCash\":255000}"))
            .andExpect(status().isOk());

        mockMvc.perform(post("/orders").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "TAKEAWAY", null, dish(pho, 1))))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("INVALID_STATE"));

        mockMvc.perform(post("/payments").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + orderId + ",\"cashReceived\":110000}"))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("INVALID_STATE"));
    }
}
