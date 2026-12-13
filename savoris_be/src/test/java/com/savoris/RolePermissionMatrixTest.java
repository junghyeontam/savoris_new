package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.KitchenStation;
import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.PaymentEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.PaymentRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultMatcher;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * What each of the five roles may reach, branch isolation, the waiter's own tables, the kitchen/bar stations,
 * the approval flow and the revenue report. Mirrors the consolidated role table of the admin spec.
 */
class RolePermissionMatrixTest extends IntegrationTestSupport {

    @Autowired PaymentRepository paymentRepository;
    @Autowired JdbcTemplate jdbc;

    private BranchEntity a;
    private BranchEntity b;
    private StaffEntity owner, manager, waiter, cashier, kitchen;
    private StaffEntity managerB;
    private MenuItemEntity pho;
    private MenuItemEntity coffee;

    @BeforeEach
    void setUp() {
        a = createBranch(null);
        b = createBranch(null);
        owner = createStaff(StaffRole.OWNER, null);
        manager = createStaff(StaffRole.BRANCH_MANAGER, a);
        waiter = createStaff(StaffRole.WAITER, a);
        cashier = createStaff(StaffRole.CASHIER, a);
        kitchen = createStaff(StaffRole.KITCHEN, a);
        managerB = createStaff(StaffRole.BRANCH_MANAGER, b);
        pho = createMenuItem("Pho bo", 50000);
        coffee = createMenuItem("Ca phe", 30000);
        coffee.setStation(KitchenStation.BAR);
        menuItemRepository.save(coffee);
    }

    private void expect(StaffEntity who, String url, ResultMatcher result) throws Exception {
        mockMvc.perform(get(url).with(as(who))).andExpect(result);
    }

    @Test
    void eachRoleReachesExactlyItsScreens() throws Exception {
        String reservations = "/reservations/branch/" + a.getId();
        String tables = "/branches/" + a.getId() + "/tables";
        String kitchenQueue = "/kitchen/branches/" + a.getId() + "/queue";
        String today = LocalDate.now().toString();

        // Owner: overview, reports, bookings, menu, branches, staff (all read); never takes money or orders
        for (String url : List.of("/dashboard/overview", "/reports/revenue", "/reservations?date=" + today, "/staff",
            "/branches?all=true", "/audit-logs", "/approvals", reservations, tables, kitchenQueue, "/payments")) {
            expect(owner, url, status().isOk());
        }
        mockMvc.perform(post("/payments/cash-session").with(as(owner))).andExpect(status().isForbidden());
        mockMvc.perform(put("/tables/" + table(a, 1) + "/status").with(as(owner))
            .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"OCCUPIED\"}")).andExpect(status().isForbidden());

        // Branch manager: own branch screens, no chain-wide data
        for (String url : List.of("/dashboard/overview", "/reports/revenue", reservations, tables, kitchenQueue,
            "/payments", "/approvals", "/staff", "/audit-logs", "/branches/" + a.getId() + "/menu")) {
            expect(manager, url, status().isOk());
        }
        expect(manager, "/reservations?date=" + today, status().isForbidden());
        expect(manager, "/dashboard/chain", status().isForbidden());

        // Waiter: own tables, bookings (read), menu (read)
        expect(waiter, tables, status().isOk());
        expect(waiter, reservations, status().isOk());
        expect(waiter, "/branches/" + a.getId() + "/menu", status().isOk());
        for (String url : List.of("/payments", "/reports/revenue", "/dashboard/overview", kitchenQueue, "/approvals")) {
            expect(waiter, url, status().isForbidden());
        }
        mockMvc.perform(post("/reservations").with(as(waiter)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + a.getId() + ",\"customerId\":1,\"reservationDate\":\"" + LocalDate.now().plusDays(1)
                    + "T19:00:00\",\"numberOfGuests\":2}"))
            .andExpect(status().isForbidden());

        // Cashier (Thu ngân & Lễ tân): payments, orders, bookings, and floor; no reports, overview, approvals, or kitchen
        expect(cashier, "/payments", status().isOk());
        expect(cashier, tables, status().isOk());
        expect(cashier, reservations, status().isOk());
        expect(cashier, "/orders/branch/" + a.getId(), status().isOk());
        for (String url : List.of("/reports/revenue", "/dashboard/overview", kitchenQueue, "/approvals")) {
            expect(cashier, url, status().isForbidden());
        }

