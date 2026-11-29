package com.savoris;

import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.payment.Sepay;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.ResultActions;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@TestPropertySource(properties = "savoris.sepay.api-key=test-sepay-key")
class SepayWebhookTest extends IntegrationTestSupport {

    @org.springframework.beans.factory.annotation.Autowired com.savoris.repository.OrderRepository orderRepository;

    private static final String ACCOUNT = "0123456789";

    private BranchEntity branch;
    private StaffEntity chef;
    private StaffEntity cashier;
    private StaffEntity admin;
    private MenuItemEntity pho;

    @BeforeEach
    void setUp() throws Exception {
        branch = createBranch(null);
        chef = createStaff(StaffRole.KITCHEN, branch);
        cashier = createStaff(StaffRole.CASHIER, branch);
        admin = createStaff(StaffRole.OWNER, null);
        pho = createMenuItem("Pho bo", 50000);
        setBankAccount("MBBank", ACCOUNT);
    }

    // Settings are shared by every test class: leave the chain without a bank account
    @AfterEach
    void tearDown() throws Exception {
        setBankAccount("", "");
    }

    @Test
    void eachOrderGetsItsOwnQrAndTheBankConfirmsThePayment() throws Exception {
        String placed = order().andExpect(status().isCreated())
            .andExpect(jsonPath("$.autoConfirm").value(true))
            .andExpect(jsonPath("$.bankAccount.accountNumber").value(ACCOUNT))
            .andExpect(jsonPath("$.transferQrUrl", containsString("https://qr.sepay.vn/img?acc=" + ACCOUNT + "&bank=MBBank&amount=")))
            .andReturn().getResponse().getContentAsString();
        String token = JsonPath.read(placed, "$.token");
        String code = JsonPath.read(placed, "$.code");
        long total = ((Number) JsonPath.read(placed, "$.totalAmount")).longValue();

        // The bank app dropped the dashes and glued words around the code
        webhook("test-sepay-key", 1, "in", total, "MBVCB.123.THANHTOAN" + code.replace("-", "") + ".CT tu 0987")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.success").value(true))
            .andExpect(jsonPath("$.order").value(code));

        mockMvc.perform(get("/public/takeaway-orders/" + token))
            .andExpect(jsonPath("$.status").value("OPEN"))
            .andExpect(jsonPath("$.paid").value(true));
        mockMvc.perform(get("/kitchen/branches/" + branch.getId() + "/queue").with(as(chef)))
            .andExpect(jsonPath("$", hasSize(1)));

        // SePay retrying the same transaction pays nothing twice
        webhook("test-sepay-key", 1, "in", total, code).andExpect(status().isOk()).andExpect(jsonPath("$.order").doesNotExist());
    }

    @Test
    void onlyGenuineFullTransfersIntoTheChainAccountPayAnOrder() throws Exception {
        String placed = order().andReturn().getResponse().getContentAsString();
        String token = JsonPath.read(placed, "$.token");
        String code = JsonPath.read(placed, "$.code");
        long total = ((Number) JsonPath.read(placed, "$.totalAmount")).longValue();

        webhook("wrong-key", 2, "in", total, code).andExpect(status().isUnauthorized());
        webhook(null, 3, "in", total, code).andExpect(status().isUnauthorized());
        webhook("test-sepay-key", 4, "in", total - 1000, code).andExpect(jsonPath("$.order").doesNotExist());
        webhook("test-sepay-key", 5, "out", total, code).andExpect(jsonPath("$.order").doesNotExist());
        mockMvc.perform(post("/public/sepay/webhook").header("Authorization", "Apikey test-sepay-key")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"id\":6,\"accountNumber\":\"999999\",\"transferType\":\"in\",\"transferAmount\":" + total + ",\"content\":\"" + code + "\"}"))
            .andExpect(jsonPath("$.order").doesNotExist());

