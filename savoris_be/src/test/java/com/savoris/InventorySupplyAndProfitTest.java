package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.LoyaltyTier;
import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.CustomerEntity;
import com.savoris.entity.IngredientEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.entity.SupplierEntity;
import com.savoris.repository.BranchInventoryRepository;
import com.savoris.repository.CustomerRepository;
import com.savoris.repository.IngredientRepository;
import com.savoris.repository.InventoryBatchRepository;
import com.savoris.repository.SupplierRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Phase 4 (partial PO receive, FEFO batches/expiry, supplier AP, stock transfers, waste & dish COGS),
 * Phase 5 (loyalty tiers & earn multiplier), and Phase 6 (cost & gross profit report).
 */
class InventorySupplyAndProfitTest extends IntegrationTestSupport {

    @Autowired private SupplierRepository supplierRepository;
    @Autowired private IngredientRepository ingredientRepository;
    @Autowired private BranchInventoryRepository inventoryRepository;
    @Autowired private InventoryBatchRepository batchRepository;
    @Autowired private CustomerRepository customerRepository;

    private BranchEntity branchA;
    private BranchEntity branchB;
    private StaffEntity owner;
    private StaffEntity managerA;
    private StaffEntity managerB;
    private StaffEntity chefB;
    private StaffEntity cashierB;
    private SupplierEntity supplier;
    private IngredientEntity beef;

    @BeforeEach
    void setUp() {
        branchA = createBranch(null);
        branchB = createBranch(null);
        owner = createStaff(StaffRole.OWNER, null);
        managerA = createStaff(StaffRole.BRANCH_MANAGER, branchA);
        managerB = createStaff(StaffRole.BRANCH_MANAGER, branchB);
        chefB = createStaff(StaffRole.KITCHEN, branchB);
        cashierB = createStaff(StaffRole.CASHIER, branchB);
        ensureCashSessionOpen(cashierB);

        SupplierEntity s = new SupplierEntity();
        s.setName("NCC " + unique());
        s.setIsActive(true);
        supplier = supplierRepository.save(s);

        IngredientEntity ing = new IngredientEntity();
        ing.setCode("NL" + unique());
        ing.setName("Thịt bò " + unique());
        ing.setUnit("kg");
        ing.setMinStock(BigDecimal.ONE);
        beef = ingredientRepository.save(ing);
    }

    @Test
    void partialPurchaseReceive_createsFefoBatches_tracksPayable_andStockTransferMovesCostAcrossBranches() throws Exception {
        // 1. Draft & order PO for 10 kg beef @ 200,000 VND at branchA
        String draft = mockMvc.perform(post("/purchase-orders").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"supplierId\":" + supplier.getId()
                    + ",\"items\":[{\"ingredientId\":" + beef.getId() + ",\"quantity\":10,\"unitPrice\":200000}]}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.paymentStatus").value("UNPAID"))
            .andReturn().getResponse().getContentAsString();
        int poId = JsonPath.read(draft, "$.id");
        int lineId = JsonPath.read(draft, "$.items[0].id");

        mockMvc.perform(put("/purchase-orders/" + poId + "/order").with(as(managerA)))
            .andExpect(status().isOk());

        // 2. Partial delivery #1: 4 kg expiring in 2 days
        LocalDate expSoon = LocalDate.now().plusDays(2);
        LocalDate expLater = LocalDate.now().plusDays(15);
        mockMvc.perform(put("/purchase-orders/" + poId + "/receive").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"partial\":true,\"note\":\"Đợt 1\",\"items\":[{\"itemId\":" + lineId
                    + ",\"receivedQuantity\":4,\"batchCode\":\"LOT-A\",\"expiryDate\":\"" + expSoon + "\"}]}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("PARTIALLY_RECEIVED"))
            .andExpect(jsonPath("$.receivedAmount").value(800000))
            .andExpect(jsonPath("$.payableAmount").value(800000));

        // Over-receive (> 6 kg remaining) is rejected
        mockMvc.perform(put("/purchase-orders/" + poId + "/receive").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"partial\":true,\"items\":[{\"itemId\":" + lineId + ",\"receivedQuantity\":7}]}"))
            .andExpect(status().isBadRequest());

