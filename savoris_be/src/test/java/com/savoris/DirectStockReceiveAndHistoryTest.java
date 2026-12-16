package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.StaffRole;
import com.savoris.constant.StockMovementType;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.IngredientEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.entity.SupplierEntity;
import com.savoris.repository.AuditLogRepository;
import com.savoris.repository.BranchInventoryRepository;
import com.savoris.repository.IngredientRepository;
import com.savoris.repository.InventoryBatchRepository;
import com.savoris.repository.StockMovementRepository;
import com.savoris.repository.SupplierRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class DirectStockReceiveAndHistoryTest extends IntegrationTestSupport {

    @Autowired private SupplierRepository supplierRepository;
    @Autowired private IngredientRepository ingredientRepository;
    @Autowired private BranchInventoryRepository inventoryRepository;
    @Autowired private InventoryBatchRepository batchRepository;
    @Autowired private StockMovementRepository stockMovementRepository;
    @Autowired private AuditLogRepository auditLogRepository;

    private BranchEntity branchA;
    private BranchEntity branchB;
    private StaffEntity managerA;
    private StaffEntity cashierA;
    private StaffEntity kitchenA;
    private SupplierEntity supplier;
    private IngredientEntity beef;

    @BeforeEach
    void setUp() {
        branchA = createBranch(null);
        branchB = createBranch(null);
        managerA = createStaff(StaffRole.BRANCH_MANAGER, branchA);
        cashierA = createStaff(StaffRole.CASHIER, branchA);
        kitchenA = createStaff(StaffRole.KITCHEN, branchA);

        SupplierEntity s = new SupplierEntity();
        s.setName("NCC Thit " + unique());
        s.setIsActive(true);
        supplier = supplierRepository.save(s);

        IngredientEntity ing = new IngredientEntity();
        ing.setCode("NL" + unique());
        ing.setName("Thit bo " + unique());
        ing.setUnit("kg");
        ing.setMinStock(BigDecimal.valueOf(5));
        beef = ingredientRepository.save(ing);
    }

    @Test
    void directReceive_withSupplier_updatesStockWeightedAvgCostBatchAndMarksPaid() throws Exception {
        // Initial declaration of 20 kg with no cost data
        mockMvc.perform(post("/inventory/branch/" + branchA.getId() + "/import").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"rows\":[{\"name\":\"" + beef.getName() + "\",\"unit\":\"kg\",\"quantity\":20,\"minStock\":5}]}"))
            .andExpect(status().isOk());

        // 1st direct receive: 10 kg @ 200,000 VND, paid immediately by CASH
        mockMvc.perform(post("/purchase-orders/direct-receive").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"supplierId\":" + supplier.getId()
                    + ",\"paid\":true,\"paymentMethod\":\"CASH\",\"note\":\"Giao sang\""
                    + ",\"items\":[{\"ingredientId\":" + beef.getId() + ",\"quantity\":10,\"unitPrice\":200000}]}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.status").value("RECEIVED"))
            .andExpect(jsonPath("$.paymentStatus").value("PAID"))
            .andExpect(jsonPath("$.totalAmount").value(2000000))
            .andExpect(jsonPath("$.receivedAmount").value(2000000))
            .andExpect(jsonPath("$.paidAmount").value(2000000))
            .andExpect(jsonPath("$.payableAmount").value(0))
            .andExpect(jsonPath("$.supplierName").value(supplier.getName()));

        var invAfterFirst = inventoryRepository.findByBranchIdAndIngredientId(branchA.getId(), beef.getId()).orElseThrow();
        assertThat(invAfterFirst.getQuantity()).isEqualByComparingTo("30");
        assertThat(invAfterFirst.getAvgUnitCost()).isEqualByComparingTo("200000.00");

        // 2nd direct receive: 10 kg @ 240,000 VND, unpaid -> weighted avg = (30*200k + 10*240k)/40 = 210,000
        mockMvc.perform(post("/purchase-orders/direct-receive").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"supplierId\":" + supplier.getId()
                    + ",\"paid\":false"
                    + ",\"items\":[{\"ingredientId\":" + beef.getId() + ",\"quantity\":10,\"unitPrice\":240000}]}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.status").value("RECEIVED"))
            .andExpect(jsonPath("$.paymentStatus").value("UNPAID"))
            .andExpect(jsonPath("$.payableAmount").value(2400000));

        var invAfterSecond = inventoryRepository.findByBranchIdAndIngredientId(branchA.getId(), beef.getId()).orElseThrow();
        assertThat(invAfterSecond.getQuantity()).isEqualByComparingTo("40");
        assertThat(invAfterSecond.getAvgUnitCost()).isEqualByComparingTo("210000.00");
        assertThat(batchRepository.findActiveByBranch(branchA.getId())).hasSize(2);

        // History endpoint includes IMPORT and ADJUSTMENT with staff display name
        mockMvc.perform(get("/inventory/branch/" + branchA.getId() + "/movements").with(as(managerA))
                .param("ingredientId", String.valueOf(beef.getId())))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(3)))
            .andExpect(jsonPath("$[*].type", hasItem("IMPORT")))
            .andExpect(jsonPath("$[*].type", hasItem("ADJUSTMENT")))
            .andExpect(jsonPath("$[0].createdByName").value(managerA.getFullName()));

        assertThat(auditLogRepository.findAll().stream()
            .filter(l -> "PURCHASE_ORDER_DIRECT_RECEIVED".equals(l.getAction()) && branchA.getId().equals(l.getBranchId())))
            .hasSize(2);
    }

    @Test
    void directReceive_withoutSupplier_reusesWalkInSupplier_andWasteRecordsCostAndMovement() throws Exception {
        String r1 = mockMvc.perform(post("/purchase-orders/direct-receive").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId()
                    + ",\"items\":[{\"ingredientId\":" + beef.getId() + ",\"quantity\":5,\"unitPrice\":180000}]}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.supplierName").value("Mua lẻ trực tiếp"))
            .andExpect(jsonPath("$.paymentStatus").value("PAID"))
            .andReturn().getResponse().getContentAsString();
        int walkInId1 = JsonPath.read(r1, "$.supplierId");

        String r2 = mockMvc.perform(post("/purchase-orders/direct-receive").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"supplierId\":null"
                    + ",\"items\":[{\"ingredientId\":" + beef.getId() + ",\"quantity\":5,\"unitPrice\":200000}]}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.supplierName").value("Mua lẻ trực tiếp"))
            .andReturn().getResponse().getContentAsString();
        int walkInId2 = JsonPath.read(r2, "$.supplierId");

        assertThat(walkInId2).isEqualTo(walkInId1);

        // Waste 1.5 kg -> quantity 8.5, WASTE movement recorded with unitCost and createdByName
        mockMvc.perform(post("/inventory/branch/" + branchA.getId() + "/waste").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"ingredientId\":" + beef.getId() + ",\"quantity\":1.5,\"reason\":\"Hao hụt sơ chế\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.quantity").value(8.5));

        mockMvc.perform(get("/inventory/branch/" + branchA.getId() + "/movements").with(as(managerA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].type").value("WASTE"))
            .andExpect(jsonPath("$[0].quantity").value(-1.5))
            .andExpect(jsonPath("$[0].unitCost").value(180000))
            .andExpect(jsonPath("$[0].createdByName").value(managerA.getFullName()));
    }

    @Test
    void directReceive_enforcesBranchScopePermissionsAndValidation() throws Exception {
        String validBody = "{\"branchId\":" + branchA.getId() + ",\"supplierId\":" + supplier.getId()
            + ",\"items\":[{\"ingredientId\":" + beef.getId() + ",\"quantity\":2,\"unitPrice\":100000}]}";

        mockMvc.perform(post("/purchase-orders/direct-receive").with(as(cashierA))
                .contentType(MediaType.APPLICATION_JSON).content(validBody))
            .andExpect(status().isForbidden());

        mockMvc.perform(post("/purchase-orders/direct-receive").with(as(kitchenA))
                .contentType(MediaType.APPLICATION_JSON).content(validBody))
            .andExpect(status().isForbidden());

        // Cross-branch isolation: manager of branchA cannot receive into branchB
        String otherBranchBody = "{\"branchId\":" + branchB.getId() + ",\"supplierId\":" + supplier.getId()
            + ",\"items\":[{\"ingredientId\":" + beef.getId() + ",\"quantity\":2,\"unitPrice\":100000}]}";
        mockMvc.perform(post("/purchase-orders/direct-receive").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON).content(otherBranchBody))
            .andExpect(status().isForbidden());

        // Duplicate ingredient
        mockMvc.perform(post("/purchase-orders/direct-receive").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"supplierId\":" + supplier.getId()
                    + ",\"items\":[{\"ingredientId\":" + beef.getId() + ",\"quantity\":1,\"unitPrice\":100000},"
                    + "{\"ingredientId\":" + beef.getId() + ",\"quantity\":2,\"unitPrice\":100000}]}"))
            .andExpect(status().isBadRequest());

        // Inactive supplier
        supplier.setIsActive(false);
        supplierRepository.save(supplier);
        mockMvc.perform(post("/purchase-orders/direct-receive").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON).content(validBody))
            .andExpect(status().isBadRequest());

        // Unsupported paymentMethod
        supplier.setIsActive(true);
        supplierRepository.save(supplier);
        mockMvc.perform(post("/purchase-orders/direct-receive").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"supplierId\":" + supplier.getId()
                    + ",\"paid\":true,\"paymentMethod\":\"CRYPTO\""
                    + ",\"items\":[{\"ingredientId\":" + beef.getId() + ",\"quantity\":1,\"unitPrice\":100000}]}"))
            .andExpect(status().isBadRequest());

        // Quantity 0 or negative unitPrice
        mockMvc.perform(post("/purchase-orders/direct-receive").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"supplierId\":" + supplier.getId()
                    + ",\"items\":[{\"ingredientId\":" + beef.getId() + ",\"quantity\":0,\"unitPrice\":100000}]}"))
            .andExpect(status().isBadRequest());
        mockMvc.perform(post("/purchase-orders/direct-receive").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"supplierId\":" + supplier.getId()
                    + ",\"items\":[{\"ingredientId\":" + beef.getId() + ",\"quantity\":1,\"unitPrice\":-10}]}"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void updateInventory_unchangedQuantity_skipsZeroDeltaMovement_andChangedRecordsDelta() throws Exception {
        mockMvc.perform(post("/inventory/branch/" + branchA.getId() + "/import").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"rows\":[{\"name\":\"" + beef.getName() + "\",\"unit\":\"kg\",\"quantity\":10,\"minStock\":2}]}"))
            .andExpect(status().isOk());

        // Setting the same quantity (10) skips creating a 0-delta ADJUSTMENT movement
        mockMvc.perform(put("/inventory/branch/" + branchA.getId() + "/ingredient/" + beef.getId()).with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"quantity\":10,\"notes\":\"Kiểm kho\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.quantity").value(10));

        var afterSame = stockMovementRepository.findTop100ByBranchIdAndIngredientIdOrderByCreatedAtDescIdDesc(branchA.getId(), beef.getId());
        assertThat(afterSame).hasSize(1);

        // Changing 10 -> 8.5 records -1.5 ADJUSTMENT with createdByName
        mockMvc.perform(put("/inventory/branch/" + branchA.getId() + "/ingredient/" + beef.getId()).with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"quantity\":8.5,\"notes\":\"Kiểm kho\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.quantity").value(8.5));

        var adjustments = stockMovementRepository.findTop100ByBranchIdAndIngredientIdOrderByCreatedAtDescIdDesc(branchA.getId(), beef.getId())
            .stream().filter(m -> m.getType() == StockMovementType.ADJUSTMENT).toList();
        assertThat(adjustments).hasSize(2);
        assertThat(adjustments.get(0).getQuantity()).isEqualByComparingTo("-1.5");

        mockMvc.perform(get("/inventory/branch/" + branchA.getId() + "/movements").with(as(managerA))
                .param("ingredientId", String.valueOf(beef.getId())))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].createdByName").value(managerA.getFullName()));
    }

    @Test
    void chainWideStockEndpoints_visibleToOwner_andStrictlyIsolatedForBranchManager() throws Exception {
        StaffEntity owner = createStaff(StaffRole.OWNER, null);
        StaffEntity managerB = createStaff(StaffRole.BRANCH_MANAGER, branchB);

        // branchA has 10 kg beef (sufficient, minStock = 5)
        mockMvc.perform(post("/purchase-orders/direct-receive").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"supplierId\":" + supplier.getId()
                    + ",\"items\":[{\"ingredientId\":" + beef.getId() + ",\"quantity\":10,\"unitPrice\":200000}]}"))
            .andExpect(status().isCreated());

        // branchB has 3 kg beef (low stock <= minStock 5)
        mockMvc.perform(post("/purchase-orders/direct-receive").with(as(managerB))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchB.getId() + ",\"supplierId\":" + supplier.getId()
                    + ",\"items\":[{\"ingredientId\":" + beef.getId() + ",\"quantity\":3,\"unitPrice\":210000}]}"))
            .andExpect(status().isCreated());

        // OWNER sees both branches across inventory, low-stock (branchB yes, branchA no), purchase orders, and movements
        mockMvc.perform(get("/inventory").with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].branchId", hasItem(branchA.getId())))
            .andExpect(jsonPath("$[*].branchId", hasItem(branchB.getId())))
            .andExpect(jsonPath("$[*].branchName", hasItem(branchA.getName())))
            .andExpect(jsonPath("$[*].branchName", hasItem(branchB.getName())));

        mockMvc.perform(get("/inventory/low-stock").with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].branchId", hasItem(branchB.getId())))
            .andExpect(jsonPath("$[*].branchId", not(hasItem(branchA.getId()))))
            .andExpect(jsonPath("$[*].branchName", hasItem(branchB.getName())));

        mockMvc.perform(get("/purchase-orders").with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].branchId", hasItem(branchA.getId())))
            .andExpect(jsonPath("$[*].branchId", hasItem(branchB.getId())))
            .andExpect(jsonPath("$[*].branchName", hasItem(branchA.getName())))
            .andExpect(jsonPath("$[*].branchName", hasItem(branchB.getName())));

        mockMvc.perform(get("/inventory/movements").with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].branchId", hasItem(branchA.getId())))
            .andExpect(jsonPath("$[*].branchId", hasItem(branchB.getId())))
            .andExpect(jsonPath("$[*].branchName", hasItem(branchA.getName())))
            .andExpect(jsonPath("$[*].branchName", hasItem(branchB.getName())));

        // OWNER filtering by ?branchId=branchA returns only branchA
        mockMvc.perform(get("/inventory").with(as(owner)).param("branchId", String.valueOf(branchA.getId())))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].branchId").value(branchA.getId()));

        // OWNER has read-only access to suppliers & branch purchase orders, and is forbidden from mutating stock
        mockMvc.perform(get("/suppliers").with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].name", hasItem(supplier.getName())));
        mockMvc.perform(get("/purchase-orders/branch/" + branchA.getId()).with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(1)));
        mockMvc.perform(post("/purchase-orders/direct-receive").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"supplierId\":" + supplier.getId()
                    + ",\"items\":[{\"ingredientId\":" + beef.getId() + ",\"quantity\":1,\"unitPrice\":100000}]}"))
            .andExpect(status().isForbidden());

        // BRANCH_MANAGER of branchA calling chain-wide endpoints gets ONLY branchA
        mockMvc.perform(get("/inventory").with(as(managerA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].branchId").value(branchA.getId()));
        mockMvc.perform(get("/inventory/low-stock").with(as(managerA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(0)));
        mockMvc.perform(get("/purchase-orders").with(as(managerA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].branchId").value(branchA.getId()));
        mockMvc.perform(get("/inventory/movements").with(as(managerA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].branchId").value(branchA.getId()));

        // BRANCH_MANAGER asking for another branch via ?branchId is strictly forbidden (403)
        mockMvc.perform(get("/inventory").with(as(managerA)).param("branchId", String.valueOf(branchB.getId())))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/inventory/low-stock").with(as(managerA)).param("branchId", String.valueOf(branchB.getId())))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/purchase-orders").with(as(managerA)).param("branchId", String.valueOf(branchB.getId())))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/inventory/movements").with(as(managerA)).param("branchId", String.valueOf(branchB.getId())))
            .andExpect(status().isForbidden());

        // CASHIER cannot access chain-wide stock or purchase orders
        mockMvc.perform(get("/inventory").with(as(cashierA))).andExpect(status().isForbidden());
        mockMvc.perform(get("/purchase-orders").with(as(cashierA))).andExpect(status().isForbidden());
    }
}