        mockMvc.perform(get("/public/takeaway-orders/" + token))
            .andExpect(jsonPath("$.status").value("AWAITING_PAYMENT"))
            .andExpect(jsonPath("$.paid").value(false));
    }

    @Test
    void cancelledTransferOrdersWaitForTheCashierToRefund() throws Exception {
        // 1. Money arrives after the order was cancelled
        String late = order().andReturn().getResponse().getContentAsString();
        String lateCode = JsonPath.read(late, "$.code");
        long total = ((Number) JsonPath.read(late, "$.totalAmount")).longValue();
        int lateId = orderId(lateCode);
        mockMvc.perform(put("/orders/" + lateId + "/cancel").with(as(cashier))).andExpect(status().isOk());
        webhook("test-sepay-key", 10, "in", total, lateCode).andExpect(jsonPath("$.order").doesNotExist());

        // 2. The guest said they transferred, then the cashier cancelled anyway
        String claimed = order().andReturn().getResponse().getContentAsString();
        String claimedToken = JsonPath.read(claimed, "$.token");
        int claimedId = orderId(JsonPath.read(claimed, "$.code"));
        mockMvc.perform(post("/public/takeaway-orders/" + claimedToken + "/transferred")).andExpect(status().is2xxSuccessful());
        mockMvc.perform(put("/orders/" + claimedId + "/cancel").with(as(cashier))).andExpect(status().isOk());

        // A plain cancelled cash order owes nothing
        String cash = mockMvc.perform(post("/public/takeaway-orders").contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Lan\",\"guestPhone\":\"0912345678\","
                    + "\"payMethod\":\"CASH\",\"items\":[{\"menuItemId\":" + pho.getId() + ",\"quantity\":1}]}"))
            .andReturn().getResponse().getContentAsString();
        mockMvc.perform(put("/orders/" + orderId(JsonPath.read(cash, "$.code")) + "/cancel").with(as(cashier))).andExpect(status().isOk());

        mockMvc.perform(get("/orders/branch/" + branch.getId() + "/refunds-due").with(as(cashier)))
            .andExpect(jsonPath("$", hasSize(2)))
            .andExpect(jsonPath("$[0].id").value(lateId))
            .andExpect(jsonPath("$[0].guestPhone").value("0912345678"))
            .andExpect(jsonPath("$[1].id").value(claimedId));

        mockMvc.perform(put("/orders/" + lateId + "/refund-settled").with(as(cashier))).andExpect(status().isOk());
        mockMvc.perform(put("/orders/" + lateId + "/refund-settled").with(as(cashier))).andExpect(status().isConflict());
        mockMvc.perform(get("/orders/branch/" + branch.getId() + "/refunds-due").with(as(cashier)))
            .andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].id").value(claimedId));
    }

    @Test
    void findsOrderCodesHoweverTheBankWroteThem() {
        assertThat(Sepay.orderCodesIn("B1-261010-0005")).containsExactly("B1-261010-0005");
        assertThat(Sepay.orderCodesIn("b12 261010 0042 chuyen tien")).containsExactly("B12-261010-0042");
        assertThat(Sepay.orderCodesIn("THANHTOANB12610100005CHUYENKHOAN")).containsExactly("B1-261010-0005");
        assertThat(Sepay.orderCodesIn("B1-261010-00051")).isEmpty();
        assertThat(Sepay.orderCodesIn(null)).isEmpty();
        assertThat(Sepay.qrUrl(new com.savoris.service.SettingService.BankAccount("MBBank", ACCOUNT, null),
            new BigDecimal("108000"), "B1-261010-0005"))
            .isEqualTo("https://qr.sepay.vn/img?acc=0123456789&bank=MBBank&amount=108000&des=B1-261010-0005&template=compact");
    }

    @Test
    void ownerSeesWhetherAutoConfirmIsOn() throws Exception {
        mockMvc.perform(get("/settings/branches/" + branch.getId() + "/bank-account").with(as(admin)))
            .andExpect(jsonPath("$.bank").value("MBBank"))
            .andExpect(jsonPath("$.autoConfirm").value(true))
            .andExpect(jsonPath("$.webhookPath").value("/api/v1/public/sepay/webhook"));
        mockMvc.perform(put("/settings/branches/" + branch.getId() + "/bank-account").with(as(admin)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"bank\":\"MBBank\",\"accountNumber\":\"\"}"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void cashierGetsDynamicVietQrForDineInAndSplitTenderAndBranchScopeIsEnforced() throws Exception {
        StaffEntity waiter = createStaff(StaffRole.WAITER, branch);
        BranchEntity otherBranch = createBranch(null);
        StaffEntity otherCashier = createStaff(StaffRole.CASHIER, otherBranch);

        String created = mockMvc.perform(post("/orders").with(as(waiter)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "DINE_IN", table(branch, 1), dish(pho, 1))))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int orderId = JsonPath.read(created, "$.id");
        String code = JsonPath.read(created, "$.code");
        long total = ((Number) JsonPath.read(created, "$.totalAmount")).longValue();

        // Full amount dynamic VietQR
        mockMvc.perform(get("/payments/orders/" + orderId + "/vietqr").with(as(cashier)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.orderCode").value(code))
            .andExpect(jsonPath("$.configured").value(true))
            .andExpect(jsonPath("$.dynamicQr").value(true))
            .andExpect(jsonPath("$.autoConfirm").value(true))
            .andExpect(jsonPath("$.partial").value(false))
            .andExpect(jsonPath("$.amount").value(total))
            .andExpect(jsonPath("$.transferContent").value(code))
            .andExpect(jsonPath("$.bank").value("MBBank"))
            .andExpect(jsonPath("$.accountNumber").value(ACCOUNT))
            .andExpect(jsonPath("$.qrUrl", containsString("acc=" + ACCOUNT + "&bank=MBBank&amount=" + total + "&des=" + code)));

        // Split-tender partial VietQR: partial=true, autoConfirm=false
        mockMvc.perform(get("/payments/orders/" + orderId + "/vietqr").param("amount", "20000").with(as(cashier)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.amount").value(20000))
            .andExpect(jsonPath("$.partial").value(true))
            .andExpect(jsonPath("$.autoConfirm").value(false))
            .andExpect(jsonPath("$.qrUrl", containsString("amount=20000")));

        // Out-of-range amounts rejected
        mockMvc.perform(get("/payments/orders/" + orderId + "/vietqr").param("amount", "0").with(as(cashier)))
            .andExpect(status().isBadRequest());
        mockMvc.perform(get("/payments/orders/" + orderId + "/vietqr").param("amount", String.valueOf(total + 1000)).with(as(cashier)))
            .andExpect(status().isBadRequest());

        // Permission & branch-scope enforcement
        mockMvc.perform(get("/payments/orders/" + orderId + "/vietqr").with(as(waiter)))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/payments/orders/" + orderId + "/vietqr").with(as(otherCashier)))
            .andExpect(status().isForbidden());
    }

    @Test
    void sepayWebhookAutoConfirmsOpenDineInAndConfirmedTakeawayWithoutRequeueing() throws Exception {
        // 1. Dine-in OPEN order whose dish is already COOKING
        StaffEntity waiter = createStaff(StaffRole.WAITER, branch);
        String dineIn = mockMvc.perform(post("/orders").with(as(waiter)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "DINE_IN", table(branch, 2), dish(pho, 1))))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int dineInId = JsonPath.read(dineIn, "$.id");
        String dineInCode = JsonPath.read(dineIn, "$.code");
        int itemId = JsonPath.read(dineIn, "$.items[0].id");
        long dineInTotal = ((Number) JsonPath.read(dineIn, "$.totalAmount")).longValue();

        mockMvc.perform(put("/kitchen/items/" + itemId + "/start").with(as(chef)))
            .andExpect(status().isOk());

        webhook("test-sepay-key", 101, "in", dineInTotal, "CK " + dineInCode)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.success").value(true))
            .andExpect(jsonPath("$.order").value(dineInCode));

        // Payment recorded and item stays COOKING (not re-queued to PENDING)
        mockMvc.perform(get("/orders/" + dineInId).with(as(cashier)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.paid").value(true))
            .andExpect(jsonPath("$.status").value("OPEN"))
            .andExpect(jsonPath("$.items[0].status").value("COOKING"));

        // 2. Web takeaway already confirmed by cashier (status = OPEN, unpaid) still shows QR & auto-confirms via SePay
        String placed = order().andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String token = JsonPath.read(placed, "$.token");
        String takeawayCode = JsonPath.read(placed, "$.code");
        int takeawayId = orderId(takeawayCode);
        long takeawayTotal = ((Number) JsonPath.read(placed, "$.totalAmount")).longValue();

        mockMvc.perform(put("/orders/" + takeawayId + "/takeaway/confirm").with(as(cashier)))
            .andExpect(status().isOk());

        // Customer still sees VietQR on tracking page after branch confirmed before payment
        mockMvc.perform(get("/public/takeaway-orders/" + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("OPEN"))
            .andExpect(jsonPath("$.paid").value(false))
            .andExpect(jsonPath("$.transferQrUrl", containsString("acc=" + ACCOUNT)));

        webhook("test-sepay-key", 102, "in", takeawayTotal, takeawayCode)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.order").value(takeawayCode));

        mockMvc.perform(get("/public/takeaway-orders/" + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.paid").value(true));
    }

    @Test
    void sepayWebhookSkipsOrderWithPendingDiscountApproval() throws Exception {
        StaffEntity waiter = createStaff(StaffRole.WAITER, branch);
        String dineIn = mockMvc.perform(post("/orders").with(as(waiter)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "DINE_IN", table(branch, 3), dish(pho, 2))))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int orderId = JsonPath.read(dineIn, "$.id");
        String code = JsonPath.read(dineIn, "$.code");
        long total = ((Number) JsonPath.read(dineIn, "$.totalAmount")).longValue();

        // > 10% manual discount goes to pending approval
        mockMvc.perform(put("/orders/" + orderId + "/discount").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"percent\":25,\"reason\":\"Khach VIP\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.pendingApprovals[0]").value("DISCOUNT"));

        webhook("test-sepay-key", 103, "in", total, code)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.order").doesNotExist());

        mockMvc.perform(get("/orders/" + orderId).with(as(cashier)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.paid").value(false));
    }

    private int orderId(String code) {
        return orderRepository.findByCode(code).orElseThrow().getId();
    }

    private ResultActions order() throws Exception {
        return mockMvc.perform(post("/public/takeaway-orders").contentType(MediaType.APPLICATION_JSON)
            .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Lan\",\"guestPhone\":\"0912345678\","
                + "\"payMethod\":\"BANK_TRANSFER\",\"items\":[{\"menuItemId\":" + pho.getId() + ",\"quantity\":2}]}"));
    }

    private ResultActions webhook(String key, long id, String type, long amount, String content) throws Exception {
        var request = post("/public/sepay/webhook").contentType(MediaType.APPLICATION_JSON)
            .content("{\"id\":" + id + ",\"gateway\":\"MBBank\",\"accountNumber\":\"" + ACCOUNT + "\",\"transferType\":\"" + type
                + "\",\"transferAmount\":" + amount + ",\"content\":\"" + content + "\",\"referenceCode\":\"FT" + id + "\"}");
        return mockMvc.perform(key == null ? request : request.header("Authorization", "Apikey " + key));
    }

    private void setBankAccount(String bank, String number) throws Exception {
        mockMvc.perform(put("/settings/branches/" + branch.getId() + "/bank-account").with(as(admin)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"bank\":\"" + bank + "\",\"accountNumber\":\"" + number + "\",\"accountName\":\"SAVORIS\"}"))
            .andExpect(status().isOk());
    }
}
