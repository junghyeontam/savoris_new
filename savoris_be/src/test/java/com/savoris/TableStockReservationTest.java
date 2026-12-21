package com.savoris;

import com.savoris.constant.StaffRole;
import com.savoris.constant.StockMovementType;
import com.savoris.constant.TableStatus;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.BranchInventoryEntity;
import com.savoris.entity.CustomerEntity;
import com.savoris.entity.IngredientEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.RecipeEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.BranchInventoryRepository;
import com.savoris.repository.CustomerRepository;
import com.savoris.repository.IngredientRepository;
import com.savoris.repository.RecipeRepository;
import com.savoris.repository.StockMovementRepository;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class TableStockReservationTest extends IntegrationTestSupport {

    @Autowired IngredientRepository ingredientRepository;
    @Autowired RecipeRepository recipeRepository;
    @Autowired BranchInventoryRepository branchInventoryRepository;
    @Autowired StockMovementRepository stockMovementRepository;
    @Autowired CustomerRepository customerRepository;
    @Autowired com.savoris.repository.ReservationRepository reservationRepository;
    @Autowired com.savoris.repository.AuditLogRepository auditLogRepository;

    private BranchEntity branch;
    private StaffEntity cashier;
    private StaffEntity chef;
    private StaffEntity manager;
    private MenuItemEntity pho;

    @BeforeEach
    void setUp() {
        branch = createBranch(null);
        cashier = createStaff(StaffRole.CASHIER, branch);
        ensureCashSessionOpen(cashier);
        chef = createStaff(StaffRole.KITCHEN, branch);
        manager = createStaff(StaffRole.BRANCH_MANAGER, branch);
        pho = createMenuItem("Pho bo", 50000);
    }

    // ---------- tables ----------

    @Test
    void tableIsOccupiedWhileGuestsHaveAnOpenOrder_andFreeAfterTheLastOneCloses() throws Exception {
        int tableId = table(branch, 2);
        // Bottled drinks: nothing reaches the kitchen, so the waiter may close these bills alone
        MenuItemEntity soda = createMenuItem("Soda", 15000);
        soda.setNeedsKitchen(false);
        menuItemRepository.save(soda);
        String first = createOrderOf("DINE_IN", tableId, soda);
        String second = createOrderOf("DINE_IN", tableId, soda);  // guests order another round
        assertThat(tableStatus(tableId)).isEqualTo(TableStatus.OCCUPIED);

        mockMvc.perform(get("/branches/" + branch.getId() + "/tables").with(as(cashier)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(5)))
            .andExpect(jsonPath("$[?(@.id == " + tableId + ")].status").value("OCCUPIED"));

        mockMvc.perform(put("/orders/" + JsonPath.read(first, "$.id") + "/cancel").with(as(cashier))).andExpect(status().isOk());
        assertThat(tableStatus(tableId)).as("still one open order").isEqualTo(TableStatus.OCCUPIED);

        mockMvc.perform(put("/orders/" + JsonPath.read(second, "$.id") + "/cancel").with(as(cashier))).andExpect(status().isOk());
        assertThat(tableStatus(tableId)).isEqualTo(TableStatus.AVAILABLE);
    }

    @Test
    void tableNamesAreUniqueWithinABranch() throws Exception {
        StaffEntity manager = createStaff(StaffRole.BRANCH_MANAGER, branch);
        String area = mockMvc.perform(post("/branches/" + branch.getId() + "/areas").with(as(manager))
                .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Floor 2\"}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int areaId = JsonPath.read(area, "$.id");

        // T3 already exists on Floor 1: another area of the same branch cannot reuse it, whatever the case
        mockMvc.perform(post("/areas/" + areaId + "/tables").with(as(manager)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\" t3 \",\"capacity\":4}"))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("DUPLICATE_TABLE_NAME"));
        mockMvc.perform(put("/tables/" + table(branch, 2)).with(as(manager)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"T3\",\"capacity\":4}"))
            .andExpect(status().isConflict());

        // Keeping its own name while changing seats is fine, and another branch has its own T3
        mockMvc.perform(put("/tables/" + table(branch, 2)).with(as(manager)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"T2\",\"capacity\":6}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.capacity").value(6));
        BranchEntity other = createBranch(null);
        StaffEntity otherManager = createStaff(StaffRole.BRANCH_MANAGER, other);
        int otherArea = areaRepository.findByBranchIdOrderByName(other.getId()).get(0).getId();
        mockMvc.perform(post("/areas/" + otherArea + "/tables").with(as(otherManager)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"T9\",\"capacity\":2}"))
            .andExpect(status().isCreated());
        mockMvc.perform(post("/areas/" + areaId + "/tables").with(as(manager)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"T9\",\"capacity\":2}"))
            .andExpect(status().isCreated());
    }

    @Test
    void tableOfAnotherBranchIsRejected() throws Exception {
        BranchEntity other = createBranch(null);
        mockMvc.perform(post("/orders").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "DINE_IN", table(other, 1), dish(pho, 1))))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    // ---------- stock ----------

    @Test
    void startingToCookDeductsIngredientsByRecipe_andRecordsTheMovement() throws Exception {
        IngredientEntity beef = ingredient("Beef", "2");
        recipe(pho, beef, "0.15");
        stock(beef, "10");

        String created = createOrder("TAKEAWAY", null, 3);
        int itemId = JsonPath.read(created, "$.items[0].id");
        int orderId = JsonPath.read(created, "$.id");
        mockMvc.perform(put("/kitchen/items/" + itemId + "/start").with(as(chef))).andExpect(status().isOk());

        // 10 - 3 x 0.15 = 9.55
        assertThat(stockOf(beef)).isEqualByComparingTo("9.55");
        var movements = stockMovementRepository.findByOrderId(orderId);
        assertThat(movements).hasSize(1);
        assertThat(movements.get(0).getType()).isEqualTo(StockMovementType.EXPORT_KITCHEN);
        assertThat(movements.get(0).getQuantity()).isEqualByComparingTo("-0.45");
        assertThat(movements.get(0).getCreatedBy()).isEqualTo(chef.getId());
    }

    @Test
    void lowStockListsOnlyIngredientsAtOrBelowTheirMinimum() throws Exception {
        IngredientEntity beef = ingredient("Beef", "2");
        IngredientEntity rice = ingredient("Rice", "5");
        stock(beef, "1.5");
        stock(rice, "40");
        mockMvc.perform(get("/inventory/branch/" + branch.getId() + "/low-stock").with(as(manager)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].ingredientId").value(beef.getId()));

        // Cashiers have no business in the store room
        StaffEntity cashierStaff = createStaff(StaffRole.CASHIER, branch);
        mockMvc.perform(get("/inventory/branch/" + branch.getId() + "/low-stock").with(as(cashierStaff)))
            .andExpect(status().isForbidden());
    }

    @Test
    void stockCorrectionIsKeptInTheHistory() throws Exception {
        IngredientEntity beef = ingredient("Beef", "2");
        stock(beef, "10");
        mockMvc.perform(put("/inventory/branch/" + branch.getId() + "/ingredient/" + beef.getId()).with(as(manager))
                .contentType(MediaType.APPLICATION_JSON).content("{\"quantity\":8,\"notes\":\"stock count\"}"))
            .andExpect(status().isOk());

        var adjustment = stockMovementRepository.findAll().stream()
            .filter(m -> m.getIngredientId().equals(beef.getId()) && m.getType() == StockMovementType.ADJUSTMENT)
            .toList();
        assertThat(adjustment).hasSize(1);
        assertThat(adjustment.get(0).getQuantity()).isEqualByComparingTo("-2");
    }

    // ---------- reservations ----------

    @Test
    void reservationIsSavedWithGuestDetails_andFollowsItsLifecycle() throws Exception {
        CustomerEntity customer = new CustomerEntity();
        customer.setPhone("0912" + String.format("%06d", unique()));
        customer.setFullName("Nguyen Van A");
        customer = customerRepository.save(customer);
        // Inside the default opening hours (bookings outside them are refused)
        LocalDateTime tomorrow = LocalDateTime.now().plusDays(1).toLocalDate().atTime(19, 0);

        String created = mockMvc.perform(post("/reservations").with(as(manager)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"customerId\":" + customer.getId()
                    + ",\"reservationDate\":\"" + tomorrow + "\",\"numberOfGuests\":6,\"notes\":\"birthday\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.numberOfGuests").value(6))
            .andExpect(jsonPath("$.status").value("PENDING"))
            .andExpect(jsonPath("$.notes").value("birthday"))
            .andReturn().getResponse().getContentAsString();
        int id = JsonPath.read(created, "$.id");

        mockMvc.perform(put("/reservations/" + id + "/confirm").with(as(manager)))
            .andExpect(jsonPath("$.status").value("CONFIRMED"));
        mockMvc.perform(put("/reservations/" + id + "/confirm").with(as(manager)))
            .andExpect(status().isConflict());
        mockMvc.perform(put("/reservations/" + id + "/cancel").with(as(manager)))
            .andExpect(jsonPath("$.status").value("CANCELLED"));

        StaffEntity outsider = createStaff(StaffRole.CASHIER, createBranch(null));
        mockMvc.perform(get("/reservations/" + id).with(as(outsider))).andExpect(status().isForbidden());
    }

    @Test
    void guestBookingIsListedWithNameAndPhone_inEveryStatus_andCanBeMarkedNoShow() throws Exception {
        String day = LocalDateTime.now().plusDays(2).toLocalDate().toString();
        String created = mockMvc.perform(post("/reservations/guest").contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Tran Thi B\",\"guestPhone\":\"0901234567\","
                    + "\"reservationDate\":\"" + day + "T19:00:00\",\"numberOfGuests\":4,\"notes\":\"window seat\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.customerName").value("Tran Thi B"))
            .andExpect(jsonPath("$.customerPhone").value("0901234567"))
            .andReturn().getResponse().getContentAsString();
        int id = JsonPath.read(created, "$.id");

        // Confirmed bookings stay on the list, so staff still see who is coming tonight
        mockMvc.perform(put("/reservations/" + id + "/confirm").with(as(manager))).andExpect(status().isOk());
        mockMvc.perform(get("/reservations/branch/" + branch.getId() + "?date=" + day).with(as(manager)))
            .andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].customerName").value("Tran Thi B"))
            .andExpect(jsonPath("$[0].numberOfGuests").value(4))
            .andExpect(jsonPath("$[0].status").value("CONFIRMED"));
        mockMvc.perform(get("/reservations/branch/" + branch.getId() + "?date=" + day + "&status=PENDING").with(as(manager)))
            .andExpect(jsonPath("$", hasSize(0)));

        // A no-show is only possible once the booking time has come: before it, refused
        mockMvc.perform(put("/reservations/" + id + "/no-show").with(as(manager)))
            .andExpect(status().isConflict());
        var booking = reservationRepository.findById(id).orElseThrow();
        booking.setReservedAt(LocalDateTime.now().minusMinutes(5));
        reservationRepository.save(booking);
        mockMvc.perform(put("/reservations/" + id + "/no-show").with(as(manager)))
            .andExpect(jsonPath("$.status").value("NO_SHOW"));
        mockMvc.perform(put("/reservations/" + id + "/no-show").with(as(manager)))
            .andExpect(status().isConflict());

        // Only the owner gets the whole chain at once
        StaffEntity owner = createStaff(StaffRole.OWNER, null);
        String bookedDay = booking.getReservedAt().toLocalDate().toString();
        mockMvc.perform(get("/reservations?date=" + bookedDay).with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[?(@.id == " + id + ")].customerName").value("Tran Thi B"));
        mockMvc.perform(get("/reservations?date=" + day).with(as(manager))).andExpect(status().isForbidden());
    }

    @Test
    void reservationInThePastIsRejected() throws Exception {
        CustomerEntity customer = new CustomerEntity();
        customer.setPhone("0913" + String.format("%06d", unique()));
        customer = customerRepository.save(customer);

        mockMvc.perform(post("/reservations").with(as(manager)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"customerId\":" + customer.getId()
                    + ",\"reservationDate\":\"2020-01-01T19:00:00\",\"numberOfGuests\":2}"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void guestReservationLookupRequiresExactMatchingPhone() throws Exception {
        String day = java.time.LocalDate.now().plusDays(2).toString();
        String phone = "0977" + String.format("%06d", unique());
        String created = mockMvc.perform(post("/reservations/guest").contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Khach Vang Lai\",\"guestPhone\":\"" + phone
                    + "\",\"reservationDate\":\"" + day + "T19:00:00\",\"numberOfGuests\":3}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int id = JsonPath.read(created, "$.id");

        // Exact phone returns PENDING reservation without JWT
        mockMvc.perform(get("/reservations/guest/" + id).param("phone", phone))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(id))
            .andExpect(jsonPath("$.status").value("PENDING"));

        // Mismatched phone returns 404 (never leaks another guest's reservation)
        mockMvc.perform(get("/reservations/guest/" + id).param("phone", "0900000001"))
            .andExpect(status().isNotFound());

        // After manager confirms, public exact-phone lookup reflects live CONFIRMED status
        mockMvc.perform(put("/reservations/" + id + "/confirm").with(as(manager)))
            .andExpect(status().isOk());
        mockMvc.perform(get("/reservations/guest/" + id).param("phone", phone))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("CONFIRMED"));

        // Guest SSE endpoint requires exact matching phone (200 text/event-stream vs 404 mismatch)
        mockMvc.perform(get("/reservations/guest/" + id + "/events").param("phone", "0900000001"))
            .andExpect(status().isNotFound());
        mockMvc.perform(get("/reservations/guest/" + id + "/events").param("phone", phone))
            .andExpect(status().isOk());
    }

    @Test
    void floorLayoutCrudAndDineInOrderingPerTable_fullFlow() throws Exception {
        StaffEntity owner = createStaff(StaffRole.OWNER, null);
        BranchEntity otherBranch = createBranch(null);
        StaffEntity otherManager = createStaff(StaffRole.BRANCH_MANAGER, otherBranch);
        int otherAreaId = areaRepository.findByBranchIdOrderByName(otherBranch.getId()).get(0).getId();

        // 1. RBAC: OWNER, CASHIER, KITCHEN, and other-branch manager cannot mutate areas or tables
        for (StaffEntity denied : List.of(owner, cashier, chef, otherManager)) {
            mockMvc.perform(post("/branches/" + branch.getId() + "/areas").with(as(denied))
                    .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Khu Mới\"}"))
                .andExpect(status().isForbidden());
        }

        // 2. Area CRUD: create -> duplicate (409) -> rename -> duplicate rename (409)
        String vipJson = mockMvc.perform(post("/branches/" + branch.getId() + "/areas").with(as(manager))
                .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Phòng VIP\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int vipAreaId = JsonPath.read(vipJson, "$.id");

        String gardenJson = mockMvc.perform(post("/branches/" + branch.getId() + "/areas").with(as(manager))
                .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Sân Vườn\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int gardenAreaId = JsonPath.read(gardenJson, "$.id");

        mockMvc.perform(post("/branches/" + branch.getId() + "/areas").with(as(manager))
                .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"phòng vip\"}"))
            .andExpect(status().isConflict());

        mockMvc.perform(put("/areas/" + vipAreaId).with(as(manager))
                .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Phòng VIP 1\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.name").value("Phòng VIP 1"));

        mockMvc.perform(put("/areas/" + vipAreaId).with(as(manager))
                .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"sân vườn\"}"))
            .andExpect(status().isConflict());

        // 3. Table CRUD: create (+ audit TABLE_CREATED) -> update name/capacity/area -> reject cross-branch area -> delete unused
        String tNewJson = mockMvc.perform(post("/areas/" + vipAreaId + "/tables").with(as(manager))
                .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"V01\",\"capacity\":6}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.areaId").value(vipAreaId))
            .andReturn().getResponse().getContentAsString();
        int tNewId = JsonPath.read(tNewJson, "$.id");

        // Deleting non-empty area fails (409)
        mockMvc.perform(delete("/areas/" + vipAreaId).with(as(manager)))
            .andExpect(status().isConflict());

        // Cross-branch area move is rejected (400)
        mockMvc.perform(put("/tables/" + tNewId).with(as(manager))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"V01\",\"capacity\":8,\"areaId\":" + otherAreaId + "}"))
            .andExpect(status().isBadRequest());

        // Same-branch move to Sân Vườn + rename + capacity update succeeds (200)
        mockMvc.perform(put("/tables/" + tNewId).with(as(manager))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"SV01\",\"capacity\":8,\"areaId\":" + gardenAreaId + "}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.name").value("SV01"))
            .andExpect(jsonPath("$.capacity").value(8))
            .andExpect(jsonPath("$.areaId").value(gardenAreaId));

        // Now Phòng VIP 1 is empty and can be deleted cleanly (204)
        mockMvc.perform(delete("/areas/" + vipAreaId).with(as(manager)))
            .andExpect(status().isNoContent());

        // Unused table can be deleted cleanly (204)
        String tempTblJson = mockMvc.perform(post("/areas/" + gardenAreaId + "/tables").with(as(manager))
                .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"SV02\",\"capacity\":4}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int tempTblId = JsonPath.read(tempTblJson, "$.id");
        mockMvc.perform(delete("/tables/" + tempTblId).with(as(manager)))
            .andExpect(status().isNoContent());

        // 4. Dine-in ordering per table: reject MAINTENANCE -> open order with kitchen dish + ready-made drink -> cancel drink -> add round -> kitchen -> serve -> move -> split -> merge -> pay -> complete -> CLEANING -> AVAILABLE
        MenuItemEntity soda = createMenuItem("Soda Chanh", 20000);
        soda.setNeedsKitchen(false);
        menuItemRepository.save(soda);

        mockMvc.perform(put("/tables/" + tNewId + "/status").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"MAINTENANCE\"}"))
            .andExpect(status().isOk());

        mockMvc.perform(post("/orders").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "DINE_IN", tNewId, dish(pho, 1))))
            .andExpect(status().isConflict());

        mockMvc.perform(put("/tables/" + tNewId + "/status").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"AVAILABLE\"}"))
            .andExpect(status().isOk());

        // Order pho (PENDING) + soda (ready-made READY) on SV01 -> table becomes OCCUPIED
        String order1Json = mockMvc.perform(post("/orders").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "DINE_IN", tNewId, dish(pho, 1), dish(soda, 1))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.tableId").value(tNewId))
            .andExpect(jsonPath("$.items[0].status").value("PENDING"))
            .andExpect(jsonPath("$.items[1].status").value("READY"))
            .andReturn().getResponse().getContentAsString();
        int order1Id = JsonPath.read(order1Json, "$.id");
        int phoItemId = JsonPath.read(order1Json, "$.items[0].id");
        int sodaItemId = JsonPath.read(order1Json, "$.items[1].id");
        assertThat(tableStatus(tNewId)).isEqualTo(TableStatus.OCCUPIED);

        // Ready-made READY soda cancels directly; kitchen PENDING pho enters VOID_REQUESTED and chef confirms -> CANCELLED
        mockMvc.perform(put("/orders/" + order1Id + "/items/" + sodaItemId + "/cancel").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Khách đổi đồ uống\"}"))
            .andExpect(status().isOk());
        mockMvc.perform(put("/orders/" + order1Id + "/items/" + phoItemId + "/cancel").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Hủy trực tiếp món bếp\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[0].status").value("VOID_REQUESTED"));
        mockMvc.perform(put("/kitchen/items/" + phoItemId + "/void-decision").with(as(chef))
                .contentType(MediaType.APPLICATION_JSON).content("{\"approve\":true}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("CANCELLED"));

        // Add 2 separate lines of Pho -> split into 2 orders -> move 2nd order -> merge back -> pay & complete
        mockMvc.perform(post("/orders/" + order1Id + "/items").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON).content("{\"items\":[{\"menuItemId\":" + pho.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isOk());
        String addedJson = mockMvc.perform(post("/orders/" + order1Id + "/items").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON).content("{\"items\":[{\"menuItemId\":" + pho.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        List<Integer> phoIds = JsonPath.read(addedJson, "$.items[?(@.status == 'PENDING')].id");
        assertThat(phoIds).hasSize(2);
        int secondPhoItemId = phoIds.get(1);

        // Cannot delete table with order history even later (409 Vietnamese message)
        mockMvc.perform(delete("/tables/" + tNewId).with(as(manager)))
            .andExpect(status().isConflict());

        // Split secondPhoItemId to a new bill on same table SV01
        String splitJson = mockMvc.perform(post("/orders/" + order1Id + "/split").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON).content("{\"itemIds\":[" + secondPhoItemId + "]}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.tableId").value(tNewId))
            .andReturn().getResponse().getContentAsString();
        int splitOrderId = JsonPath.read(splitJson, "$.id");

        // Move split order to another table, then merge back into order1Id
        int spareTableId = table(branch, 1);
        mockMvc.perform(put("/orders/" + splitOrderId + "/move-table").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON).content("{\"tableId\":" + spareTableId + "}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.tableId").value(spareTableId));
        assertThat(tableStatus(spareTableId)).isEqualTo(TableStatus.OCCUPIED);

        mockMvc.perform(put("/orders/" + splitOrderId + "/merge").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON).content("{\"targetOrderId\":" + order1Id + "}"))
            .andExpect(status().isOk());
        assertThat(tableStatus(spareTableId)).isEqualTo(TableStatus.AVAILABLE);

        // Kitchen prepares and POS serves both active Pho dishes -> pay -> complete -> SV01 moves to CLEANING -> AVAILABLE
        for (int dishId : List.of(phoIds.get(0), secondPhoItemId)) {
            mockMvc.perform(put("/kitchen/items/" + dishId + "/start").with(as(chef))).andExpect(status().isOk());
            mockMvc.perform(put("/kitchen/items/" + dishId + "/ready").with(as(chef))).andExpect(status().isOk());
            mockMvc.perform(put("/kitchen/items/" + dishId + "/served").with(as(cashier))).andExpect(status().isOk());
        }

        pay(cashier, order1Id, 100000).andExpect(status().isCreated());
        mockMvc.perform(put("/orders/" + order1Id + "/complete").with(as(cashier)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("COMPLETED"));
        assertThat(tableStatus(tNewId)).isEqualTo(TableStatus.CLEANING);

        mockMvc.perform(put("/tables/" + tNewId + "/status").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"AVAILABLE\"}"))
            .andExpect(status().isOk());
        assertThat(tableStatus(tNewId)).isEqualTo(TableStatus.AVAILABLE);

        assertThat(auditLogRepository.findAll().stream()
            .filter(l -> branch.getId().equals(l.getBranchId())
                && List.of("AREA_CREATED", "AREA_RENAMED", "AREA_DELETED", "TABLE_CREATED", "TABLE_UPDATED", "TABLE_DELETED")
                    .contains(l.getAction())))
            .isNotEmpty();
    }

    // ---------- helpers ----------

    private String createOrder(String type, Integer tableId) throws Exception {
        return createOrder(type, tableId, 1);
    }

    private String createOrderOf(String type, Integer tableId, MenuItemEntity item) throws Exception {
        return mockMvc.perform(post("/orders").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, type, tableId, dish(item, 1))))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
    }

    private String createOrder(String type, Integer tableId, int quantity) throws Exception {
        return mockMvc.perform(post("/orders").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, type, tableId, dish(pho, quantity))))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
    }

    private TableStatus tableStatus(int tableId) {
        return diningTableRepository.findById(tableId).orElseThrow().getStatus();
    }

    private IngredientEntity ingredient(String name, String minStock) {
        IngredientEntity ingredient = new IngredientEntity();
        ingredient.setCode("I" + unique());
        ingredient.setName(name);
        ingredient.setUnit("kg");
        ingredient.setMinStock(new BigDecimal(minStock));
        return ingredientRepository.save(ingredient);
    }

    private void recipe(MenuItemEntity dish, IngredientEntity ingredient, String perPortion) {
        RecipeEntity recipe = new RecipeEntity();
        recipe.setMenuItemId(dish.getId());
        recipe.setIngredientId(ingredient.getId());
        recipe.setQuantity(new BigDecimal(perPortion));
        recipeRepository.save(recipe);
    }

    private void stock(IngredientEntity ingredient, String quantity) {
        BranchInventoryEntity stock = new BranchInventoryEntity();
        stock.setBranchId(branch.getId());
        stock.setIngredientId(ingredient.getId());
        stock.setQuantity(new BigDecimal(quantity));
        branchInventoryRepository.save(stock);
    }

    private BigDecimal stockOf(IngredientEntity ingredient) {
        List<BranchInventoryEntity> rows = branchInventoryRepository.findByBranchId(branch.getId());
        return rows.stream().filter(r -> r.getIngredientId().equals(ingredient.getId())).findFirst().orElseThrow().getQuantity();
    }
}
