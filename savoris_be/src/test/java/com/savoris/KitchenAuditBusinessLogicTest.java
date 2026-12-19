package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.BranchStatus;
import com.savoris.constant.KitchenStation;
import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.BranchMenuItemEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.OrderEntity;
import com.savoris.entity.OrderItemEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.AuditLogRepository;
import com.savoris.repository.OrderItemRepository;
import com.savoris.repository.OrderRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.MediaType;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class KitchenAuditBusinessLogicTest extends IntegrationTestSupport {

    @Autowired private OrderRepository orderRepository;
    @Autowired private OrderItemRepository orderItemRepository;
    @Autowired private AuditLogRepository auditLogRepository;

    private BranchEntity branch;
    private BranchEntity otherBranch;
    private StaffEntity owner;
    private StaffEntity manager;
    private StaffEntity cashier;
    private StaffEntity chef;
    private StaffEntity otherChef;
    private MenuItemEntity pho;
    private MenuItemEntity mojito;
    private MenuItemEntity coke;

    @BeforeEach
    void setUp() throws Exception {
        branch = createBranch(20);
        enableBranchTransfer(branch);
        otherBranch = createBranch(20);
        owner = createStaff(StaffRole.OWNER, null);
        manager = createStaff(StaffRole.BRANCH_MANAGER, branch);
        cashier = createStaff(StaffRole.CASHIER, branch);
        ensureCashSessionOpen(cashier);
        chef = createStaff(StaffRole.KITCHEN, branch);
        otherChef = createStaff(StaffRole.KITCHEN, otherBranch);

        pho = createMenuItem("Pho KDS " + unique(), 75000);
        mojito = createMenuItem("Mojito Bar " + unique(), 45000);
        mojito.setStation(KitchenStation.BAR);
        mojito = menuItemRepository.save(mojito);

        coke = createMenuItem("Coca Lon " + unique(), 20000);
        mockMvc.perform(put("/menu-items/" + coke.getId()).with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"" + coke.getName() + "\",\"needsKitchen\":false,\"station\":\"BAR\"}"))
            .andExpect(status().isOk());
    }

    @Test
    void kitchenLifecycle_populatesTableName_tracksTakeawayPreparing_andExcludesCancelledOrdersFromQueueAndLoad() throws Exception {
        int t1 = table(branch, 1);
        String dineJson = mockMvc.perform(post("/orders").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "DINE_IN", t1, dish(pho, 2))))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int dineItemId = JsonPath.read(dineJson, "$.items[0].id");

        mockMvc.perform(put("/kitchen/items/" + dineItemId + "/start").with(as(chef)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("COOKING"))
            .andExpect(jsonPath("$.tableName").value("T1"));
        mockMvc.perform(put("/kitchen/items/" + dineItemId + "/ready").with(as(chef)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("READY"))
            .andExpect(jsonPath("$.tableName").value("T1"));

        // Cancelled takeaway order must leave /queue and never inflate /load
        String cancelledJson = mockMvc.perform(post("/orders").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "TAKEAWAY", null, dish(mojito, 4))))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int cancelledId = JsonPath.read(cancelledJson, "$.id");
        mockMvc.perform(put("/orders/" + cancelledId + "/cancel").with(as(cashier)))
            .andExpect(status().isOk());

        // Active takeaway moves stage -> PREPARING on /start
        String tkJson = mockMvc.perform(post("/orders").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "TAKEAWAY", null, dish(mojito, 1))))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int tkId = JsonPath.read(tkJson, "$.id");
        int tkItemId = JsonPath.read(tkJson, "$.items[0].id");

        mockMvc.perform(put("/kitchen/items/" + tkItemId + "/start").with(as(chef)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.takeawayStage").value("PREPARING"));
        assertThat(orderRepository.findById(tkId).orElseThrow().getTakeawayStage().name()).isEqualTo("PREPARING");

        mockMvc.perform(get("/kitchen/branches/" + branch.getId() + "/load").with(as(chef)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.cookingPortions").value(1))
            .andExpect(jsonPath("$.pendingPortions").value(0));

        // Filter BAR station
        mockMvc.perform(get("/kitchen/branches/" + branch.getId() + "/queue").param("station", "BAR").with(as(chef)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].itemId").value(tkItemId));
    }

    @Test
    void kitchenIssues_rejectUnpaidAndReadyMade_auditSoldOut_andAutoResolveOnReady() throws Exception {
        // Web takeaway still AWAITING_PAYMENT cannot be started or issued by kitchen
        String webJson = mockMvc.perform(post("/public/takeaway-orders").contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Web\",\"guestPhone\":\"0911222333\","
                    + "\"payMethod\":\"BANK_TRANSFER\",\"items\":[{\"menuItemId\":" + pho.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        OrderEntity webOrder = orderRepository.findByCode(JsonPath.read(webJson, "$.code")).orElseThrow();
        int webItemId = orderItemRepository.findByOrderId(webOrder.getId()).get(0).getId();

        mockMvc.perform(put("/kitchen/items/" + webItemId + "/start").with(as(chef)))
            .andExpect(status().isConflict());
        mockMvc.perform(put("/kitchen/items/" + webItemId + "/issue").with(as(chef)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"type\":\"DELAYED\",\"note\":\"Wait\"}"))
            .andExpect(status().isConflict());

        // Ready-made item (needsKitchen=false) cannot be started or reported as kitchen issue
        String dineJson = mockMvc.perform(post("/orders").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "DINE_IN", table(branch, 2), dish(coke, 1), dish(pho, 2))))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int cokeItemId = JsonPath.read(dineJson, "$.items[0].id");
        int phoItemId = JsonPath.read(dineJson, "$.items[1].id");

        mockMvc.perform(put("/kitchen/items/" + cokeItemId + "/start").with(as(chef)))
            .andExpect(status().isConflict());
        mockMvc.perform(put("/kitchen/items/" + cokeItemId + "/issue").with(as(chef)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"type\":\"DELAYED\"}"))
            .andExpect(status().isConflict());

        // Reporting DELAYED issue, then marking READY auto-resolves the issue cleanly
        mockMvc.perform(put("/kitchen/items/" + phoItemId + "/start").with(as(chef))).andExpect(status().isOk());
        mockMvc.perform(put("/kitchen/items/" + phoItemId + "/issue").with(as(chef)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"type\":\"DELAYED\",\"note\":\"Cho ham xuong\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.priority").value("ISSUE"));
        mockMvc.perform(put("/kitchen/items/" + phoItemId + "/ready").with(as(chef)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("READY"))
            .andExpect(jsonPath("$.issueType").doesNotExist())
            .andExpect(jsonPath("$.priority").value("NORMAL"));
        assertThat(orderItemRepository.findById(phoItemId).orElseThrow().getIssueResolvedAt()).isNotNull();

        // OUT_OF_STOCK issue marks dish sold out on branch menu & writes MENU_ITEM_SOLD_OUT audit
        String tk2 = mockMvc.perform(post("/orders").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "TAKEAWAY", null, dish(mojito, 1))))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int tk2ItemId = JsonPath.read(tk2, "$.items[0].id");
        mockMvc.perform(put("/kitchen/items/" + tk2ItemId + "/issue").with(as(chef)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"type\":\"OUT_OF_STOCK\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.priority").value("ISSUE"));
        mockMvc.perform(get("/branches/" + branch.getId() + "/menu").with(as(chef)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[?(@.menuItemId == " + mojito.getId() + ")].available").value(false));
        assertThat(auditLogRepository.search(branch.getId(), "MENU_ITEM_SOLD_OUT", "MENU_ITEM", null, null, PageRequest.of(0, 20)).getContent())
            .anyMatch(a -> mojito.getId().equals(a.getEntityId()));
    }

    @Test
    void branchMenuAndKitchenRbac_hidePrices_guardExcludedAndOutOfStock_andBlockUnauthorizedRoutes() throws Exception {
        // KITCHEN sees station & availability on menu and availability toggle, NEVER prices
        mockMvc.perform(get("/branches/" + branch.getId() + "/menu").with(as(chef)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[?(@.menuItemId == " + mojito.getId() + ")].station").value("BAR"))
            .andExpect(jsonPath("$[?(@.menuItemId == " + pho.getId() + ")].price").isEmpty())
            .andExpect(jsonPath("$[?(@.menuItemId == " + pho.getId() + ")].basePrice").isEmpty());

        mockMvc.perform(put("/branches/" + branch.getId() + "/menu/" + pho.getId() + "/availability").with(as(chef))
                .contentType(MediaType.APPLICATION_JSON).content("{\"available\":false}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.available").value(false))
            .andExpect(jsonPath("$.price").doesNotExist())
            .andExpect(jsonPath("$.basePrice").doesNotExist());

        // Toggling dish excluded from this branch (offered=false) -> 404
        BranchMenuItemEntity excludedOverride = new BranchMenuItemEntity();
        excludedOverride.setBranchId(branch.getId());
        excludedOverride.setMenuItemId(mojito.getId());
        excludedOverride.setOffered(false);
        branchMenuItemRepository.save(excludedOverride);

        mockMvc.perform(put("/branches/" + branch.getId() + "/menu/" + mojito.getId() + "/availability").with(as(chef))
                .contentType(MediaType.APPLICATION_JSON).content("{\"available\":false}"))
            .andExpect(status().isNotFound());

        // Ready-made item with empty stock (outOfStock=true) cannot be toggled back to available by kitchen -> 409
        mockMvc.perform(post("/inventory/branch/" + branch.getId() + "/import").with(as(manager))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"rows\":[{\"name\":\"Coke Ingr " + unique() + "\",\"unit\":\"lon\",\"quantity\":0,\"minStock\":5}]}"))
            .andExpect(status().isOk());
        int ingrId = JsonPath.read(mockMvc.perform(get("/inventory/branch/" + branch.getId()).with(as(manager)))
            .andReturn().getResponse().getContentAsString(), "$[0].ingredientId");
        mockMvc.perform(put("/menu-items/" + coke.getId() + "/recipe").with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"lines\":[{\"ingredientId\":" + ingrId + ",\"quantity\":1}]}"))
            .andExpect(status().isOk());

        mockMvc.perform(put("/branches/" + branch.getId() + "/menu/" + coke.getId() + "/availability").with(as(chef))
                .contentType(MediaType.APPLICATION_JSON).content("{\"available\":true}"))
            .andExpect(status().isConflict());

        // Strict RBAC isolation for KITCHEN
        mockMvc.perform(get("/orders/branch/" + branch.getId()).with(as(chef))).andExpect(status().isForbidden());
        mockMvc.perform(get("/payments").with(as(chef))).andExpect(status().isForbidden());
        mockMvc.perform(get("/reports/revenue").with(as(chef))).andExpect(status().isForbidden());
        mockMvc.perform(get("/inventory/branch/" + branch.getId()).with(as(chef))).andExpect(status().isForbidden());
        mockMvc.perform(put("/branches/" + branch.getId() + "/menu/" + pho.getId() + "/price").with(as(chef))
                .contentType(MediaType.APPLICATION_JSON).content("{\"price\":99000}"))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/kitchen/branches/" + otherBranch.getId() + "/queue").with(as(chef))).andExpect(status().isForbidden());
        mockMvc.perform(put("/branches/" + otherBranch.getId() + "/menu/" + pho.getId() + "/availability").with(as(otherChef))
                .contentType(MediaType.APPLICATION_JSON).content("{\"available\":false}"))
            .andExpect(status().isOk());
        mockMvc.perform(put("/branches/" + otherBranch.getId() + "/menu/" + pho.getId() + "/availability").with(as(chef))
                .contentType(MediaType.APPLICATION_JSON).content("{\"available\":true}"))
            .andExpect(status().isForbidden());
    }

    @Test
    void soldOutLifecycle_blocksDineInAddItemsAndWebTakeaway_isolatesBranches_andGuardsClosedBranch() throws Exception {
        // Pre-existing open dine-in order on table(branch, 1) created BEFORE dish sells out
        String openDineIn = mockMvc.perform(post("/orders").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "DINE_IN", table(branch, 1), dish(pho, 1))))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int openOrderId = JsonPath.read(openDineIn, "$.id");
        int openItemId = JsonPath.read(openDineIn, "$.items[0].id");

        // 1. KITCHEN marks pho sold out -> branch menus show available=false, otherBranch remains available=true
        mockMvc.perform(put("/branches/" + branch.getId() + "/menu/" + pho.getId() + "/availability").with(as(chef))
                .contentType(MediaType.APPLICATION_JSON).content("{\"available\":false}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.available").value(false));

        mockMvc.perform(get("/branches/" + branch.getId() + "/menu").with(as(cashier)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[?(@.menuItemId == " + pho.getId() + ")].available").value(false));
        mockMvc.perform(get("/public/branches/" + branch.getId() + "/menu"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.menu[?(@.menuItemId == " + pho.getId() + ")].available").value(false));
        mockMvc.perform(get("/public/branches/" + otherBranch.getId() + "/menu"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.menu[?(@.menuItemId == " + pho.getId() + ")].available").value(true));

        // 2. Existing open item still completes normally through kitchen and serving
        mockMvc.perform(put("/kitchen/items/" + openItemId + "/start").with(as(chef))).andExpect(status().isOk());
        mockMvc.perform(put("/kitchen/items/" + openItemId + "/ready").with(as(chef))).andExpect(status().isOk());
        mockMvc.perform(put("/kitchen/items/" + openItemId + "/served").with(as(cashier))).andExpect(status().isOk());

        // 3. New dine-in, add-items to open order, and web takeaway at branch ALL fail (409 MENU_ITEM_UNAVAILABLE)
        mockMvc.perform(post("/orders").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "DINE_IN", table(branch, 2), dish(pho, 1))))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("MENU_ITEM_UNAVAILABLE"));

        mockMvc.perform(post("/orders/" + openOrderId + "/items").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"items\":[{\"menuItemId\":" + pho.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("MENU_ITEM_UNAVAILABLE"));

        mockMvc.perform(post("/public/takeaway-orders").contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Khách A\",\"guestPhone\":\"0911223344\","
                    + "\"payMethod\":\"BANK_TRANSFER\",\"items\":[{\"menuItemId\":" + pho.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("MENU_ITEM_UNAVAILABLE"));

        // Ordering same dish at otherBranch still succeeds
        StaffEntity otherCashier = createStaff(StaffRole.CASHIER, otherBranch);
        ensureCashSessionOpen(otherCashier);
        mockMvc.perform(post("/orders").with(as(otherCashier)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(otherBranch, "DINE_IN", table(otherBranch, 1), dish(pho, 1))))
            .andExpect(status().isCreated());

        // 4. OWNER and CASHIER cannot toggle dish availability directly (403)
        for (StaffEntity denied : java.util.List.of(owner, cashier)) {
            mockMvc.perform(put("/branches/" + branch.getId() + "/menu/" + pho.getId() + "/availability").with(as(denied))
                    .contentType(MediaType.APPLICATION_JSON).content("{\"available\":true}"))
                .andExpect(status().isForbidden());
        }

        // 5. BRANCH_MANAGER restores dish -> audit MENU_ITEM_BACK -> ordering works again (201)
        mockMvc.perform(put("/branches/" + branch.getId() + "/menu/" + pho.getId() + "/availability").with(as(manager))
                .contentType(MediaType.APPLICATION_JSON).content("{\"available\":true}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.available").value(true));

        assertThat(auditLogRepository.search(branch.getId(), "MENU_ITEM_BACK", "MENU_ITEM", null, null, PageRequest.of(0, 20)).getContent())
            .anyMatch(a -> pho.getId().equals(a.getEntityId()));

        mockMvc.perform(get("/public/branches/" + branch.getId() + "/menu"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.menu[?(@.menuItemId == " + pho.getId() + ")].available").value(true));

        mockMvc.perform(post("/orders").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "DINE_IN", table(branch, 2), dish(pho, 1))))
            .andExpect(status().isCreated());

        // 6. CLOSED branch rejects availability changes (409 INVALID_STATE)
        BranchEntity closedBranch = createBranch(null);
        StaffEntity closedMgr = createStaff(StaffRole.BRANCH_MANAGER, closedBranch);
        closedBranch.setStatus(BranchStatus.CLOSED);
        branchRepository.save(closedBranch);

        mockMvc.perform(put("/branches/" + closedBranch.getId() + "/menu/" + pho.getId() + "/availability").with(as(closedMgr))
                .contentType(MediaType.APPLICATION_JSON).content("{\"available\":false}"))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("INVALID_STATE"));
    }
}
