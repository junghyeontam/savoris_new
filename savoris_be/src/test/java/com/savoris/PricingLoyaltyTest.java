package com.savoris;

import com.savoris.constant.DiscountType;
import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.CustomerEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.PromotionBranchEntity;
import com.savoris.entity.PromotionEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.CustomerRepository;
import com.savoris.repository.PromotionBranchRepository;
import com.savoris.repository.PromotionRepository;
import com.savoris.repository.SettingRepository;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class PricingLoyaltyTest extends IntegrationTestSupport {

    @Autowired PromotionRepository promotionRepository;
    @Autowired PromotionBranchRepository promotionBranchRepository;
    @Autowired CustomerRepository customerRepository;
    @Autowired SettingRepository settingRepository;

    private BranchEntity branch;
    private StaffEntity owner;
    private StaffEntity cashier;
    private StaffEntity chef;
    private StaffEntity manager;
    private MenuItemEntity pho;

    @BeforeEach
    void setUp() {
        branch = createBranch(null);
        owner = createStaff(StaffRole.OWNER, null);
        cashier = createStaff(StaffRole.CASHIER, branch);
        ensureCashSessionOpen(cashier);
        chef = createStaff(StaffRole.KITCHEN, branch);
        manager = createStaff(StaffRole.BRANCH_MANAGER, branch);
        pho = createMenuItem("Pho bo", 50000);
    }

    // The VAT setting is shared by the whole application context: put it back for the other tests
    @AfterEach
    void resetVat() {
        settingRepository.deleteAll();
    }

    // ---------------------------------------------------------------- VAT

    @Test
    void vatIsAddedOnTopOfTheOrder_andTheOwnerCanChangeTheRate() throws Exception {
        setVat("8");
        // 3 x 50.000 = 150.000, VAT 8% = 12.000
        order(body(3, null, null, null))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.subtotal").value(150000))
            .andExpect(jsonPath("$.vatAmount").value(12000))
            .andExpect(jsonPath("$.totalAmount").value(162000));

        setVat("10");
        order(body(3, null, null, null)).andExpect(jsonPath("$.totalAmount").value(165000));

        mockMvc.perform(put("/settings/vat").with(as(manager)).contentType(MediaType.APPLICATION_JSON).content("{\"percent\":0}"))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/settings/vat").with(as(cashier)))
            .andExpect(jsonPath("$.percent").value(10));
    }

    // ---------------------------------------------------------------- promotions

    @Test
    void percentPromotionIsCapped_andVatIsChargedOnTheDiscountedAmount() throws Exception {
        setVat("8");
        promotion("SALE10", DiscountType.PERCENT, 10, 12000L, 0, null, null);
        // 3 x 50.000 = 150.000, 10% = 15.000 capped at 12.000 -> 138.000, VAT 11.040
        order(body(3, null, "sale10", null))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.discountAmount").value(12000))
            .andExpect(jsonPath("$.vatAmount").value(11040))
            .andExpect(jsonPath("$.totalAmount").value(149040));
    }

    @Test
    void promotionRulesAreEnforced() throws Exception {
        promotion("MIN200", DiscountType.FIXED_AMOUNT, 20000, null, 200000, null, null);
        order(body(1, null, "MIN200", null))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("PROMOTION_NOT_APPLICABLE"));

        BranchEntity other = createBranch(null);
        promotion("OTHERONLY", DiscountType.FIXED_AMOUNT, 20000, null, 0, null, other);
        order(body(1, null, "OTHERONLY", null)).andExpect(status().isConflict());

        PromotionEntity expired = promotion("OLD", DiscountType.FIXED_AMOUNT, 20000, null, 0, null, null);
        expired.setEndAt(LocalDateTime.now().minusMinutes(1));
        promotionRepository.save(expired);
        order(body(1, null, "OLD", null)).andExpect(status().isConflict());

        order(body(1, null, "NOPE", null)).andExpect(status().isConflict());

        // A fixed discount never makes the bill negative
        promotion("BIG", DiscountType.FIXED_AMOUNT, 999000, null, 0, null, null);
        order(body(1, null, "BIG", null)).andExpect(jsonPath("$.totalAmount").value(0));
    }

    @Test
    void limitedCodeIsNeverOverUsed_evenAtPeakHours_andCancellingGivesTheUseBack() throws Exception {
        promotion("FIRST3", DiscountType.FIXED_AMOUNT, 10000, null, 0, 3, null);
        // One cashier at each of 8 branches: a chain-wide code is raced from different branches at once
        List<BranchEntity> branches = new ArrayList<>();
        List<StaffEntity> cashiers = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            BranchEntity b = i == 0 ? branch : createBranch(null);
            branches.add(b);
            if (i == 0) {
                cashiers.add(cashier);
            } else {
                StaffEntity c = createStaff(StaffRole.CASHIER, b);
                ensureCashSessionOpen(c);
                cashiers.add(c);
            }
        }

        ExecutorService pool = Executors.newFixedThreadPool(cashiers.size());
        List<String> created = new ArrayList<>();
        try {
            List<Callable<String>> attempts = new ArrayList<>();
            for (int i = 0; i < cashiers.size(); i++) {
                StaffEntity c = cashiers.get(i);
                String json = body(1, null, "FIRST3", null).replace("\"branchId\":" + branch.getId(), "\"branchId\":" + branches.get(i).getId());
                attempts.add(() -> {
                    var res = mockMvc.perform(post("/orders").with(as(c)).contentType(MediaType.APPLICATION_JSON)
                        .content(json)).andReturn().getResponse();
                    return res.getStatus() + " " + res.getContentAsString();
                });
            }
            for (Future<String> f : pool.invokeAll(attempts)) created.add(f.get());
        } finally {
            pool.shutdown();
        }
        assertThat(created).filteredOn(r -> r.startsWith("201")).hasSize(3);
        assertThat(created).filteredOn(r -> r.startsWith("409")).hasSize(5);
        assertThat(promotionRepository.findByCodeIgnoreCase("FIRST3").orElseThrow().getUsedCount()).isEqualTo(3);

        String first = created.stream().filter(r -> r.startsWith("201")).findFirst().orElseThrow().substring(4);
        int orderId = JsonPath.read(first, "$.id");
        int orderBranch = JsonPath.read(first, "$.branchId");
        mockMvc.perform(put("/orders/" + orderId + "/cancel").with(as(cashierOf(orderBranch)))).andExpect(status().isOk());
        assertThat(promotionRepository.findByCodeIgnoreCase("FIRST3").orElseThrow().getUsedCount()).isEqualTo(2);
        order(body(1, null, "FIRST3", null)).andExpect(status().isCreated());
    }

    @Test
    void cashierCanTryACodeBeforeOrdering() throws Exception {
        promotion("TRY", DiscountType.PERCENT, 20, null, 0, null, null);
        mockMvc.perform(get("/promotions/check").with(as(cashierOf(branch.getId())))
                .param("code", "try").param("branchId", branch.getId().toString()).param("orderAmount", "80000"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.discount").value(16000));
        assertThat(promotionRepository.findByCodeIgnoreCase("TRY").orElseThrow().getUsedCount()).isZero();
    }

    @Test
    void onlyTheOwnerCreatesPromotions() throws Exception {
        String json = "{\"code\":\"NEW" + unique() + "\",\"name\":\"New\",\"discountType\":\"PERCENT\",\"discountValue\":15,"
            + "\"startAt\":\"" + LocalDateTime.now().minusHours(1).withNano(0) + "\",\"endAt\":\"" + LocalDateTime.now().plusDays(7).withNano(0) + "\","
            + "\"branchIds\":[" + branch.getId() + "]}";
        mockMvc.perform(post("/promotions").with(as(manager)).contentType(MediaType.APPLICATION_JSON).content(json))
            .andExpect(status().isForbidden());
        mockMvc.perform(post("/promotions").with(as(owner)).contentType(MediaType.APPLICATION_JSON).content(json))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.branchIds", hasSize(1)));
        mockMvc.perform(post("/promotions").with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                .content(json.replace("\"discountValue\":15", "\"discountValue\":150").replace("\"code\":\"NEW", "\"code\":\"X")))
            .andExpect(status().isBadRequest());
    }

    @Test
    void updatingPromotionBranchesMinOrderUsageAndReactivationWorkCorrectly() throws Exception {
        BranchEntity second = createBranch(null);
        String code = "EDIT" + unique();
        String start = LocalDateTime.now().minusHours(1).withNano(0).toString();
        String end = LocalDateTime.now().plusDays(7).withNano(0).toString();
        String createBody = "{\"code\":\"" + code + "\",\"name\":\"Giảm 10%\",\"discountType\":\"PERCENT\",\"discountValue\":10,"
            + "\"maxDiscount\":50000,\"minOrderAmount\":100000,\"usageLimit\":100,"
            + "\"startAt\":\"" + start + "\",\"endAt\":\"" + end + "\",\"branchIds\":[" + branch.getId() + "," + second.getId() + "]}";

        String created = mockMvc.perform(post("/promotions").with(as(owner)).contentType(MediaType.APPLICATION_JSON).content(createBody))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int promoId = JsonPath.read(created, "$.id");

        // Order below 100.000 fails public check with exact Vietnamese min-order message
        mockMvc.perform(get("/public/promotions/check")
                .param("code", code).param("branchId", branch.getId().toString()).param("orderAmount", "95000"))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("PROMOTION_NOT_APPLICABLE"))
            .andExpect(jsonPath("$.message", containsString("100.000")));

        // Lower minOrderAmount to 1000 while keeping overlapping branchIds — must update cleanly (no 409)
        String updateBody = "{\"code\":\"" + code + "\",\"name\":\"Giảm 10% mới\",\"discountType\":\"PERCENT\",\"discountValue\":10,"
            + "\"maxDiscount\":50000,\"minOrderAmount\":1000,\"usageLimit\":100,"
            + "\"startAt\":\"" + start + "\",\"endAt\":\"" + end + "\",\"branchIds\":[" + branch.getId() + "," + second.getId() + "]}";
        mockMvc.perform(put("/promotions/" + promoId).with(as(owner)).contentType(MediaType.APPLICATION_JSON).content(updateBody))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.minOrderAmount").value(1000))
            .andExpect(jsonPath("$.branchIds", hasSize(2)));

        // Switching to FIXED_AMOUNT clears maxDiscount even if caller sends one
        String fixedBody = "{\"code\":\"" + code + "\",\"name\":\"Giảm 20k\",\"discountType\":\"FIXED_AMOUNT\",\"discountValue\":20000,"
            + "\"maxDiscount\":5000,\"minOrderAmount\":1000,\"usageLimit\":100,"
            + "\"startAt\":\"" + start + "\",\"endAt\":\"" + end + "\",\"branchIds\":[" + branch.getId() + "]}";
        mockMvc.perform(put("/promotions/" + promoId).with(as(owner)).contentType(MediaType.APPLICATION_JSON).content(fixedBody))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.maxDiscount").doesNotExist())
            .andExpect(jsonPath("$.branchIds", hasSize(1)));
        assertThat(promotionRepository.findById(promoId).orElseThrow().getMaxDiscount()).isNull();

        mockMvc.perform(get("/public/promotions/check")
                .param("code", code).param("branchId", branch.getId().toString()).param("orderAmount", "95000"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.discount").value(20000));

        // Deactivate -> check fails; Activate -> check works again
        mockMvc.perform(put("/promotions/" + promoId + "/deactivate").with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.isActive").value(false));
        mockMvc.perform(get("/public/promotions/check")
                .param("code", code).param("branchId", branch.getId().toString()).param("orderAmount", "95000"))
            .andExpect(status().isConflict());

        mockMvc.perform(put("/promotions/" + promoId + "/activate").with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.isActive").value(true));
        mockMvc.perform(get("/public/promotions/check")
                .param("code", code).param("branchId", branch.getId().toString()).param("orderAmount", "95000"))
            .andExpect(status().isOk());

        // Redeem 1 use on an order, then re-applying the same code works at usageLimit=1, while lowering limit below usedCount=1 fails
        String oneUseBody = "{\"code\":\"" + code + "\",\"name\":\"Giảm 20k\",\"discountType\":\"FIXED_AMOUNT\",\"discountValue\":20000,"
            + "\"minOrderAmount\":1000,\"usageLimit\":1,"
            + "\"startAt\":\"" + start + "\",\"endAt\":\"" + end + "\",\"branchIds\":[" + branch.getId() + "]}";
        mockMvc.perform(put("/promotions/" + promoId).with(as(owner)).contentType(MediaType.APPLICATION_JSON).content(oneUseBody))
            .andExpect(status().isOk());

        int orderId = JsonPath.read(order(body(2, null, code, null)).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.id");
        mockMvc.perform(put("/orders/" + orderId + "/promotion").with(as(cashierOf(branch.getId())))
                .contentType(MediaType.APPLICATION_JSON).content("{\"code\":\"" + code + "\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.discountAmount").value(20000));
        assertThat(promotionRepository.findById(promoId).orElseThrow().getUsedCount()).isEqualTo(1);

        // Trying to edit usageLimit below usedCount? Create another promo with usedCount=2, try setting usageLimit=1 -> 400
        PromotionEntity usedTwice = promotion("USED2_" + unique(), DiscountType.FIXED_AMOUNT, 10000, null, 0, 5, null);
        usedTwice.setUsedCount(2);
        promotionRepository.save(usedTwice);
        String shrinkBody = "{\"code\":\"" + usedTwice.getCode() + "\",\"name\":\"Shrink\",\"discountType\":\"FIXED_AMOUNT\",\"discountValue\":10000,"
            + "\"minOrderAmount\":0,\"usageLimit\":1,\"startAt\":\"" + start + "\",\"endAt\":\"" + end + "\",\"branchIds\":[]}";
        mockMvc.perform(put("/promotions/" + usedTwice.getId()).with(as(owner)).contentType(MediaType.APPLICATION_JSON).content(shrinkBody))
            .andExpect(status().isBadRequest());
    }

    @Test
    void applyAndRemovePromotionCodeOnOpenOrderUpdatesTotalsAndUsageCount() throws Exception {
        PromotionEntity promo = promotion("BILL" + unique(), DiscountType.FIXED_AMOUNT, 15000, null, 50000, 10, null);
        // 2 x 50.000 = 100.000
        int orderId = JsonPath.read(order(body(2, null, null, null))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString(), "$.id");

        mockMvc.perform(put("/orders/" + orderId + "/promotion").with(as(cashierOf(branch.getId())))
                .contentType(MediaType.APPLICATION_JSON).content("{\"code\":\"" + promo.getCode() + "\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.promotionId").value(promo.getId()))
            .andExpect(jsonPath("$.promotionCode").value(promo.getCode()))
            .andExpect(jsonPath("$.discountAmount").value(15000))
            .andExpect(jsonPath("$.totalAmount").value(85000));
        assertThat(promotionRepository.findById(promo.getId()).orElseThrow().getUsedCount()).isEqualTo(1);

        mockMvc.perform(delete("/orders/" + orderId + "/promotion").with(as(cashierOf(branch.getId()))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.promotionId").doesNotExist())
            .andExpect(jsonPath("$.promotionCode").doesNotExist())
            .andExpect(jsonPath("$.discountAmount").value(0))
            .andExpect(jsonPath("$.totalAmount").value(100000));
        assertThat(promotionRepository.findById(promo.getId()).orElseThrow().getUsedCount()).isEqualTo(0);
    }

    // ---------------------------------------------------------------- loyalty points

    @Test
    void completedOrderEarnsPoints_andTheCustomerSpendsThemNextTime() throws Exception {
        CustomerEntity customer = customer(0);

        // 4 x 50.000 = 200.000 -> 20 points
        int orderId = JsonPath.read(order(body(4, customer.getId(), null, null)).andReturn().getResponse().getContentAsString(), "$.id");
        serveAll(orderId);
        pay(cashier, orderId, 200000).andExpect(status().isCreated());
        mockMvc.perform(put("/orders/" + orderId + "/complete").with(as(cashierOf(branch.getId())))).andExpect(status().isOk());

        CustomerEntity after = customerRepository.findById(customer.getId()).orElseThrow();
        assertThat(after.getPoints()).isEqualTo(20);
        assertThat(after.getTotalSpent()).isEqualByComparingTo("200000");

        // Next visit: 15 points = 15.000 off
        order(body(1, customer.getId(), null, 15))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.pointsUsed").value(15))
            .andExpect(jsonPath("$.pointsDiscount").value(15000))
            .andExpect(jsonPath("$.totalAmount").value(35000));
        assertThat(customerRepository.findById(customer.getId()).orElseThrow().getPoints()).isEqualTo(5);

        mockMvc.perform(get("/customers/" + customer.getId() + "/points").with(as(cashierOf(branch.getId()))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(2)))
            .andExpect(jsonPath("$[0].points").value(-15))
            .andExpect(jsonPath("$[1].points").value(20));

        mockMvc.perform(get("/customers/by-phone").param("phone", customer.getPhone()).with(as(cashierOf(branch.getId()))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.points").value(5));
    }

    @Test
    void pointRulesAreEnforced_andCancellingGivesThePointsBack() throws Exception {
        CustomerEntity customer = customer(30);

        order(body(1, customer.getId(), null, 31))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("NOT_ENOUGH_POINTS"));
        CustomerEntity rich = customer(500);
        order(body(1, rich.getId(), null, 60))
            .andExpect(status().isBadRequest());  // 60.000 off a 50.000 order
        order(body(1, null, null, 5))
            .andExpect(status().isBadRequest());  // points need a customer

        int orderId = JsonPath.read(order(body(1, customer.getId(), null, 30)).andReturn().getResponse().getContentAsString(), "$.id");
        assertThat(customerRepository.findById(customer.getId()).orElseThrow().getPoints()).isZero();
        mockMvc.perform(put("/orders/" + orderId + "/cancel").with(as(cashierOf(branch.getId())))).andExpect(status().isOk());
        assertThat(customerRepository.findById(customer.getId()).orElseThrow().getPoints()).isEqualTo(30);
    }

    @Test
    void refundingACompletedOrderTakesTheEarnedPointsBack() throws Exception {
        CustomerEntity customer = customer(0);
        int orderId = JsonPath.read(order(body(2, customer.getId(), null, null)).andReturn().getResponse().getContentAsString(), "$.id");
        serveAll(orderId);
        int paymentId = JsonPath.read(pay(cashier, orderId, 100000).andReturn().getResponse().getContentAsString(), "$.id");
        mockMvc.perform(put("/orders/" + orderId + "/complete").with(as(cashierOf(branch.getId())))).andExpect(status().isOk());
        assertThat(customerRepository.findById(customer.getId()).orElseThrow().getPoints()).isEqualTo(10);

        String asked = mockMvc.perform(put("/payments/" + paymentId + "/refund").with(as(cashierOf(branch.getId())))
                .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Khach tra lai\"}"))
            .andExpect(status().isAccepted()).andReturn().getResponse().getContentAsString();
        mockMvc.perform(put("/approvals/" + JsonPath.read(asked, "$.id") + "/approve").with(as(manager))).andExpect(status().isOk());
        CustomerEntity after = customerRepository.findById(customer.getId()).orElseThrow();
        assertThat(after.getPoints()).isZero();
        assertThat(after.getTotalSpent()).isEqualByComparingTo("0");
    }

    @Test
    void applyLoyaltyOnOpenOrder_deductsPointsRecalculatesTotalAndRefundsOnDecrease() throws Exception {
        setVat("10");
        CustomerEntity member = customer(117); // 117 points > 50,000 subtotal (max 50 points)

        // Open order WITHOUT customer/points first (typical dine-in / counter flow)
        String created = order(body(1, null, null, null))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.subtotal").value(50000))
            .andExpect(jsonPath("$.totalAmount").value(55000))
            .andReturn().getResponse().getContentAsString();
        int orderId = JsonPath.read(created, "$.id");

        // Trying to spend 117 points on a 50,000 order is rejected (max 50)
        mockMvc.perform(put("/orders/" + orderId + "/loyalty").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"customerId\":" + member.getId() + ",\"pointsToUse\":117}"))
            .andExpect(status().isBadRequest());

        // Apply 30 points -> subtotal 50,000 - 30,000 = 20,000 + 10% VAT = 22,000; member has 87 pts left
        mockMvc.perform(put("/orders/" + orderId + "/loyalty").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"customerId\":" + member.getId() + ",\"pointsToUse\":30}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.customerId").value(member.getId()))
            .andExpect(jsonPath("$.pointsUsed").value(30))
            .andExpect(jsonPath("$.pointsDiscount").value(30000))
            .andExpect(jsonPath("$.vatAmount").value(2000))
            .andExpect(jsonPath("$.totalAmount").value(22000));
        assertThat(customerRepository.findById(member.getId()).orElseThrow().getPoints()).isEqualTo(87);

        // Reduce to 10 points -> 20 points refunded back (107 pts), total becomes 44,000
        mockMvc.perform(put("/orders/" + orderId + "/loyalty").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"customerId\":" + member.getId() + ",\"pointsToUse\":10}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.pointsUsed").value(10))
            .andExpect(jsonPath("$.pointsDiscount").value(10000))
            .andExpect(jsonPath("$.totalAmount").value(44000));
        assertThat(customerRepository.findById(member.getId()).orElseThrow().getPoints()).isEqualTo(107);

        // Increase to max 50 points -> total becomes 0, member has 67 pts left
        mockMvc.perform(put("/orders/" + orderId + "/loyalty").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"customerId\":" + member.getId() + ",\"pointsToUse\":50}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.pointsUsed").value(50))
            .andExpect(jsonPath("$.pointsDiscount").value(50000))
            .andExpect(jsonPath("$.totalAmount").value(0));
        assertThat(customerRepository.findById(member.getId()).orElseThrow().getPoints()).isEqualTo(67);
    }

    // ---------------------------------------------------------------- helpers

    private void setVat(String percent) throws Exception {
        mockMvc.perform(put("/settings/vat").with(as(owner)).contentType(MediaType.APPLICATION_JSON).content("{\"percent\":" + percent + "}"))
            .andExpect(status().isOk());
    }

    private String body(int quantity, Integer customerId, String promotionCode, Integer points) {
        return "{\"branchId\":" + branch.getId() + ",\"orderType\":\"TAKEAWAY\""
            + (customerId != null ? ",\"customerId\":" + customerId : "")
            + (promotionCode != null ? ",\"promotionCode\":\"" + promotionCode + "\"" : "")
            + (points != null ? ",\"pointsToUse\":" + points : "")
            + ",\"items\":[{\"menuItemId\":" + pho.getId() + ",\"quantity\":" + quantity + "}]}";
    }

    private ResultActions order(String body) throws Exception {
        return mockMvc.perform(post("/orders").with(as(cashier)).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private void serveAll(int orderId) throws Exception {
        String order = mockMvc.perform(get("/orders/" + orderId).with(as(cashier))).andReturn().getResponse().getContentAsString();
        List<Integer> itemIds = JsonPath.read(order, "$.items[*].id");
        for (int itemId : itemIds) {
            for (String step : List.of("start", "ready")) {
                mockMvc.perform(put("/kitchen/items/" + itemId + "/" + step).with(as(chef))).andExpect(status().isOk());
            }
            mockMvc.perform(put("/kitchen/items/" + itemId + "/served").with(as(cashier))).andExpect(status().isOk());
        }
    }

    private CustomerEntity customer(int points) {
        CustomerEntity customer = new CustomerEntity();
        customer.setPhone("0977" + String.format("%06d", unique()));
        customer.setFullName("Customer");
        customer.setPoints(points);
        return customerRepository.save(customer);
    }

    private PromotionEntity promotion(String code, DiscountType type, long value, Long maxDiscount, long minOrder,
                                      Integer usageLimit, BranchEntity onlyAt) {
        // Several tests use the same readable code: rename any earlier one out of the way
        promotionRepository.findByCodeIgnoreCase(code).ifPresent(old -> {
            old.setCode(old.getCode() + "_" + unique());
            promotionRepository.save(old);
        });
        PromotionEntity promotion = new PromotionEntity();
        promotion.setCode(code);
        promotion.setName(code);
        promotion.setDiscountType(type);
        promotion.setDiscountValue(BigDecimal.valueOf(value));
        promotion.setMaxDiscount(maxDiscount != null ? BigDecimal.valueOf(maxDiscount) : null);
        promotion.setMinOrderAmount(BigDecimal.valueOf(minOrder));
        promotion.setStartAt(LocalDateTime.now().minusHours(1));
        promotion.setEndAt(LocalDateTime.now().plusDays(1));
        promotion.setUsageLimit(usageLimit);
        promotion.setUsedCount(0);
        promotion.setIsActive(true);
        promotion = promotionRepository.save(promotion);
        if (onlyAt != null) {
            PromotionBranchEntity link = new PromotionBranchEntity();
            link.setPromotionId(promotion.getId());
            link.setBranchId(onlyAt.getId());
            promotionBranchRepository.save(link);
        }
        return promotion;
    }
}
