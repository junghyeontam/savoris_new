package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.KitchenStation;
import com.savoris.constant.OrderItemStatus;
import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.OrderItemEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.BranchInventoryRepository;
import com.savoris.repository.OrderItemRepository;
import com.savoris.repository.OrderRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * End-to-end verification of V53 + KDS Bar routing across all 3 ordering channels:
 * 1) DINE_IN at table (food -> KITCHEN, beverages -> BAR) + FEFO deduction on start
 * 2) POS TAKEAWAY counter orders with beverages
 * 3) WEB_TAKEAWAY online orders with beverages (both CASH and BANK_TRANSFER via SePay webhook)
 * 4) Automatic BAR station inference when creating a new beverage item
 */
@TestPropertySource(properties = "savoris.sepay.api-key=test-sepay-key")
class BeverageKdsWorkflowTest extends IntegrationTestSupport {

    private static final String ACCOUNT = "0987654321";

    @Autowired private OrderRepository orderRepository;
    @Autowired private OrderItemRepository orderItemRepository;
    @Autowired private BranchInventoryRepository branchInventoryRepository;

    private BranchEntity branch;
    private StaffEntity owner;
    private StaffEntity manager;
    private StaffEntity cashier;
    private StaffEntity kitchenBar;
    private MenuItemEntity pho;
    private MenuItemEntity beer;
    private MenuItemEntity peachTea;

