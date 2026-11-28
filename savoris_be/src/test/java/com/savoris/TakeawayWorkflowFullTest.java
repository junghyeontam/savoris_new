package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.DiscountType;
import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.BranchInventoryEntity;
import com.savoris.entity.CustomerEntity;
import com.savoris.entity.IngredientEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.OrderEntity;
import com.savoris.entity.PromotionEntity;
import com.savoris.entity.RecipeEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.BranchInventoryRepository;
import com.savoris.repository.CustomerRepository;
import com.savoris.repository.IngredientRepository;
import com.savoris.repository.OrderRepository;
import com.savoris.repository.PromotionRepository;
import com.savoris.repository.RecipeRepository;
import com.savoris.service.OrderService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.greaterThanOrEqualTo;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * End-to-end verification of SAVORIS Takeaway workflow across all roles, permissions,
 * idempotency, server-side pricing, independent payment/preparation state, cross-branch isolation,
 * customer ownership, and dashboard synchronization.
 */
class TakeawayWorkflowFullTest extends IntegrationTestSupport {

    @Autowired private OrderRepository orderRepository;
    @Autowired private OrderService orderService;
    @Autowired private PromotionRepository promotionRepository;
    @Autowired private CustomerRepository customerRepository;
    @Autowired private IngredientRepository ingredientRepository;
    @Autowired private BranchInventoryRepository branchInventoryRepository;
    @Autowired private RecipeRepository recipeRepository;
    @Autowired private JdbcTemplate jdbcTemplate;

    private BranchEntity branchA;
    private BranchEntity branchB;
    private StaffEntity owner;
    private StaffEntity managerA;
    private StaffEntity managerB;
    private StaffEntity hostA;
    private StaffEntity waiterA;
    private StaffEntity cashierA;
    private StaffEntity kitchenA;
    private StaffEntity accountant;
    private MenuItemEntity bunDau;
    private MenuItemEntity soldOutDish;

    @BeforeEach
    void setUp() {
        branchA = createBranch(null);
        branchB = createBranch(null);
        owner = createStaff(StaffRole.OWNER, null);
        managerA = createStaff(StaffRole.BRANCH_MANAGER, branchA);
        managerB = createStaff(StaffRole.BRANCH_MANAGER, branchB);
        hostA = createStaff(StaffRole.HOST, branchA);
        waiterA = createStaff(StaffRole.WAITER, branchA);
        cashierA = createStaff(StaffRole.CASHIER, branchA);
        kitchenA = createStaff(StaffRole.KITCHEN, branchA);
        accountant = createStaff(StaffRole.ACCOUNTANT, null);
        bunDau = createMenuItem("Bún đậu mắm tôm " + unique(), 95000);
        soldOutDish = createMenuItem("Món tạm hết " + unique(), 70000);
    }

