package com.savoris;

import com.savoris.constant.StaffRole;
import com.savoris.constant.StockMovementType;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.BranchInventoryEntity;
import com.savoris.entity.IngredientEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.entity.SupplierEntity;
import com.savoris.repository.BranchInventoryRepository;
import com.savoris.repository.IngredientRepository;
import com.savoris.repository.StockMovementRepository;
import com.savoris.repository.SupplierRepository;
import com.savoris.security.Permission;
import com.savoris.security.RolePermissions;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ShiftAndPurchasingTest extends IntegrationTestSupport {

    @Autowired SupplierRepository supplierRepository;
    @Autowired IngredientRepository ingredientRepository;
    @Autowired BranchInventoryRepository branchInventoryRepository;
    @Autowired StockMovementRepository stockMovementRepository;

    private BranchEntity branch;
    private StaffEntity manager;
    private StaffEntity cashier;
    private StaffEntity warehouse;

    @BeforeEach
    void setUp() {
        branch = createBranch(null);
        manager = createStaff(StaffRole.BRANCH_MANAGER, branch);
        cashier = createStaff(StaffRole.CASHIER, branch);
        warehouse = createStaff(StaffRole.KITCHEN, branch);
    }

    // ---------------------------------------------------------------- removed shifts check

    @Test
    void staffWorkShiftsAreRemoved_forAllRoles() throws Exception {
        assertThat(RolePermissions.of(StaffRole.BRANCH_MANAGER)).doesNotContain(Permission.CASH_SESSION);
        assertThat(RolePermissions.of(StaffRole.BRANCH_MANAGER))
            .noneMatch(p -> p.name().equals("SHIFT_MANAGE"));
        mockMvc.perform(get("/shifts/me").with(as(cashier))).andExpect(status().isNotFound());
        mockMvc.perform(get("/branches/" + branch.getId() + "/shifts").with(as(manager))).andExpect(status().isNotFound());
    }

    // ---------------------------------------------------------------- purchasing

    @Test
    void purchaseOrderGoesDraftOrderedReceived_andTheStockGoesUp() throws Exception {
        SupplierEntity supplier = supplier();
        IngredientEntity beef = ingredient("Beef");
        IngredientEntity rice = ingredient("Rice");
        stock(beef, "2");  // rice is not stocked here yet: receiving creates its row

        String draft = mockMvc.perform(post("/purchase-orders").with(as(manager)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"supplierId\":" + supplier.getId() + ",\"items\":["
                    + "{\"ingredientId\":" + beef.getId() + ",\"quantity\":10,\"unitPrice\":250000},"
                    + "{\"ingredientId\":" + rice.getId() + ",\"quantity\":50,\"unitPrice\":18000}]}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.status").value("DRAFT"))
            .andExpect(jsonPath("$.code").value(org.hamcrest.Matchers.startsWith("PN" + branch.getId() + "-")))
            .andExpect(jsonPath("$.totalAmount").value(3400000))
            .andReturn().getResponse().getContentAsString();
        int poId = JsonPath.read(draft, "$.id");
        int beefLine = JsonPath.read(draft, "$.items[0].id");

        mockMvc.perform(put("/purchase-orders/" + poId + "/receive").with(as(manager))).andExpect(status().isConflict());
        mockMvc.perform(put("/purchase-orders/" + poId + "/order").with(as(warehouse))).andExpect(status().isForbidden());
        mockMvc.perform(put("/purchase-orders/" + poId + "/order").with(as(manager)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("ORDERED"));

        // Only 8 kg of beef arrived; rice in full
        mockMvc.perform(put("/purchase-orders/" + poId + "/receive").with(as(manager)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"items\":[{\"itemId\":" + beefLine + ",\"receivedQuantity\":8}]}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("RECEIVED"))
            .andExpect(jsonPath("$.totalAmount").value(2900000));

        assertThat(stockOf(beef)).isEqualByComparingTo("10");
        assertThat(stockOf(rice)).isEqualByComparingTo("50");
        assertThat(stockMovementRepository.findAll().stream()
            .filter(m -> poId == (m.getPurchaseOrderId() == null ? -1 : m.getPurchaseOrderId()))
            .allMatch(m -> m.getType() == StockMovementType.IMPORT)).isTrue();

        // Received goods cannot be received again or cancelled
        mockMvc.perform(put("/purchase-orders/" + poId + "/receive").with(as(manager))).andExpect(status().isConflict());
        mockMvc.perform(put("/purchase-orders/" + poId + "/cancel").with(as(manager))).andExpect(status().isConflict());
        assertThat(stockOf(beef)).isEqualByComparingTo("10");
    }

    @Test
    void purchaseOrderRulesAreEnforced() throws Exception {
        SupplierEntity supplier = supplier();
        IngredientEntity beef = ingredient("Beef");
        String line = "{\"ingredientId\":" + beef.getId() + ",\"quantity\":1,\"unitPrice\":1000}";

        mockMvc.perform(post("/purchase-orders").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"supplierId\":" + supplier.getId() + ",\"items\":[" + line + "]}"))
            .andExpect(status().isForbidden());
        StaffEntity otherWarehouse = createStaff(StaffRole.BRANCH_MANAGER, createBranch(null));
        mockMvc.perform(post("/purchase-orders").with(as(otherWarehouse)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"supplierId\":" + supplier.getId() + ",\"items\":[" + line + "]}"))
            .andExpect(status().isForbidden());
        mockMvc.perform(post("/purchase-orders").with(as(manager)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"supplierId\":" + supplier.getId() + ",\"items\":[" + line + "," + line + "]}"))
            .andExpect(status().isBadRequest());

        String draft = mockMvc.perform(post("/purchase-orders").with(as(manager)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"supplierId\":" + supplier.getId() + ",\"items\":[" + line + "]}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int poId = JsonPath.read(draft, "$.id");
        mockMvc.perform(put("/purchase-orders/" + poId + "/cancel").with(as(manager)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("CANCELLED"));

        mockMvc.perform(get("/purchase-orders/branch/" + branch.getId()).with(as(manager)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(1)));
        mockMvc.perform(get("/ingredients").with(as(manager))).andExpect(status().isOk());
    }

    private SupplierEntity supplier() {
        SupplierEntity supplier = new SupplierEntity();
        supplier.setName("Supplier " + unique());
        supplier.setIsActive(true);
        return supplierRepository.save(supplier);
    }

    private IngredientEntity ingredient(String name) {
        IngredientEntity ingredient = new IngredientEntity();
        ingredient.setCode("P" + unique());
        ingredient.setName(name);
        ingredient.setUnit("kg");
        return ingredientRepository.save(ingredient);
    }

    private void stock(IngredientEntity ingredient, String quantity) {
        BranchInventoryEntity stock = new BranchInventoryEntity();
        stock.setBranchId(branch.getId());
        stock.setIngredientId(ingredient.getId());
        stock.setQuantity(new BigDecimal(quantity));
        branchInventoryRepository.save(stock);
    }

    private BigDecimal stockOf(IngredientEntity ingredient) {
        return branchInventoryRepository.findByBranchIdAndIngredientId(branch.getId(), ingredient.getId()).orElseThrow().getQuantity();
    }
}