        // Partial AP payment: 500,000 ok, another 400,000 exceeds payable (300,000 left)
        mockMvc.perform(post("/purchase-orders/" + poId + "/payments").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"amount\":500000,\"method\":\"BANK_TRANSFER\",\"reference\":\"FT001\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.amount").value(500000));
        mockMvc.perform(post("/purchase-orders/" + poId + "/payments").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"amount\":400000,\"method\":\"CASH\"}"))
            .andExpect(status().isBadRequest());
        mockMvc.perform(get("/purchase-orders/" + poId).with(as(managerA)))
            .andExpect(jsonPath("$.paymentStatus").value("PARTIAL"))
            .andExpect(jsonPath("$.paidAmount").value(500000))
            .andExpect(jsonPath("$.payableAmount").value(300000));

        // 3. Partial delivery #2: remaining 6 kg expiring in 15 days -> closes PO to RECEIVED
        mockMvc.perform(put("/purchase-orders/" + poId + "/receive").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"partial\":true,\"items\":[{\"itemId\":" + lineId
                    + ",\"receivedQuantity\":6,\"batchCode\":\"LOT-B\",\"expiryDate\":\"" + expLater + "\"}]}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("RECEIVED"))
            .andExpect(jsonPath("$.receivedAmount").value(2000000))
            .andExpect(jsonPath("$.payableAmount").value(1500000));

        // Expiring batches query (within 5 days) surfaces only LOT-A
        mockMvc.perform(get("/inventory/branch/" + branchA.getId() + "/batches").with(as(managerA))
                .param("expiringDays", "5"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].batchCode").value("LOT-A"));

        // 4. Stock transfer: Branch B requests 5 kg from Branch A
        String tr = mockMvc.perform(post("/stock-transfers").with(as(managerB))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"fromBranchId\":" + branchA.getId() + ",\"toBranchId\":" + branchB.getId()
                    + ",\"note\":\"Cần gấp\",\"items\":[{\"ingredientId\":" + beef.getId() + ",\"quantity\":5}]}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.status").value("REQUESTED"))
            .andReturn().getResponse().getContentAsString();
        int trId = JsonPath.read(tr, "$.id");

        // Destination branch cannot approve or dispatch source branch stock
        mockMvc.perform(put("/stock-transfers/" + trId + "/approve").with(as(managerB))).andExpect(status().isForbidden());
        mockMvc.perform(put("/stock-transfers/" + trId + "/approve").with(as(managerA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("APPROVED"));
        mockMvc.perform(put("/stock-transfers/" + trId + "/dispatch").with(as(managerA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("IN_TRANSIT"))
            .andExpect(jsonPath("$.items[0].unitCostSnapshot").value(200000.0));

        // Cannot cancel once IN_TRANSIT; source branch cannot receive for destination
        mockMvc.perform(put("/stock-transfers/" + trId + "/cancel").with(as(managerA))).andExpect(status().isConflict());
        mockMvc.perform(put("/stock-transfers/" + trId + "/receive").with(as(managerA))).andExpect(status().isForbidden());

        // FEFO verified: LOT-A (4 kg) is depleted, LOT-B has 5 kg left at Branch A
        assertThat(batchRepository.findActiveByBranch(branchA.getId()))
            .singleElement()
            .satisfies(b -> {
                assertThat(b.getBatchCode()).isEqualTo("LOT-B");
                assertThat(b.getRemainingQuantity()).isEqualByComparingTo("5");
            });

        // Destination branch confirms receipt
        mockMvc.perform(put("/stock-transfers/" + trId + "/receive").with(as(managerB)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("RECEIVED"));

        assertThat(inventoryRepository.findByBranchIdAndIngredientId(branchA.getId(), beef.getId()).orElseThrow().getQuantity())
            .isEqualByComparingTo("5");
        var invB = inventoryRepository.findByBranchIdAndIngredientId(branchB.getId(), beef.getId()).orElseThrow();
        assertThat(invB.getQuantity()).isEqualByComparingTo("5");
        assertThat(invB.getAvgUnitCost()).isEqualByComparingTo("200000");

        // 5. Recipe COGS + Waste + Profit Report at Branch B
        MenuItemEntity pho = createMenuItem("Phở bò " + unique(), 160000);
        mockMvc.perform(put("/menu-items/" + pho.getId() + "/recipe").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"lines\":[{\"ingredientId\":" + beef.getId() + ",\"quantity\":0.5}]}"))
            .andExpect(status().isOk());

        // Order 2 bowls (revenue 320,000; COGS 2 * 0.5 * 200,000 = 200,000)
        String ord = mockMvc.perform(post("/orders").with(as(cashierB))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchB.getId() + ",\"orderType\":\"TAKEAWAY\",\"items\":["
                    + "{\"menuItemId\":" + pho.getId() + ",\"quantity\":2}]}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int orderId = JsonPath.read(ord, "$.id");
        int itemId = JsonPath.read(ord, "$.items[0].id");

        // Kitchen cooks dish -> deducts 1 kg beef and snapshots unit cost 100,000/bowl
        mockMvc.perform(put("/kitchen/items/" + itemId + "/start").with(as(chefB))).andExpect(status().isOk());
        mockMvc.perform(put("/kitchen/items/" + itemId + "/ready").with(as(chefB))).andExpect(status().isOk());
        ensureCashSessionOpen(cashierB);
        mockMvc.perform(post("/payments").with(as(cashierB))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + orderId + ",\"paymentMethod\":\"CARD\"}"))
            .andExpect(status().isCreated());

        // Record 0.5 kg waste (100,000 VND)
        mockMvc.perform(post("/inventory/branch/" + branchB.getId() + "/waste").with(as(managerB))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"ingredientId\":" + beef.getId() + ",\"quantity\":0.5,\"reason\":\"Hư hỏng bảo quản\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.quantity").value(3.5));

        // Profit report for branchB: netRevenue 320k, dishCogs 200k, wasteCost 100k, grossProfit 20k
        LocalDate today = LocalDate.now();
        mockMvc.perform(get("/reports/profit").with(as(managerB))
                .param("branchId", String.valueOf(branchB.getId()))
                .param("from", today.toString())
                .param("to", today.toString()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.summary.netRevenue").value(320000))
            .andExpect(jsonPath("$.summary.dishCogs").value(200000))
            .andExpect(jsonPath("$.summary.wasteCost").value(100000))
            .andExpect(jsonPath("$.summary.totalCost").value(300000))
            .andExpect(jsonPath("$.summary.grossProfit").value(20000))
            .andExpect(jsonPath("$.summary.costCoveragePercent").value(100.0));

        // Cross-branch isolation: managerA asking for branchB is scoped strictly to branchA
        mockMvc.perform(get("/reports/profit").with(as(managerA))
                .param("branchId", String.valueOf(branchB.getId()))
                .param("from", today.toString())
                .param("to", today.toString()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.branchId").value(branchA.getId()))
            .andExpect(jsonPath("$.summary.netRevenue").value(0));
    }

    @Test
    void loyaltyTierUpgradesAutomatically_andAppliesEarnMultiplier() throws Exception {
        CustomerEntity customer = new CustomerEntity();
        customer.setPhone("090" + String.format("%07d", unique()));
        customer.setFullName("Khách VIP");
        customer.setPoints(0);
        customer.setTotalSpent(BigDecimal.ZERO);
        customer.setTier(LoyaltyTier.BRONZE);
        customer = customerRepository.save(customer);

        MenuItemEntity steak = createMenuItem("Bò Wagyu " + unique(), 600000);
        MenuItemEntity soup = createMenuItem("Súp " + unique(), 100000);

        // Order 1: 2 x 600,000 = 1,200,000 as BRONZE (1.0x) -> 120 points, upgrades to SILVER (>= 1,000,000)
        String o1 = mockMvc.perform(post("/orders").with(as(cashierB))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchB.getId() + ",\"orderType\":\"TAKEAWAY\",\"customerId\":"
                    + customer.getId() + ",\"items\":[{\"menuItemId\":" + steak.getId() + ",\"quantity\":2}]}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int o1Id = JsonPath.read(o1, "$.id");
        int o1Item = JsonPath.read(o1, "$.items[0].id");
        mockMvc.perform(put("/kitchen/items/" + o1Item + "/start").with(as(chefB))).andExpect(status().isOk());
        mockMvc.perform(put("/kitchen/items/" + o1Item + "/ready").with(as(chefB))).andExpect(status().isOk());
        mockMvc.perform(put("/kitchen/items/" + o1Item + "/served").with(as(cashierB))).andExpect(status().isOk());
        ensureCashSessionOpen(cashierB);
        mockMvc.perform(post("/payments").with(as(cashierB)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + o1Id + ",\"paymentMethod\":\"CARD\"}"))
            .andExpect(status().isCreated());
        mockMvc.perform(put("/orders/" + o1Id + "/complete").with(as(cashierB))).andExpect(status().isOk());

        mockMvc.perform(get("/customers/" + customer.getId()).with(as(managerB)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.tier").value("SILVER"))
            .andExpect(jsonPath("$.points").value(120))
            .andExpect(jsonPath("$.nextTier").value("GOLD"))
            .andExpect(jsonPath("$.spendToNextTier").value(3800000));

        // Order 2: 100,000 as SILVER (1.1x) -> floor(10 * 1.1) = 11 points (total 131)
        String o2 = mockMvc.perform(post("/orders").with(as(cashierB))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchB.getId() + ",\"orderType\":\"TAKEAWAY\",\"customerId\":"
                    + customer.getId() + ",\"items\":[{\"menuItemId\":" + soup.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int o2Id = JsonPath.read(o2, "$.id");
        int o2Item = JsonPath.read(o2, "$.items[0].id");
        mockMvc.perform(put("/kitchen/items/" + o2Item + "/start").with(as(chefB))).andExpect(status().isOk());
        mockMvc.perform(put("/kitchen/items/" + o2Item + "/ready").with(as(chefB))).andExpect(status().isOk());
        mockMvc.perform(put("/kitchen/items/" + o2Item + "/served").with(as(cashierB))).andExpect(status().isOk());
        mockMvc.perform(post("/payments").with(as(cashierB)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + o2Id + ",\"paymentMethod\":\"CARD\"}"))
            .andExpect(status().isCreated());
        mockMvc.perform(put("/orders/" + o2Id + "/complete").with(as(cashierB))).andExpect(status().isOk());

        mockMvc.perform(get("/customers/" + customer.getId()).with(as(managerB)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.points").value(131))
            .andExpect(jsonPath("$.tier").value("SILVER"));
    }
}
