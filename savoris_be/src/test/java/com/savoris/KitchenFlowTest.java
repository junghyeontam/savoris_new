package com.savoris;

import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.BranchInventoryEntity;
import com.savoris.entity.IngredientEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.RecipeEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.BranchInventoryRepository;
import com.savoris.repository.IngredientRepository;
import com.savoris.repository.RecipeRepository;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import java.math.BigDecimal;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class KitchenFlowTest extends IntegrationTestSupport {

    @Autowired private IngredientRepository ingredientRepository;
    @Autowired private BranchInventoryRepository branchInventoryRepository;
    @Autowired private RecipeRepository recipeRepository;

    private BranchEntity branch;
    private StaffEntity pos;
    private StaffEntity chef;
    private MenuItemEntity pho;
    private MenuItemEntity rice;

    @BeforeEach
    void setUp() {
        branch = createBranch(null);
        pos = createStaff(StaffRole.CASHIER, branch);
        ensureCashSessionOpen(pos);
        chef = createStaff(StaffRole.KITCHEN, branch);
        pho = createMenuItem("Pho bo", 55000);
        rice = createMenuItem("Com rang", 45000);
    }

    private String order(String type, Integer table, int[]... dishes) throws Exception {
        return mockMvc.perform(post("/orders").with(as(pos)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, type, table, dishes)))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
    }

    @Test
    void posMarksAReadyDishServed_butCannotCook() throws Exception {
        int itemId = JsonPath.read(order("DINE_IN", table(branch, 2), dish(pho, 1)), "$.items[0].id");

        mockMvc.perform(put("/kitchen/items/" + itemId + "/start").with(as(pos)))
            .andExpect(status().isForbidden());
        mockMvc.perform(put("/kitchen/items/" + itemId + "/start").with(as(chef))).andExpect(status().isOk());
        mockMvc.perform(put("/kitchen/items/" + itemId + "/ready").with(as(chef))).andExpect(status().isOk());

        // The floor brings the dish out from the POS screen
        mockMvc.perform(put("/kitchen/items/" + itemId + "/served").with(as(pos)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("SERVED"));
    }

    @Test
    void queueShowsDishesFirstComeFirstServed_withOrderInfo() throws Exception {
        String first = order("DINE_IN", table(branch, 3), dish(pho, 2));
        order("TAKEAWAY", null, dish(rice, 1));

        mockMvc.perform(get("/kitchen/branches/" + branch.getId() + "/queue").with(as(chef)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(2)))
            .andExpect(jsonPath("$[0].itemName").value("Pho bo"))
            .andExpect(jsonPath("$[0].quantity").value(2))
            .andExpect(jsonPath("$[0].tableId").value(table(branch, 3)))
            .andExpect(jsonPath("$[0].orderCode").value((String) JsonPath.read(first, "$.code")))
            .andExpect(jsonPath("$[0].status").value("PENDING"))
            .andExpect(jsonPath("$[1].itemName").value("Com rang"))
            .andExpect(jsonPath("$[1].orderType").value("TAKEAWAY"));
    }

    @Test
    void dishMovesThroughKitchen_andLeavesQueueWhenServed() throws Exception {
        int itemId = JsonPath.read(order("DINE_IN", table(branch, 1), dish(pho, 1)), "$.items[0].id");

        mockMvc.perform(put("/kitchen/items/" + itemId + "/start").with(as(chef)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("COOKING"))
            .andExpect(jsonPath("$.cookedBy").value(chef.getId()));

        // Cannot skip steps or go back
        mockMvc.perform(put("/kitchen/items/" + itemId + "/served").with(as(pos)))
            .andExpect(status().isConflict());
        mockMvc.perform(put("/kitchen/items/" + itemId + "/start").with(as(chef)))
            .andExpect(status().isConflict());

        mockMvc.perform(put("/kitchen/items/" + itemId + "/ready").with(as(chef)))
            .andExpect(jsonPath("$.status").value("READY"));
        mockMvc.perform(put("/kitchen/items/" + itemId + "/served").with(as(pos)))
            .andExpect(jsonPath("$.status").value("SERVED"));

        mockMvc.perform(get("/kitchen/branches/" + branch.getId() + "/queue").with(as(chef)))
            .andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void whenManyCooksGrabTheSameDishAtOnce_exactlyOneGetsIt() throws Exception {
        int itemId = JsonPath.read(order("DINE_IN", table(branch, 1), dish(pho, 1)), "$.items[0].id");
        List<StaffEntity> cooks = new ArrayList<>();
        for (int i = 0; i < 8; i++) cooks.add(createStaff(StaffRole.KITCHEN, branch));

        ExecutorService pool = Executors.newFixedThreadPool(cooks.size());
        try {
            List<Callable<Integer>> attempts = cooks.stream()
                .<Callable<Integer>>map(cook -> () -> mockMvc
                    .perform(put("/kitchen/items/" + itemId + "/start").with(as(cook)))
                    .andReturn().getResponse().getStatus())
                .toList();
            List<Integer> statuses = new ArrayList<>();
            for (Future<Integer> f : pool.invokeAll(attempts)) statuses.add(f.get());

            assertThat(statuses).filteredOn(s -> s == 200).hasSize(1);
            assertThat(statuses).filteredOn(s -> s == 409).hasSize(cooks.size() - 1);
        } finally {
            pool.shutdown();
        }
    }

    @Test
    void cookFromAnotherBranchCannotSeeOrTouchThisKitchen() throws Exception {
        int itemId = JsonPath.read(order("DINE_IN", table(branch, 1), dish(pho, 1)), "$.items[0].id");
        StaffEntity outsider = createStaff(StaffRole.KITCHEN, createBranch(null));

        mockMvc.perform(get("/kitchen/branches/" + branch.getId() + "/queue").with(as(outsider)))
            .andExpect(status().isForbidden());
        mockMvc.perform(put("/kitchen/items/" + itemId + "/start").with(as(outsider)))
            .andExpect(status().isForbidden());
    }

    @Test
    void kitchenCanMarkPendingDishReadyDirectly_deductingStockOnce_andServingCleanly() throws Exception {
        IngredientEntity ing = new IngredientEntity();
        ing.setCode("KDR" + unique());
        ing.setName("Thịt bò " + unique());
        ing.setUnit("g");
        ing.setMinStock(BigDecimal.ZERO);
        ing = ingredientRepository.save(ing);

        BranchInventoryEntity stock = new BranchInventoryEntity();
        stock.setBranchId(branch.getId());
        stock.setIngredientId(ing.getId());
        stock.setQuantity(BigDecimal.valueOf(1000));
        branchInventoryRepository.save(stock);

        RecipeEntity recipe = new RecipeEntity();
        recipe.setMenuItemId(pho.getId());
        recipe.setIngredientId(ing.getId());
        recipe.setQuantity(BigDecimal.valueOf(200));
        recipeRepository.save(recipe);

        // Order 2 portions of Pho (PENDING, no /start call)
        int itemId = JsonPath.read(order("DINE_IN", table(branch, 4), dish(pho, 2)), "$.items[0].id");
        assertThat(branchInventoryRepository.findByBranchIdAndIngredientId(branch.getId(), ing.getId())
            .orElseThrow().getQuantity()).isEqualByComparingTo(BigDecimal.valueOf(1000));

        // Direct PENDING -> READY deducts 2 * 200 = 400g once
        mockMvc.perform(put("/kitchen/items/" + itemId + "/ready").with(as(chef)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("READY"))
            .andExpect(jsonPath("$.cookedBy").value(chef.getId()));
        assertThat(branchInventoryRepository.findByBranchIdAndIngredientId(branch.getId(), ing.getId())
            .orElseThrow().getQuantity()).isEqualByComparingTo(BigDecimal.valueOf(600));

        // Second /ready call fails cleanly with 409 and never double-deducts
        mockMvc.perform(put("/kitchen/items/" + itemId + "/ready").with(as(chef)))
            .andExpect(status().isConflict());
        assertThat(branchInventoryRepository.findByBranchIdAndIngredientId(branch.getId(), ing.getId())
            .orElseThrow().getQuantity()).isEqualByComparingTo(BigDecimal.valueOf(600));

        // POS serves READY dish cleanly
        mockMvc.perform(put("/kitchen/items/" + itemId + "/served").with(as(pos)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("SERVED"));
    }

    @Test
    void cashierVoidRequestRequiresKitchenConfirmOrReject_andBlocksPaymentWhilePending() throws Exception {
        String created = order("DINE_IN", table(branch, 2), dish(pho, 1), dish(rice, 1));
        int orderId = JsonPath.read(created, "$.id");
        int item1 = JsonPath.read(created, "$.items[0].id");
        int item2 = JsonPath.read(created, "$.items[1].id");
        long initialTotal = ((Number) JsonPath.read(created, "$.totalAmount")).longValue();

        // 1. Cashier requests void on item 1 (PENDING) -> VOID_REQUESTED, total unchanged
        mockMvc.perform(put("/orders/" + orderId + "/items/" + item1 + "/cancel").with(as(pos))
                .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Khách đổi ý\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[0].status").value("VOID_REQUESTED"))
            .andExpect(jsonPath("$.items[0].voidReason").value("Khách đổi ý"))
            .andExpect(jsonPath("$.totalAmount").value(initialTotal));

        // Payment is blocked while an item is awaiting kitchen void decision
        mockMvc.perform(post("/payments").with(as(pos)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + orderId + ",\"paymentMethod\":\"BANK_TRANSFER\"}"))
            .andExpect(status().isConflict());

        // 2. Kitchen APPROVES void on item 1 -> CANCELLED, total recalculated downward
        mockMvc.perform(put("/kitchen/items/" + item1 + "/void-decision").with(as(chef))
                .contentType(MediaType.APPLICATION_JSON).content("{\"approve\":true}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("CANCELLED"));

        mockMvc.perform(get("/orders/" + orderId).with(as(pos)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[0].status").value("CANCELLED"))
            .andExpect(jsonPath("$.items[0].voidDecision").value("APPROVED"))
            .andExpect(jsonPath("$.totalAmount").value(initialTotal - 55000));

        // 3. Cashier requests void on item 2 -> Kitchen REJECTS with reason -> returns to PENDING with voidRejectReason
        mockMvc.perform(put("/orders/" + orderId + "/items/" + item2 + "/cancel").with(as(pos))
                .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Bấm nhầm\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[1].status").value("VOID_REQUESTED"));

        mockMvc.perform(put("/kitchen/items/" + item2 + "/void-decision").with(as(chef))
                .contentType(MediaType.APPLICATION_JSON).content("{\"approve\":false,\"reason\":\"Đang chế biến gần xong\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("PENDING"));

        mockMvc.perform(get("/orders/" + orderId).with(as(pos)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[1].status").value("PENDING"))
            .andExpect(jsonPath("$.items[1].voidDecision").value("REJECTED"))
            .andExpect(jsonPath("$.items[1].voidRejectReason").value("Đang chế biến gần xong"));

        // Kitchen can continue and mark item 2 READY normally
        mockMvc.perform(put("/kitchen/items/" + item2 + "/ready").with(as(chef)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("READY"));
    }
}