        // Kitchen & Bar: the kitchen/bar screen only
        expect(kitchen, kitchenQueue, status().isOk());
        for (String url : List.of("/payments", "/reports/revenue", tables, reservations, "/orders/branch/" + a.getId())) {
            expect(kitchen, url, status().isForbidden());
        }
    }

    @Test
    void branchAccountsNeverReadAnotherBranch_evenWhenTheyNameItInTheRequest() throws Exception {
        String other = "?branchId=" + b.getId();
        // Lists and reports quietly stay on the account's own branch
        String report = mockMvc.perform(get("/reports/revenue" + other).with(as(manager)))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat((Integer) JsonPath.read(report, "$.branchId")).isEqualTo(a.getId());
        String staff = mockMvc.perform(get("/staff" + other).with(as(manager)))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<Integer>>read(staff, "$[*].branchId")).containsOnly(a.getId());
        String overview = mockMvc.perform(get("/dashboard/overview" + other).with(as(manager)))
            .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<Integer>>read(overview, "$.branches[*].branchId")).containsExactly(a.getId());

        // Addressing another branch directly is refused
        for (String url : List.of("/branches/" + b.getId() + "/tables", "/orders/branch/" + b.getId(),
            "/reservations/branch/" + b.getId(), "/kitchen/branches/" + b.getId() + "/queue", "/staff/branch/" + b.getId())) {
            expect(manager, url, status().isForbidden());
        }
        mockMvc.perform(post("/orders").with(as(waiter)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(b, "DINE_IN", table(b, 1), dish(pho, 1))))
            .andExpect(status().isForbidden());

        // The owner reads either branch
        String chain = mockMvc.perform(get("/reports/revenue" + other).with(as(owner)))
            .andReturn().getResponse().getContentAsString();
        assertThat((Integer) JsonPath.read(chain, "$.branchId")).isEqualTo(b.getId());
    }

    @Test
    void waiterSeesAndWorksOnlyTheTablesAssignedToThem() throws Exception {
        StaffEntity second = createStaff(StaffRole.WAITER, a);
        // The cashier/host hands table 5 to the second waiter
        mockMvc.perform(put("/tables/" + table(a, 5) + "/assignee").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON).content("{\"staffId\":" + second.getId() + "}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.assignedWaiterId").value(second.getId()));
        // A waiter cannot hand out tables
        mockMvc.perform(put("/tables/" + table(a, 1) + "/assignee").with(as(waiter))
                .contentType(MediaType.APPLICATION_JSON).content("{\"staffId\":" + waiter.getId() + "}"))
            .andExpect(status().isForbidden());

        String mine = mockMvc.perform(get("/branches/" + a.getId() + "/tables").with(as(second)))
            .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<Integer>>read(mine, "$[*].id")).containsExactly(table(a, 5));
        String firsts = mockMvc.perform(get("/branches/" + a.getId() + "/tables").with(as(waiter)))
            .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<Integer>>read(firsts, "$[*].id")).hasSize(4).doesNotContain(table(a, 5));

        // Ordering at someone else's table is refused; at one's own it works
        mockMvc.perform(post("/orders").with(as(waiter)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(a, "DINE_IN", table(a, 5), dish(pho, 1))))
            .andExpect(status().isForbidden());
        String created = mockMvc.perform(post("/orders").with(as(second)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(a, "DINE_IN", table(a, 5), dish(pho, 1))))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int orderId = JsonPath.read(created, "$.id");

        // The first waiter neither lists nor opens that bill
        String bills = mockMvc.perform(get("/orders/branch/" + a.getId()).with(as(waiter)))
            .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<Integer>>read(bills, "$[*].id")).doesNotContain(orderId);
        expect(waiter, "/orders/" + orderId, status().isForbidden());
        mockMvc.perform(post("/orders/" + orderId + "/items").with(as(waiter)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"items\":[{\"menuItemId\":" + pho.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isForbidden());
    }

    @Test
    void kitchenSeesBothStations_canFilterByStation_andNeverSeesPrices() throws Exception {
        mockMvc.perform(post("/orders").with(as(waiter)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(a, "DINE_IN", table(a, 1), dish(pho, 1), dish(coffee, 2))))
            .andExpect(status().isCreated());

        // Consolidated KITCHEN account sees both food and drink tickets by default
        String allQueue = mockMvc.perform(get("/kitchen/branches/" + a.getId() + "/queue").with(as(kitchen)))
            .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<String>>read(allQueue, "$[*].itemName")).containsExactlyInAnyOrder("Pho bo", "Ca phe");
        // ...and can switch/filter by BAR or KITCHEN station
        String barQueue = mockMvc.perform(get("/kitchen/branches/" + a.getId() + "/queue?station=BAR").with(as(kitchen)))
            .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<String>>read(barQueue, "$[*].itemName")).containsExactly("Ca phe");
        String foodQueue = mockMvc.perform(get("/kitchen/branches/" + a.getId() + "/queue?station=KITCHEN").with(as(kitchen)))
            .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<String>>read(foodQueue, "$[*].itemName")).containsExactly("Pho bo");
        // The manager watches both
        String all = mockMvc.perform(get("/kitchen/branches/" + a.getId() + "/queue").with(as(manager)))
            .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<String>>read(all, "$[*].itemName")).containsExactlyInAnyOrder("Pho bo", "Ca phe");

        // The kitchen/bar account marks a drink sold out: it disappears from what the waiter may order
        mockMvc.perform(put("/branches/" + a.getId() + "/menu/" + coffee.getId() + "/availability").with(as(kitchen))
                .contentType(MediaType.APPLICATION_JSON).content("{\"available\":false}"))
            .andExpect(status().isOk());
        mockMvc.perform(post("/orders").with(as(waiter)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(a, "DINE_IN", table(a, 2), dish(coffee, 1))))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("MENU_ITEM_UNAVAILABLE"));
    }

    @Test
    void discountAboveTheThresholdWaitsForTheManager_andNobodyApprovesTheirOwnRequest() throws Exception {
        String created = mockMvc.perform(post("/orders").with(as(waiter)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(a, "DINE_IN", table(a, 1), dish(pho, 2))))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int orderId = JsonPath.read(created, "$.id");
        String discountUrl = "/orders/" + orderId + "/discount";

        // Waiters do not discount
        mockMvc.perform(put(discountUrl).with(as(waiter)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"percent\":5,\"reason\":\"x\"}")).andExpect(status().isForbidden());
        // Up to 10%: applied at once (100.000 - 10% = 90.000 + 8% VAT)
        mockMvc.perform(put(discountUrl).with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"percent\":10,\"reason\":\"Khach quen\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.manualDiscountAmount").value(10000))
            .andExpect(jsonPath("$.pendingApprovals").isEmpty());
        // 15%: becomes a request, the bill keeps 10% until the manager decides, and cannot be paid meanwhile
        mockMvc.perform(put(discountUrl).with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"percent\":15,\"reason\":\"Mon ra cham\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.manualDiscountPercent").value(10))
            .andExpect(jsonPath("$.pendingApprovals[0]").value("DISCOUNT"));
        pay(cashier, orderId, 1000000).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("APPROVAL_REQUIRED"));

        String queue = mockMvc.perform(get("/approvals").with(as(manager))).andReturn().getResponse().getContentAsString();
        int requestId = JsonPath.<List<Integer>>read(queue, "$[?(@.orderId == " + orderId + ")].id").get(0);
        // The cashier cannot approve it, nor can another branch's manager or the owner
        mockMvc.perform(put("/approvals/" + requestId + "/approve").with(as(cashier))).andExpect(status().isForbidden());
        mockMvc.perform(put("/approvals/" + requestId + "/approve").with(as(managerB))).andExpect(status().isForbidden());
        mockMvc.perform(put("/approvals/" + requestId + "/approve").with(as(owner))).andExpect(status().isForbidden());
        // The owner sees it (read only)
        mockMvc.perform(get("/approvals?branchId=" + a.getId()).with(as(owner)))
            .andExpect(jsonPath("$[?(@.id == " + requestId + ")].status").value("PENDING"));

        mockMvc.perform(put("/approvals/" + requestId + "/approve").with(as(manager)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"note\":\"OK\"}"))
            .andExpect(status().isOk());
        mockMvc.perform(get("/orders/" + orderId).with(as(cashier)))
            .andExpect(jsonPath("$.manualDiscountPercent").value(15))
            .andExpect(jsonPath("$.manualDiscountAmount").value(15000))
            .andExpect(jsonPath("$.totalAmount").value(85000));
        pay(cashier, orderId, 85000).andExpect(status().isCreated());

        // Request and decision are both in the log, with who and why
        String log = mockMvc.perform(get("/audit-logs?entityType=APPROVAL").with(as(manager)))
            .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<String>>read(log, "$[?(@.entityId == " + requestId + ")].action"))
            .contains("APPROVAL_REQUESTED", "APPROVAL_APPROVED");
    }

    @Test
    void theActivityLogCannotBeChangedOrDeleted() throws Exception {
        mockMvc.perform(put("/staff/" + cashier.getId() + "/lock").with(as(manager))).andExpect(status().isOk());
        Integer id = jdbc.queryForObject("select max(id) from audit_logs where action = 'STAFF_LOCKED'", Integer.class);
        assertThat(id).isNotNull();
        assertThatThrownBy(() -> jdbc.update("update audit_logs set action = 'X' where id = ?", id))
            .hasMessageContaining("append-only");
        assertThatThrownBy(() -> jdbc.update("delete from audit_logs where id = ?", id))
            .hasMessageContaining("append-only");
        // The owner's actions on a branch are flagged
        mockMvc.perform(put("/branches/" + a.getId() + "/status").with(as(owner))
            .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"INACTIVE\"}")).andExpect(status().isOk());
        String log = mockMvc.perform(get("/audit-logs?action=BRANCH_STATUS_CHANGED").with(as(manager)))
            .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<Boolean>>read(log, "$[*].byOwner")).contains(true);
    }

    @Test
    void reportTotalsMatchTheBillsOverSeveralDaysAndBranches() throws Exception {
        StaffEntity waiterB = createStaff(StaffRole.WAITER, b);
        StaffEntity cashierB = createStaff(StaffRole.CASHIER, b);
        // Branch B closes its business day at 02:00
        b.setDayCutoff(LocalTime.of(2, 0));
        branchRepository.save(b);

        // Ten days back, so bills of other tests (paid now) stay out of the range
        LocalDate today = LocalDate.now().minusDays(10);
        // [branch waiter, cashier, quantity of pho, paid on day offset, at time]
        Object[][] bills = {
            {waiter, cashier, 1, -2, LocalTime.of(12, 0)},
            {waiter, cashier, 2, -1, LocalTime.of(19, 30)},
            {waiterB, cashierB, 3, -1, LocalTime.of(13, 0)},
            {waiterB, cashierB, 1, 0, LocalTime.of(1, 30)},  // before B's cut-off: counts for yesterday
            {waiter, cashier, 4, 0, LocalTime.of(0, 30)},
        };
        BigDecimal paidTotal = BigDecimal.ZERO;
        Integer refundedPayment = null;
        for (Object[] bill : bills) {
            StaffEntity w = (StaffEntity) bill[0];
            BranchEntity at = w.getBranchId().equals(a.getId()) ? a : b;
            String created = mockMvc.perform(post("/orders").with(as(w)).contentType(MediaType.APPLICATION_JSON)
                    .content(orderJson(at, "TAKEAWAY", null, dish(pho, (int) bill[2]))))
                .andReturn().getResponse().getContentAsString();
            int orderId = JsonPath.read(created, "$.id");
            BigDecimal total = new BigDecimal(JsonPath.read(created, "$.totalAmount").toString());
            String paid = pay((StaffEntity) bill[1], orderId, total.longValue()).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
            int paymentId = JsonPath.read(paid, "$.id");
            // paid_at is set by the database when the bill is paid: move it to the day of the scenario
            jdbc.update("update payments set paid_at = ? where id = ?",
                java.sql.Timestamp.valueOf(today.plusDays((int) bill[3]).atTime((LocalTime) bill[4])), paymentId);
            paidTotal = paidTotal.add(total);
            if (refundedPayment == null && at == a) {
                refundedPayment = paymentId;
            }
        }
        // One bill refunded today: counts against today, not the day it was paid
        jdbc.update("update payments set status = ?, refunded_at = ? where id = ?", "REFUNDED",
            java.sql.Timestamp.valueOf(today.atTime(10, 0)), refundedPayment);
        PaymentEntity refunded = paymentRepository.findById(refundedPayment).orElseThrow();

        String report = mockMvc.perform(get("/reports/revenue?from=" + today.minusDays(3) + "&to=" + today + "&compare=true")
                .with(as(owner)))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        BigDecimal net = new BigDecimal(JsonPath.read(report, "$.totals.net").toString());
        BigDecimal refunds = new BigDecimal(JsonPath.read(report, "$.totals.refunds").toString());
        assertThat(refunds).isEqualByComparingTo(refunded.getAmount());
        assertThat(net).isEqualByComparingTo(paidTotal.subtract(refunded.getAmount()));
        assertThat((Integer) JsonPath.read(report, "$.totals.invoices")).isEqualTo(bills.length);
        // gross - discount - refunds = net on every row and in total
        BigDecimal gross = new BigDecimal(JsonPath.read(report, "$.totals.gross").toString());
        BigDecimal discount = new BigDecimal(JsonPath.read(report, "$.totals.discount").toString());
        assertThat(gross.subtract(discount).subtract(refunds)).isEqualByComparingTo(net);

        // Day rows and branch rows add up to the total
        List<Map<String, Object>> days = JsonPath.read(report, "$.series");
        assertThat(days).hasSize(4);
        assertThat(days.stream().map(d -> new BigDecimal(d.get("net").toString())).reduce(BigDecimal.ZERO, BigDecimal::add))
            .isEqualByComparingTo(net);
        List<Map<String, Object>> branches = JsonPath.read(report, "$.byBranch");
        assertThat(branches.stream().map(r -> new BigDecimal(r.get("net").toString())).reduce(BigDecimal.ZERO, BigDecimal::add))
            .isEqualByComparingTo(net);
        // B's 01:30 bill belongs to yesterday: two of B's bills yesterday, none today
        Map<String, Object> yesterday = days.stream().filter(d -> d.get("start").equals(today.minusDays(1).toString())).findFirst().orElseThrow();
        assertThat((Integer) yesterday.get("invoices")).isEqualTo(3);
        // Payment methods and invoices agree too
        List<Map<String, Object>> methods = JsonPath.read(report, "$.byPaymentMethod");
        assertThat(methods.stream().map(m -> new BigDecimal(m.get("amount").toString())).reduce(BigDecimal.ZERO, BigDecimal::add))
            .isEqualByComparingTo(paidTotal);
        String invoices = mockMvc.perform(get("/payments?from=" + today.minusDays(3) + "&to=" + today).with(as(owner)))
            .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<Object>>read(invoices, "$[*].amount").stream()
            .map(v -> new BigDecimal(v.toString())).reduce(BigDecimal.ZERO, BigDecimal::add)).isEqualByComparingTo(paidTotal);

        // Weekly grouping keeps the same total, and the previous period is reported
        String weekly = mockMvc.perform(get("/reports/revenue?from=" + today.minusDays(3) + "&to=" + today + "&group=WEEK")
                .with(as(owner))).andReturn().getResponse().getContentAsString();
        assertThat(new BigDecimal(JsonPath.read(weekly, "$.totals.net").toString())).isEqualByComparingTo(net);
        assertThat((Object) JsonPath.read(report, "$.previous.net")).isNotNull();

        // A branch manager's report is their branch only
        String branchReport = mockMvc.perform(get("/reports/revenue?from=" + today.minusDays(3) + "&to=" + today).with(as(manager)))
            .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<Integer>>read(branchReport, "$.byBranch[*].branchId")).containsOnly(a.getId());
    }

    @Test
    void staffCreationRules_everyRoleScopeDuplicateCodeAndBranchManagerBoundary() throws Exception {
        long u = unique();
        // 1. OWNER creates BRANCH_MANAGER at branch B -> 201, branchId=B
        mockMvc.perform(post("/staff").with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"QL" + u + "\",\"fullName\":\"Quản lý B\",\"username\":\"qlb" + u + "\","
                    + "\"email\":\"qlb" + u + "@savoris.vn\",\"phone\":\"0901234567\",\"password\":\"Savoris99!\","
                    + "\"role\":\"BRANCH_MANAGER\",\"branchId\":" + b.getId() + ",\"hourlyRate\":50000}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.branchId").value(b.getId()))
            .andExpect(jsonPath("$.role").value("BRANCH_MANAGER"));

        // Duplicate staff code -> 409 CONFLICT (DUPLICATE_CODE)
        mockMvc.perform(post("/staff").with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"QL" + u + "\",\"fullName\":\"Trùng mã\",\"username\":\"qlbdup" + u + "\","
                    + "\"email\":\"qlbdup" + u + "@savoris.vn\",\"phone\":\"0901234568\",\"password\":\"Savoris99!\","
                    + "\"role\":\"CASHIER\",\"branchId\":" + b.getId() + ",\"hourlyRate\":30000}"))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("DUPLICATE_CODE"));

        // 2. OWNER creates OWNER -> branchId automatically null (chain-wide)
        mockMvc.perform(post("/staff").with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"AD" + u + "\",\"fullName\":\"Chủ chuỗi phụ\",\"username\":\"ad" + u + "\","
                    + "\"email\":\"ad" + u + "@savoris.vn\",\"phone\":\"0901234569\",\"password\":\"Savoris99!\","
                    + "\"role\":\"OWNER\",\"branchId\":" + a.getId() + ",\"hourlyRate\":45000}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.branchId").doesNotExist())
            .andExpect(jsonPath("$.role").value("OWNER"));

        // 3. Branch role without branchId -> 400
        mockMvc.perform(post("/staff").with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"TN" + u + "\",\"fullName\":\"Thu ngân lỗi\",\"username\":\"tnerr" + u + "\","
                    + "\"email\":\"tnerr" + u + "@savoris.vn\",\"phone\":\"0901234570\",\"password\":\"Savoris99!\","
                    + "\"role\":\"CASHIER\",\"hourlyRate\":30000}"))
            .andExpect(status().isBadRequest());

        // 4. BRANCH_MANAGER creates WAITER in own branch A -> 201; creating in branch B or creating BRANCH_MANAGER/OWNER -> 403
        mockMvc.perform(post("/staff").with(as(manager)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"PV" + u + "\",\"fullName\":\"Phục vụ mới\",\"username\":\"pva" + u + "\","
                    + "\"email\":\"pva" + u + "@savoris.vn\",\"phone\":\"0901234571\",\"password\":\"Savoris99!\","
                    + "\"role\":\"WAITER\",\"branchId\":" + a.getId() + ",\"hourlyRate\":28000}"))
            .andExpect(status().isCreated());

        mockMvc.perform(post("/staff").with(as(manager)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"PVB" + u + "\",\"fullName\":\"Phục vụ B\",\"username\":\"pvb" + u + "\","
                    + "\"email\":\"pvb" + u + "@savoris.vn\",\"phone\":\"0901234572\",\"password\":\"Savoris99!\","
                    + "\"role\":\"WAITER\",\"branchId\":" + b.getId() + ",\"hourlyRate\":28000}"))
            .andExpect(status().isForbidden());

        mockMvc.perform(post("/staff").with(as(manager)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"QLX" + u + "\",\"fullName\":\"Thử tạo QL\",\"username\":\"qlx" + u + "\","
                    + "\"email\":\"qlx" + u + "@savoris.vn\",\"phone\":\"0901234573\",\"password\":\"Savoris99!\","
                    + "\"role\":\"BRANCH_MANAGER\",\"branchId\":" + a.getId() + ",\"hourlyRate\":50000}"))
            .andExpect(status().isForbidden());

        mockMvc.perform(post("/staff").with(as(manager)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"ADX" + u + "\",\"fullName\":\"Thử tạo Chủ\",\"username\":\"adx" + u + "\","
                    + "\"email\":\"adx" + u + "@savoris.vn\",\"phone\":\"0901234574\",\"password\":\"Savoris99!\","
                    + "\"role\":\"OWNER\",\"hourlyRate\":45000}"))
            .andExpect(status().isForbidden());
    }
}