    @Test
    void fullMultiRoleTakeawayLifecycle_idempotency_pricing_sync_and_rbac() throws Exception {
        // Branch A overrides bunDau price to 105,000 VND and marks soldOutDish unavailable
        mockMvc.perform(put("/branches/" + branchA.getId() + "/menu/" + bunDau.getId() + "/price").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON).content("{\"price\":105000}"))
            .andExpect(status().isOk());
        mockMvc.perform(put("/branches/" + branchA.getId() + "/menu/" + soldOutDish.getId() + "/availability").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON).content("{\"available\":false}"))
            .andExpect(status().isOk());

        // TC04: Sold-out dish at branch A is rejected by backend
        mockMvc.perform(post("/public/takeaway-orders")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"guestName\":\"Khách A\",\"guestPhone\":\"0911223344\","
                    + "\"payMethod\":\"CASH\",\"items\":[{\"menuItemId\":" + soldOutDish.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isConflict());

        // Register two customers (customer1 owns the order, customer2 tries unauthorized access)
        String phone1 = "09" + String.format("%08d", unique());
        String phone2 = "09" + String.format("%08d", unique());
        String cust1Token = JsonPath.read(mockMvc.perform(post("/customer/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"" + phone1 + "\",\"fullName\":\"Nguyễn Minh\",\"password\":\"Secret123!\"}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.accessToken");
        String cust2Token = JsonPath.read(mockMvc.perform(post("/customer/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"" + phone2 + "\",\"fullName\":\"Trần Khác\",\"password\":\"Secret123!\"}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.accessToken");

        // TC11 + TC13 + TC39: Place web takeaway with Idempotency-Key and tampered price fields (backend must ignore client prices and use 105,000 * 2 = 210,000)
        String idemKey = "idem-tw-" + unique();
        String placePayload = "{\"branchId\":" + branchA.getId()
            + ",\"guestName\":\"Nguyễn Minh\",\"guestPhone\":\"" + phone1 + "\",\"payMethod\":\"CASH\""
            + ",\"notes\":\"Để riêng mắm tôm\",\"totalAmount\":1,\"subtotal\":1"
            + ",\"items\":[{\"menuItemId\":" + bunDau.getId() + ",\"quantity\":2,\"notes\":\"Ít hành\",\"unitPrice\":1}]}";

        String firstPlace = mockMvc.perform(post("/public/takeaway-orders")
                .header("Authorization", "Bearer " + cust1Token)
                .header("Idempotency-Key", idemKey)
                .contentType(MediaType.APPLICATION_JSON)
                .content(placePayload))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.status").value("AWAITING_PAYMENT"))
            .andExpect(jsonPath("$.takeawayStage").value("PENDING"))
            .andExpect(jsonPath("$.paid").value(false))
            .andExpect(jsonPath("$.subtotal").value(210000))
            .andReturn().getResponse().getContentAsString();

        int orderId = JsonPath.read(firstPlace, "$.orderId");
        String orderCode = JsonPath.read(firstPlace, "$.code");
        String publicToken = JsonPath.read(firstPlace, "$.token");
        int totalAmount = ((Number) JsonPath.read(firstPlace, "$.totalAmount")).intValue();
        assertThat(totalAmount).isGreaterThanOrEqualTo(210000);

        // TC13: Duplicate submission with same Idempotency-Key returns the exact same order without creating a second record
        String replayPlace = mockMvc.perform(post("/public/takeaway-orders")
                .header("Authorization", "Bearer " + cust1Token)
                .header("Idempotency-Key", idemKey)
                .contentType(MediaType.APPLICATION_JSON)
                .content(placePayload))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        assertThat((Integer) JsonPath.read(replayPlace, "$.orderId")).isEqualTo(orderId);
        assertThat((String) JsonPath.read(replayPlace, "$.code")).isEqualTo(orderCode);

        // TC12: Verify persisted DB record
        OrderEntity dbOrder = orderRepository.findById(orderId).orElseThrow();
        assertThat(dbOrder.getDeliveryFee()).isEqualByComparingTo(BigDecimal.ZERO);
        assertThat(dbOrder.getTableId()).isNull();
        assertThat(dbOrder.getOrderSource()).isEqualTo("WEB_TAKEAWAY");
        assertThat(dbOrder.getSubtotal()).isEqualByComparingTo(BigDecimal.valueOf(210000));

        // TC14 + TC15 + TC16 + TC17 + TC31: Role visibility & cross-branch isolation
        mockMvc.perform(get("/orders/manage?orderType=TAKEAWAY").with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.orders[*].code", hasItem(orderCode)))
            .andExpect(jsonPath("$.summary.takeawayPending", greaterThanOrEqualTo(1)));

        mockMvc.perform(get("/orders/manage?orderType=TAKEAWAY").with(as(managerA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.orders[*].code", hasItem(orderCode)));

        // Branch B manager requesting Branch A orders -> 403 FORBIDDEN
        mockMvc.perform(get("/orders/manage?branchId=" + branchA.getId()).with(as(managerB)))
            .andExpect(status().isForbidden());

        // Accountant does NOT have operational order/takeaway view (403); reconciles via financial invoices/reports only
        mockMvc.perform(get("/orders/manage?orderType=TAKEAWAY").with(as(accountant)))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/payments").with(as(accountant)))
            .andExpect(status().isOk());

        // Dashboard immediately counts the newly placed takeaway in openOrders
        mockMvc.perform(get("/dashboard/overview?branchId=" + branchA.getId()).with(as(managerA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.openOrders", greaterThanOrEqualTo(1)));

        // TC17 + TC32: HOST and WAITER both see incoming pending takeaway of their own branch
        mockMvc.perform(get("/orders/manage").with(as(hostA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.orders[*].code", hasItem(orderCode)));

        mockMvc.perform(get("/orders/branch/" + branchA.getId()).with(as(waiterA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].code", hasItem(orderCode)));

        mockMvc.perform(get("/orders/manage").with(as(waiterA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.orders[*].code", hasItem(orderCode)));

        // HOST cannot take payment (403)
        mockMvc.perform(post("/payments").with(as(hostA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + orderId + ",\"paymentMethod\":\"CASH\",\"cashReceived\":" + totalAmount + "}"))
            .andExpect(status().isForbidden());

        // HOST confirms takeaway -> status=OPEN, takeawayStage=CONFIRMED, still paid=false
        String confirmed = mockMvc.perform(put("/orders/" + orderId + "/takeaway/confirm").with(as(hostA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("OPEN"))
            .andExpect(jsonPath("$.takeawayStage").value("CONFIRMED"))
            .andExpect(jsonPath("$.paid").value(false))
            .andReturn().getResponse().getContentAsString();
        int itemId = JsonPath.read(confirmed, "$.items[0].id");

        // TC19: Kitchen sees the takeaway ticket with pickupAt & item notes, and NO customer phone
        String queueBody = mockMvc.perform(get("/kitchen/branches/" + branchA.getId() + "/queue").with(as(kitchenA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[?(@.orderCode=='" + orderCode + "')].orderType", hasItem("TAKEAWAY")))
            .andExpect(jsonPath("$[?(@.orderCode=='" + orderCode + "')].note", hasItem("Ít hành")))
            .andReturn().getResponse().getContentAsString();
        assertThat(queueBody).doesNotContain(phone1);

        // Cannot pack before kitchen finishes cooking
        mockMvc.perform(put("/orders/" + orderId + "/takeaway/pack").with(as(waiterA)))
            .andExpect(status().isConflict());

        // TC20 + TC21: Kitchen starts cooking (takeawayStage -> PREPARING) and marks ready
        mockMvc.perform(put("/kitchen/items/" + itemId + "/start").with(as(kitchenA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("COOKING"));

        mockMvc.perform(get("/public/takeaway-orders/" + publicToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.takeawayStage").value("PREPARING"))
            .andExpect(jsonPath("$.paid").value(false));

        mockMvc.perform(put("/kitchen/items/" + itemId + "/ready").with(as(kitchenA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("READY"));

        // TC18 + TC22 + TC23 + TC24: Waiter sees confirmed branch takeaway, packs it, marks READY_FOR_PICKUP
        mockMvc.perform(get("/orders/branch/" + branchA.getId()).with(as(waiterA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].code", hasItem(orderCode)));

        mockMvc.perform(put("/orders/" + orderId + "/takeaway/pack").with(as(waiterA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.takeawayStage").value("PACKING"))
            .andExpect(jsonPath("$.confirmedByName").value(hostA.getFullName()))
            .andExpect(jsonPath("$.packedByName").value(waiterA.getFullName()));

        mockMvc.perform(put("/orders/" + orderId + "/takeaway/ready").with(as(waiterA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.takeawayStage").value("READY_FOR_PICKUP"));

        // Cannot regress from READY_FOR_PICKUP back to PACKING
        mockMvc.perform(put("/orders/" + orderId + "/takeaway/pack").with(as(waiterA)))
            .andExpect(status().isConflict());

        // Customer sees READY_FOR_PICKUP on tracking endpoint
        mockMvc.perform(get("/public/takeaway-orders/" + publicToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.takeawayStage").value("READY_FOR_PICKUP"))
            .andExpect(jsonPath("$.paid").value(false));

        // TC28: Handover before payment is rejected (ORDER_NOT_PAID 409)
        mockMvc.perform(put("/orders/" + orderId + "/takeaway/handover").with(as(waiterA)))
            .andExpect(status().isConflict());

        // TC25 + TC26 + TC27: Cashier pays at counter; duplicate payment rejected (409)
        mockMvc.perform(post("/payments").with(as(cashierA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + orderId + ",\"paymentMethod\":\"CASH\",\"cashReceived\":" + totalAmount + "}"))
            .andExpect(status().isCreated());

        mockMvc.perform(post("/payments").with(as(cashierA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + orderId + ",\"paymentMethod\":\"CASH\",\"cashReceived\":" + totalAmount + "}"))
            .andExpect(status().isConflict());

        // TC29: Handover now completes the takeaway order
        mockMvc.perform(put("/orders/" + orderId + "/takeaway/handover").with(as(cashierA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("COMPLETED"))
            .andExpect(jsonPath("$.takeawayStage").value("COMPLETED"))
            .andExpect(jsonPath("$.paid").value(true));

        // TC30 + TC34: Customer1 sees order in history; Customer2 does NOT and gets 403 trying to cancel Customer1's order
        mockMvc.perform(get("/customer/me/orders").header("Authorization", "Bearer " + cust1Token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].code", hasItem(orderCode)))
            .andExpect(jsonPath("$[0].takeawayStage").value("COMPLETED"));

        mockMvc.perform(get("/customer/me/orders").header("Authorization", "Bearer " + cust2Token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].code", not(hasItem(orderCode))));

        mockMvc.perform(put("/customer/me/orders/" + orderId + "/cancel")
                .header("Authorization", "Bearer " + cust2Token))
            .andExpect(status().isForbidden());
    }

    @Test
    void customerSelfCancel_and_staffReject_followStatusAndOwnershipRules() throws Exception {
        String phone = "09" + String.format("%08d", unique());
        String custToken = JsonPath.read(mockMvc.perform(post("/customer/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"" + phone + "\",\"fullName\":\"Khách Hủy\",\"password\":\"Secret123!\"}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.accessToken");

        // Order 1: customer cancels while still PENDING & unpaid -> succeeds
        String order1Body = mockMvc.perform(post("/public/takeaway-orders")
                .header("Authorization", "Bearer " + custToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"guestName\":\"Khách Hủy\",\"guestPhone\":\"" + phone
                    + "\",\"payMethod\":\"CASH\",\"items\":[{\"menuItemId\":" + bunDau.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int order1Id = JsonPath.read(order1Body, "$.orderId");

        mockMvc.perform(put("/customer/me/orders/" + order1Id + "/cancel")
                .header("Authorization", "Bearer " + custToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"reason\":\"Đổi kế hoạch\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("CANCELLED"))
            .andExpect(jsonPath("$.takeawayStage").value("CANCELLED"));

        // Order 2: HOST rejects with reason -> REJECTED; OWNER cannot reject (403)
        String order2Body = mockMvc.perform(post("/public/takeaway-orders")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"guestName\":\"Khách B\",\"guestPhone\":\"0988776655\","
                    + "\"payMethod\":\"CASH\",\"items\":[{\"menuItemId\":" + bunDau.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int order2Id = JsonPath.read(order2Body, "$.orderId");

        mockMvc.perform(put("/orders/" + order2Id + "/takeaway/reject").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Thử quyền\"}"))
            .andExpect(status().isForbidden());

        mockMvc.perform(put("/orders/" + order2Id + "/takeaway/reject").with(as(hostA))
                .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Hết hộp đóng gói\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("CANCELLED"))
            .andExpect(jsonPath("$.takeawayStage").value("REJECTED"));
    }

    @Test
    void scheduledPickupHours_cookingCancelGuard_singleStockDeduction_andExpiryReleasesVoucherAndPoints() throws Exception {
        // 1. Scheduled pickup outside opening hours (03:00 AM tomorrow) is rejected with 400
        String badPickup = LocalDate.now().plusDays(1).atTime(3, 0).toString();
        mockMvc.perform(post("/public/takeaway-orders")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"guestName\":\"Khách Sáng Sớm\",\"guestPhone\":\"0911223399\","
                    + "\"payMethod\":\"CASH\",\"pickupAt\":\"" + badPickup + "\","
                    + "\"items\":[{\"menuItemId\":" + bunDau.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isBadRequest());

        // 2. Link a recipe ingredient (200g per portion) to bunDau and stock 1000g at branchA
        IngredientEntity ing = new IngredientEntity();
        ing.setCode("ING" + unique());
        ing.setName("Đậu mơ " + unique());
        ing.setUnit("g");
        ing.setMinStock(BigDecimal.TEN);
        ing = ingredientRepository.save(ing);
        RecipeEntity rec = new RecipeEntity();
        rec.setMenuItemId(bunDau.getId());
        rec.setIngredientId(ing.getId());
        rec.setQuantity(BigDecimal.valueOf(200));
        recipeRepository.save(rec);
        BranchInventoryEntity inv = new BranchInventoryEntity();
        inv.setBranchId(branchA.getId());
        inv.setIngredientId(ing.getId());
        inv.setQuantity(BigDecimal.valueOf(1000));
        branchInventoryRepository.save(inv);

        // Place & confirm a 2-portion takeaway -> start cooking deducts 400g ONCE (1000 -> 600)
        String cookBody = mockMvc.perform(post("/public/takeaway-orders")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"guestName\":\"Khách Kho\",\"guestPhone\":\"0911223388\","
                    + "\"payMethod\":\"CASH\",\"items\":[{\"menuItemId\":" + bunDau.getId() + ",\"quantity\":2}]}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int cookOrderId = JsonPath.read(cookBody, "$.orderId");
        int cookTotal = ((Number) JsonPath.read(cookBody, "$.totalAmount")).intValue();

        String confBody = mockMvc.perform(put("/orders/" + cookOrderId + "/takeaway/confirm").with(as(hostA)))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        int cookItemId = JsonPath.read(confBody, "$.items[0].id");

        mockMvc.perform(put("/kitchen/items/" + cookItemId + "/start").with(as(kitchenA)))
            .andExpect(status().isOk());

        // Direct cancellation while COOKING must be blocked (409 APPROVAL_REQUIRED), even for cashier
        mockMvc.perform(put("/orders/" + cookOrderId + "/cancel").with(as(cashierA)))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("APPROVAL_REQUIRED"));

        // Finish ready -> pack -> readyForPickup -> pay -> handover: stock must STILL be 600g (never deducted twice)
        mockMvc.perform(put("/kitchen/items/" + cookItemId + "/ready").with(as(kitchenA))).andExpect(status().isOk());
        mockMvc.perform(put("/orders/" + cookOrderId + "/takeaway/pack").with(as(waiterA))).andExpect(status().isOk());
        mockMvc.perform(put("/orders/" + cookOrderId + "/takeaway/ready").with(as(waiterA))).andExpect(status().isOk());
        pay(cashierA, cookOrderId, cookTotal).andExpect(status().isCreated());
        mockMvc.perform(put("/orders/" + cookOrderId + "/takeaway/handover").with(as(cashierA))).andExpect(status().isOk());

        BigDecimal remaining = branchInventoryRepository.findByBranchIdAndIngredientId(branchA.getId(), ing.getId())
            .orElseThrow().getQuantity();
        assertThat(remaining).isEqualByComparingTo(BigDecimal.valueOf(600));

        // 3. Unpaid web takeaway expiry releases promotion usage AND refunds spent loyalty points
        String promoCode = "TWEXP" + unique();
        PromotionEntity promo = new PromotionEntity();
        promo.setCode(promoCode);
        promo.setName("Giảm 10k");
        promo.setDiscountType(DiscountType.FIXED_AMOUNT);
        promo.setDiscountValue(BigDecimal.valueOf(10000));
        promo.setMinOrderAmount(BigDecimal.ZERO);
        promo.setUsageLimit(5);
        promo.setUsedCount(0);
        promo.setStartAt(LocalDateTime.now().minusHours(1));
        promo.setEndAt(LocalDateTime.now().plusDays(1));
        promo.setIsActive(true);
        promo = promotionRepository.save(promo);

        String expPhone = "09" + String.format("%08d", unique());
        String expToken = JsonPath.read(mockMvc.perform(post("/customer/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"" + expPhone + "\",\"fullName\":\"Khách Hết Hạn\",\"password\":\"Secret123!\"}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.accessToken");
        CustomerEntity expCustomer = customerRepository.findByPhone(expPhone).orElseThrow();
        expCustomer.setPoints(50);
        customerRepository.save(expCustomer);

        String expOrder = mockMvc.perform(post("/public/takeaway-orders")
                .header("Authorization", "Bearer " + expToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"guestName\":\"Khách Hết Hạn\",\"guestPhone\":\"" + expPhone
                    + "\",\"payMethod\":\"CASH\",\"promotionCode\":\"" + promoCode + "\",\"pointsToUse\":20,"
                    + "\"items\":[{\"menuItemId\":" + bunDau.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int expOrderId = JsonPath.read(expOrder, "$.orderId");

        assertThat(promotionRepository.findById(promo.getId()).orElseThrow().getUsedCount()).isEqualTo(1);
        assertThat(customerRepository.findById(expCustomer.getId()).orElseThrow().getPoints()).isEqualTo(30);

        jdbcTemplate.update("update orders set opened_at = now() - interval '35 minutes' where id = ?", expOrderId);
        orderService.cancelExpiredWebTakeaways(30);

        assertThat(promotionRepository.findById(promo.getId()).orElseThrow().getUsedCount()).isZero();
        assertThat(customerRepository.findById(expCustomer.getId()).orElseThrow().getPoints()).isEqualTo(50);
    }
}
