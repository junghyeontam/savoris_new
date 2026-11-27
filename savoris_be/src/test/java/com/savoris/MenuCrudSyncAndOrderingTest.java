package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.StaffEntity;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Verifies Menu CRUD (categories, dishes, category reassignment, takeaway flag, soft-delete,
 * branch availability & exclusions) stays strictly synchronized across public menus, ordering, and payment snapshots.
 */
class MenuCrudSyncAndOrderingTest extends IntegrationTestSupport {

    private BranchEntity branch;
    private StaffEntity owner;
    private StaffEntity manager;
    private StaffEntity waiter;
    private StaffEntity cashier;
    private int tableId;

    @BeforeEach
    void setUp() {
        branch = createBranch(null);
        owner = createStaff(StaffRole.OWNER, null);
        manager = createStaff(StaffRole.BRANCH_MANAGER, branch);
        waiter = createStaff(StaffRole.WAITER, branch);
        cashier = createStaff(StaffRole.CASHIER, branch);
        tableId = table(branch, 1);
    }

    @Test
    void menuCrudChangesReflectOnPublicMenu_enforceTakeawayAndSoftDeleteWithoutBreakingOrders() throws Exception {
        // 1. Owner creates 2 categories and 1 dish
        String cat1Json = mockMvc.perform(post("/menu-categories").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Khai vị Test " + unique() + "\",\"sortOrder\":1,\"isActive\":true}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int cat1Id = JsonPath.read(cat1Json, "$.id");

        String cat2Json = mockMvc.perform(post("/menu-categories").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Món chính Test " + unique() + "\",\"sortOrder\":2,\"isActive\":true}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int cat2Id = JsonPath.read(cat2Json, "$.id");

        String code = "SYNC" + unique();
        String itemJson = mockMvc.perform(post("/menu-items").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"" + code + "\",\"name\":\"Bún thang đặc biệt\",\"categoryId\":" + cat1Id
                    + ",\"basePrice\":85000,\"unit\":\"tô\",\"isActive\":true,\"needsKitchen\":true,\"takeawayAvailable\":true}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.takeawayAvailable").value(true))
            .andReturn().getResponse().getContentAsString();
        int itemId = JsonPath.read(itemJson, "$.id");

        // Visible immediately on /public/menu and /public/branches/{id}/menu
        mockMvc.perform(get("/public/menu"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.dishes[?(@.id == " + itemId + ")].categoryId", hasItem(cat1Id)))
            .andExpect(jsonPath("$.dishes[?(@.id == " + itemId + ")].price", hasItem(85000)));

        // 2. Owner edits dish: moves category cat1 -> cat2, raises price 85k -> 95k, sets takeawayAvailable=false
        mockMvc.perform(put("/menu-items/" + itemId).with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Bún thang Hà Nội\",\"categoryId\":" + cat2Id
                    + ",\"basePrice\":95000,\"takeawayAvailable\":false}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.categoryId").value(cat2Id))
            .andExpect(jsonPath("$.basePrice").value(95000))
            .andExpect(jsonPath("$.takeawayAvailable").value(false));

        // Public chain menu & branch menu reflect updated category, name, price, and takeawayAvailable=false
        mockMvc.perform(get("/public/menu"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.dishes[?(@.id == " + itemId + ")].categoryId", hasItem(cat2Id)))
            .andExpect(jsonPath("$.dishes[?(@.id == " + itemId + ")].price", hasItem(95000)));
        mockMvc.perform(get("/public/branches/" + branch.getId() + "/menu"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.menu[?(@.menuItemId == " + itemId + ")].takeawayAvailable", hasItem(false)));

        // Web takeaway rejects dine-in-only dish
        mockMvc.perform(post("/public/takeaway-orders")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Khách\",\"guestPhone\":\"0911223344\""
                    + ",\"payMethod\":\"CASH\",\"items\":[{\"menuItemId\":" + itemId + ",\"quantity\":1}]}"))
            .andExpect(status().isConflict());

        // Dine-in order succeeds at the NEW price (95,000) and keeps snapshot after further edits/deletion
        StaffEntity host = createStaff(StaffRole.HOST, branch);
        mockMvc.perform(put("/tables/" + tableId + "/assignee").with(as(host))
                .contentType(MediaType.APPLICATION_JSON).content("{\"staffId\":" + waiter.getId() + "}"))
            .andExpect(status().isOk());

        String orderJson = mockMvc.perform(post("/orders").with(as(waiter))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"orderType\":\"DINE_IN\",\"tableId\":" + tableId
                    + ",\"items\":[{\"menuItemId\":" + itemId + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.subtotal").value(95000))
            .andReturn().getResponse().getContentAsString();
        int orderId = JsonPath.read(orderJson, "$.id");

        // 3. Soft-delete dish that is already referenced by an order -> 204 (NOT 500 FK error!)
        mockMvc.perform(delete("/menu-items/" + itemId).with(as(owner)))
            .andExpect(status().isNoContent());

        // Disappears from public menu & cannot be ordered again, while existing order snapshot stays intact
        mockMvc.perform(get("/public/menu"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.dishes[*].id", not(hasItem(itemId))));
        mockMvc.perform(get("/orders/" + orderId).with(as(cashier)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[0].itemName").value("Bún thang Hà Nội"))
            .andExpect(jsonPath("$.items[0].unitPrice").value(95000));
        mockMvc.perform(post("/orders").with(as(waiter))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"orderType\":\"DINE_IN\",\"tableId\":" + tableId
                    + ",\"items\":[{\"menuItemId\":" + itemId + ",\"quantity\":1}]}"))
            .andExpect(status().isConflict());

        // 4. Soft-hide category containing dishes -> 204, hides its dishes from public menu & blocks ordering them
        String item2Json = mockMvc.perform(post("/menu-items").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"CAT" + unique() + "\",\"name\":\"Chả cá\",\"categoryId\":" + cat2Id
                    + ",\"basePrice\":120000,\"unit\":\"phần\",\"isActive\":true,\"needsKitchen\":true}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int item2Id = JsonPath.read(item2Json, "$.id");

        mockMvc.perform(delete("/menu-categories/" + cat2Id).with(as(owner)))
            .andExpect(status().isNoContent());
        mockMvc.perform(get("/public/menu"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.categories[*].id", not(hasItem(cat2Id))))
            .andExpect(jsonPath("$.dishes[*].id", not(hasItem(item2Id))));
        mockMvc.perform(post("/orders").with(as(waiter))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"orderType\":\"DINE_IN\",\"tableId\":" + tableId
                    + ",\"items\":[{\"menuItemId\":" + item2Id + ",\"quantity\":1}]}"))
            .andExpect(status().isConflict());
    }

    @Test
    void branchManagerCannotEditChainMenu_butTogglesAvailabilityImmediatelyForCustomers() throws Exception {
        var dish = createMenuItem("Phở chi nhánh " + unique(), 70000);

        // Manager cannot create/update/delete chain menu items
        mockMvc.perform(delete("/menu-items/" + dish.getId()).with(as(manager)))
            .andExpect(status().isForbidden());

        // Manager toggles sold out -> reflected on branch public menu and blocks takeaway ordering
        mockMvc.perform(put("/branches/" + branch.getId() + "/menu/" + dish.getId() + "/availability").with(as(manager))
                .contentType(MediaType.APPLICATION_JSON).content("{\"available\":false}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.available").value(false));

        mockMvc.perform(get("/public/branches/" + branch.getId() + "/menu"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.menu[?(@.menuItemId == " + dish.getId() + ")].available", hasItem(false)));

        mockMvc.perform(post("/public/takeaway-orders")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Khách\",\"guestPhone\":\"0911223355\""
                    + ",\"payMethod\":\"CASH\",\"items\":[{\"menuItemId\":" + dish.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isConflict());
    }
}