    @BeforeEach
    void setUp() throws Exception {
        branch = createBranch(null);
        owner = createStaff(StaffRole.OWNER, null);
        manager = createStaff(StaffRole.BRANCH_MANAGER, branch);
        cashier = createStaff(StaffRole.CASHIER, branch);
        kitchenBar = createStaff(StaffRole.KITCHEN, branch);
        ensureCashSessionOpen(cashier);

        pho = menuItemRepository.findByCode("MC01").orElseThrow();
        beer = menuItemRepository.findByCode("DU06").orElseThrow();
        peachTea = menuItemRepository.findByCode("DU05").orElseThrow();

        mockMvc.perform(put("/settings/branches/" + branch.getId() + "/bank-account").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"bank\":\"MBBank\",\"accountNumber\":\"" + ACCOUNT + "\",\"accountName\":\"SAVORIS\"}"))
            .andExpect(status().isOk());
    }

    @AfterEach
    void tearDown() throws Exception {
        mockMvc.perform(put("/settings/branches/" + branch.getId() + "/bank-account").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"bank\":\"\",\"accountNumber\":\"\",\"accountName\":\"\"}"))
            .andExpect(status().isOk());
    }

    @Test
    void v57MarksSeededBeveragesAsCounterReady_andNewBeveragesSkipKitchen() throws Exception {
        for (String code : List.of("DU01", "DU02", "DU03", "DU04", "DU05", "DU06", "TM01", "TM02", "TM03")) {
            MenuItemEntity item = menuItemRepository.findByCode(code).orElseThrow();
            assertThat(item.getNeedsKitchen()).as("needsKitchen of %s", code).isFalse();
        }

        // Public branch menu shows beverage with needsKitchen=false
        mockMvc.perform(get("/public/branches/" + branch.getId() + "/menu"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.menu[?(@.code == 'DU06')].needsKitchen", hasItem(false)));

        // Creating a new dish under category "Đồ uống" automatically skips Kitchen (needsKitchen=false)
        Integer drinkCatId = menuCategoryRepository.findByNameContainingIgnoreCase("Đồ uống").stream()
            .findFirst().orElseThrow().getId();
        String newCode = "DU" + unique();
        String created = mockMvc.perform(post("/menu-items").with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"" + newCode + "\",\"name\":\"Nước ép dứa " + unique() + "\",\"categoryId\":"
                    + drinkCatId + ",\"basePrice\":45000,\"unit\":\"Ly\",\"isActive\":true,\"takeawayAvailable\":true}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.needsKitchen").value(false))
            .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<String>read(created, "$.code")).isEqualTo(newCode);
    }

    @Test
    void dineInBeverageSkipsKitchenScreen_deductsStockImmediately_andCompletesCleanly() throws Exception {
        // Attach a recipe to peachTea so immediate FEFO deduction on counter-ready order is verified
        String ingName = "Tra dao syrup " + unique();
        mockMvc.perform(post("/inventory/branch/" + branch.getId() + "/import").with(as(manager))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"rows\":[{\"name\":\"" + ingName + "\",\"unit\":\"ml\",\"quantity\":500,\"minStock\":50}]}"))
            .andExpect(status().isOk());
        int ingId = JsonPath.read(mockMvc.perform(get("/inventory/branch/" + branch.getId()).with(as(manager)))
            .andReturn().getResponse().getContentAsString(), "$[0].ingredientId");
        mockMvc.perform(put("/menu-items/" + peachTea.getId() + "/recipe").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"lines\":[{\"ingredientId\":" + ingId + ",\"quantity\":50}]}"))
            .andExpect(status().isOk());

        try {
            int t1 = table(branch, 1);
            String orderJson = mockMvc.perform(post("/orders").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                    .content(orderJson(branch, "DINE_IN", t1, dish(pho, 1), dish(peachTea, 2))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.items[0].status").value("PENDING"))
                .andExpect(jsonPath("$.items[1].status").value("READY"))
                .andReturn().getResponse().getContentAsString();
            int orderId = JsonPath.read(orderJson, "$.id");
            int phoItemId = JsonPath.read(orderJson, "$.items[0].id");
            int teaItemId = JsonPath.read(orderJson, "$.items[1].id");
            long total = ((Number) JsonPath.read(orderJson, "$.totalAmount")).longValue();

            // Queue checks: Kitchen screen NEVER shows peachTea regardless of station parameter
            String allQ = mockMvc.perform(get("/kitchen/branches/" + branch.getId() + "/queue").with(as(kitchenBar)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
            assertThat(JsonPath.<List<Integer>>read(allQ, "$[*].itemId")).containsExactly(phoItemId);

            String barQ = mockMvc.perform(get("/kitchen/branches/" + branch.getId() + "/queue?station=BAR").with(as(kitchenBar)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
            assertThat(JsonPath.<List<Integer>>read(barQ, "$[*].itemId")).doesNotContain(teaItemId);

            // Stock deducted immediately on order for counter-ready drink (500 - 2 * 50 = 400 ml)
            assertThat(remainingStock(branch.getId(), ingId)).isEqualByComparingTo("400");

            // Kitchen finishes only pho -> POS serves both -> pay -> complete -> table CLEANING -> AVAILABLE
            mockMvc.perform(put("/kitchen/items/" + phoItemId + "/ready").with(as(kitchenBar))).andExpect(status().isOk());
            mockMvc.perform(put("/kitchen/items/" + teaItemId + "/served").with(as(cashier))).andExpect(status().isOk());
            mockMvc.perform(put("/kitchen/items/" + phoItemId + "/served").with(as(cashier))).andExpect(status().isOk());
            pay(cashier, orderId, total).andExpect(status().isCreated());
            mockMvc.perform(put("/orders/" + orderId + "/complete").with(as(cashier)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"));

            mockMvc.perform(get("/branches/" + branch.getId() + "/tables").with(as(cashier)))
                .andExpect(jsonPath("$[?(@.id == " + t1 + ")].status", hasItem("CLEANING")));
            mockMvc.perform(put("/tables/" + t1 + "/status").with(as(cashier))
                    .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"AVAILABLE\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("AVAILABLE"));
        } finally {
            mockMvc.perform(put("/menu-items/" + peachTea.getId() + "/recipe").with(as(owner))
                    .contentType(MediaType.APPLICATION_JSON).content("{\"lines\":[]}"))
                .andExpect(status().isOk());
        }
    }

    @Test
    void posTakeawayAndWebTakeawayBeveragesSkipKitchenScreenEndToEnd() throws Exception {
        // Channel A: POS Takeaway order with beer (DU06) is READY_FOR_PICKUP immediately without kitchen
        String posTkJson = mockMvc.perform(post("/orders").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "TAKEAWAY", null, dish(beer, 2))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.takeawayStage").value("READY_FOR_PICKUP"))
            .andExpect(jsonPath("$.items[0].status").value("READY"))
            .andReturn().getResponse().getContentAsString();
        int posTkId = JsonPath.read(posTkJson, "$.id");
        int posTkItemId = JsonPath.read(posTkJson, "$.items[0].id");
        long posTkTotal = ((Number) JsonPath.read(posTkJson, "$.totalAmount")).longValue();

        String queueA = mockMvc.perform(get("/kitchen/branches/" + branch.getId() + "/queue").with(as(kitchenBar)))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<Integer>>read(queueA, "$[*].itemId")).doesNotContain(posTkItemId);

        pay(cashier, posTkId, posTkTotal).andExpect(status().isCreated());
        mockMvc.perform(put("/orders/" + posTkId + "/takeaway/handover").with(as(cashier)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("COMPLETED"))
            .andExpect(jsonPath("$.takeawayStage").value("COMPLETED"));

        // Channel B: WEB_TAKEAWAY (BANK_TRANSFER) -> never enters kitchen screen -> READY_FOR_PICKUP once paid
        String webBankJson = mockMvc.perform(post("/public/takeaway-orders").contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Anh Minh\",\"guestPhone\":\"0913334445\","
                    + "\"payMethod\":\"BANK_TRANSFER\",\"items\":[{\"menuItemId\":" + peachTea.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int webBankId = JsonPath.read(webBankJson, "$.orderId");
        String webBankToken = JsonPath.read(webBankJson, "$.token");
        int webBankItemId = orderItemRepository.findByOrderId(webBankId).get(0).getId();

        mockMvc.perform(put("/orders/" + webBankId + "/takeaway/confirm").with(as(cashier)))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("ORDER_NOT_PAID"));

        payTransfer(cashier, webBankId).andExpect(status().isCreated());

        String queueAfterConfirm = mockMvc.perform(get("/kitchen/branches/" + branch.getId() + "/queue").with(as(kitchenBar)))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<Integer>>read(queueAfterConfirm, "$[*].itemId")).doesNotContain(webBankItemId);

        mockMvc.perform(get("/public/takeaway-orders/" + webBankToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.takeawayStage").value("READY_FOR_PICKUP"));
        mockMvc.perform(put("/orders/" + webBankId + "/takeaway/dispatch").with(as(cashier))).andExpect(status().isOk());
        mockMvc.perform(post("/public/takeaway-orders/" + webBankToken + "/confirm-received")).andExpect(status().isOk());

        mockMvc.perform(get("/public/takeaway-orders/" + webBankToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.takeawayStage").value("COMPLETED"))
            .andExpect(jsonPath("$.paid").value(true));

        // Channel C: WEB_TAKEAWAY (BANK_TRANSFER via SePay) -> never enters kitchen screen -> READY_FOR_PICKUP on webhook
        String webQrJson = mockMvc.perform(post("/public/takeaway-orders").contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Chị Hoa\",\"guestPhone\":\"0915556667\","
                    + "\"payMethod\":\"BANK_TRANSFER\",\"items\":[{\"menuItemId\":" + beer.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int webQrId = JsonPath.read(webQrJson, "$.orderId");
        String webQrCode = JsonPath.read(webQrJson, "$.code");
        String webQrToken = JsonPath.read(webQrJson, "$.token");
        long webQrTotal = ((Number) JsonPath.read(webQrJson, "$.totalAmount")).longValue();
        int webQrItemId = orderItemRepository.findByOrderId(webQrId).get(0).getId();

        long txId = 900_000L + unique();
        mockMvc.perform(post("/public/sepay/webhook")
                .header("Authorization", "Apikey test-sepay-key")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"id\":" + txId + ",\"gateway\":\"MBBank\",\"accountNumber\":\"" + ACCOUNT + "\",\"transferType\":\"in\","
                    + "\"transferAmount\":" + webQrTotal + ",\"content\":\"TT " + webQrCode + "\",\"referenceCode\":\"FT" + txId + "\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.success").value(true))
            .andExpect(jsonPath("$.order").value(webQrCode));

        String queueAfterSepay = mockMvc.perform(get("/kitchen/branches/" + branch.getId() + "/queue").with(as(kitchenBar)))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<Integer>>read(queueAfterSepay, "$[*].itemId")).doesNotContain(webQrItemId);

        mockMvc.perform(get("/public/takeaway-orders/" + webQrToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.takeawayStage").value("READY_FOR_PICKUP"));
        mockMvc.perform(put("/orders/" + webQrId + "/takeaway/dispatch").with(as(cashier))).andExpect(status().isOk());
        mockMvc.perform(post("/public/takeaway-orders/" + webQrToken + "/confirm-received")).andExpect(status().isOk());

        mockMvc.perform(get("/public/takeaway-orders/" + webQrToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.takeawayStage").value("COMPLETED"))
            .andExpect(jsonPath("$.paid").value(true));
        assertThat(orderRepository.findById(webQrId).orElseThrow().getStatus().name()).isEqualTo("COMPLETED");
    }

    private BigDecimal remainingStock(Integer branchId, Integer ingredientId) {
        return branchInventoryRepository.findByBranchIdAndIngredientId(branchId, ingredientId)
            .orElseThrow()
            .getQuantity();
    }
}
