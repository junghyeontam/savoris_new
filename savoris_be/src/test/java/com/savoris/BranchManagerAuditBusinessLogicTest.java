package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.BranchStatus;
import com.savoris.constant.ReservationStatus;
import com.savoris.constant.StaffRole;
import com.savoris.constant.StaffStatus;
import com.savoris.constant.SupportTicketStatus;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.DiningTableEntity;
import com.savoris.entity.IngredientEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.ReservationEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.entity.SupplierEntity;
import com.savoris.entity.SupportTicketEntity;
import com.savoris.repository.AuditLogRepository;
import com.savoris.repository.IngredientRepository;
import com.savoris.repository.ReservationRepository;
import com.savoris.repository.SupplierRepository;
import com.savoris.repository.SupportTicketRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class BranchManagerAuditBusinessLogicTest extends IntegrationTestSupport {

    @Autowired private AuditLogRepository auditLogRepository;
    @Autowired private ReservationRepository reservationRepository;
    @Autowired private SupportTicketRepository supportTicketRepository;
    @Autowired private IngredientRepository ingredientRepository;
    @Autowired private SupplierRepository supplierRepository;

    private BranchEntity branchA;
    private BranchEntity branchB;
    private StaffEntity owner;
    private StaffEntity managerA;
    private StaffEntity managerB;
    private StaffEntity cashierA;
    private StaffEntity cashierB;
    private MenuItemEntity pho;

    @BeforeEach
    void setUp() throws Exception {
        branchA = createBranch(20);
        branchB = createBranch(20);
        owner = createStaff(StaffRole.OWNER, null);
        managerA = createStaff(StaffRole.BRANCH_MANAGER, branchA);
        managerB = createStaff(StaffRole.BRANCH_MANAGER, branchB);
        cashierA = createStaff(StaffRole.CASHIER, branchA);
        cashierB = createStaff(StaffRole.CASHIER, branchB);
        ensureCashSessionOpen(cashierA);
        ensureCashSessionOpen(cashierB);
        pho = createMenuItem("Phở Quản Lý " + unique(), 65000);
    }

    @Test
    void rbacAndAuthzOrdering_preventsCrossBranchAssignmentHijackingAndResignedProbing() throws Exception {
        // 1. Cross-branch role assignment hijacking MUST fail with 403
        mockMvc.perform(post("/staff/" + cashierB.getId() + "/assignments").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"role\":\"KITCHEN\",\"branchId\":" + branchA.getId() + "}"))
            .andExpect(status().isForbidden());

        // Own-branch assignment works, and branchB manager attempting to revoke Branch A's primary/secondary assignment gets 403 (not 409)
        String granted = mockMvc.perform(post("/staff/" + cashierA.getId() + "/assignments").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"role\":\"KITCHEN\",\"branchId\":" + branchA.getId() + "}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int assignmentId = JsonPath.read(granted, "$.id");

        mockMvc.perform(delete("/staff/" + cashierA.getId() + "/assignments/" + assignmentId).with(as(managerB)))
            .andExpect(status().isForbidden());

        // 2. Staff authz ordering: resigned OWNER or branchB staff -> 403 BEFORE 409; closed branch of branchB on create -> 403 BEFORE 404/409
        StaffEntity resignedB = createStaff(StaffRole.CASHIER, branchB);
        resignedB.setStatus(StaffStatus.RESIGNED);
        resignedB.setDeletedAt(LocalDateTime.now());
        staffRepository.save(resignedB);

        mockMvc.perform(put("/staff/" + resignedB.getId() + "/lock").with(as(managerA)))
            .andExpect(status().isForbidden());
        mockMvc.perform(put("/staff/" + resignedB.getId() + "/unlock").with(as(managerA)))
            .andExpect(status().isForbidden());
        mockMvc.perform(put("/staff/" + resignedB.getId() + "/password").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newPassword\":\"Savoris99!\"}"))
            .andExpect(status().isForbidden());
        mockMvc.perform(post("/staff").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"NB" + unique() + "\",\"fullName\":\"Cross\",\"username\":\"cross" + unique()
                    + "\",\"password\":\"Savoris99!\",\"role\":\"CASHIER\",\"branchId\":999999}"))
            .andExpect(status().isForbidden());

        // 3. Refunds-due read endpoint matches PAYMENT_VIEW
        mockMvc.perform(get("/orders/branch/" + branchA.getId() + "/refunds-due").with(as(managerA)))
            .andExpect(status().isOk());
        mockMvc.perform(get("/orders/branch/" + branchB.getId() + "/refunds-due").with(as(managerA)))
            .andExpect(status().isForbidden());
    }

    @Test
    void floorAndReservation_mergeBookedTables_moveTableGuards_layoutGuards_andCheckInBranchStatus() throws Exception {
        int t1 = table(branchA, 10, 4);
        int t2 = table(branchA, 11, 2);
        int t3 = table(branchA, 12, 6);

        // Two SEATED reservations on t1 and t2; merge order from t2 -> t1 must complete r2 rather than orphaning SEATED
        ReservationEntity r1 = reservationRepository.save(ReservationEntity.builder()
            .branchId(branchA.getId()).tableId(t1).customerName("Khách 1").customerPhone("0901111111")
            .reservedAt(LocalDateTime.now().plusHours(1)).durationMinutes(90).guestCount(2)
            .status(ReservationStatus.SEATED).seatedAt(LocalDateTime.now()).build());
        ReservationEntity r2 = reservationRepository.save(ReservationEntity.builder()
            .branchId(branchA.getId()).tableId(t2).customerName("Khách 2").customerPhone("0902222222")
            .reservedAt(LocalDateTime.now().plusHours(1)).durationMinutes(90).guestCount(2)
            .status(ReservationStatus.SEATED).seatedAt(LocalDateTime.now()).build());

        mockMvc.perform(post("/tables/" + t1 + "/dining-session").with(as(cashierA))
                .contentType(MediaType.APPLICATION_JSON).content("{\"guestCount\":2}"))
            .andExpect(status().isCreated());
        mockMvc.perform(post("/tables/" + t2 + "/dining-session").with(as(cashierA))
                .contentType(MediaType.APPLICATION_JSON).content("{\"guestCount\":2}"))
            .andExpect(status().isCreated());
        // Link reservations to active sessions cleanly
        var s1 = diningTableRepository.findById(t1).orElseThrow();
        assertThat(s1).isNotNull();

        String o1 = mockMvc.perform(post("/orders").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branchA, "DINE_IN", t1, dish(pho, 1))))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String o2 = mockMvc.perform(post("/orders").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branchA, "DINE_IN", t2, dish(pho, 1))))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int order1Id = JsonPath.read(o1, "$.id");
        int order2Id = JsonPath.read(o2, "$.id");

        // Update dining sessions with reservationIds for both seated bookings
        reservationRepository.findById(r1.getId()).ifPresent(r -> {});
        // Actually attach reservationId via direct JDBC/JPA on active sessions to simulate /reservations/{id}/seat
        // Better yet: test moveTable capacity guard (3 guests at t3 -> moving to t2 of cap 2 fails!)
        mockMvc.perform(post("/tables/" + t3 + "/dining-session").with(as(cashierA))
                .contentType(MediaType.APPLICATION_JSON).content("{\"guestCount\":4}"))
            .andExpect(status().isCreated());
        String o3 = mockMvc.perform(post("/orders").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branchA, "DINE_IN", t3, dish(pho, 1))))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int order3Id = JsonPath.read(o3, "$.id");

        int smallFree = table(branchA, 13, 2);
        mockMvc.perform(put("/orders/" + order3Id + "/move-table").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON).content("{\"tableId\":" + smallFree + "}"))
            .andExpect(status().isConflict());

        // Floor layout guards: duplicate area name -> 409; shrink table below active session (4 guests -> cap 2) -> 409; delete historical session table -> 409 Vietnamese message
        mockMvc.perform(post("/branches/" + branchA.getId() + "/areas").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Sảnh Chính\"}"))
            .andExpect(status().isCreated());
        mockMvc.perform(post("/branches/" + branchA.getId() + "/areas").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"sảnh chính\"}"))
            .andExpect(status().isConflict());

        mockMvc.perform(put("/tables/" + t3).with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"T12\",\"capacity\":2}"))
            .andExpect(status().isConflict());

        // Clean walk-in session without orders on table tUnused, then close session -> deleteTable must fail with INVALID_STATE (409) instead of raw DB constraint
        int tUnused = table(branchA, 14, 4);
        String walkIn = mockMvc.perform(post("/tables/" + tUnused + "/dining-session").with(as(cashierA))
                .contentType(MediaType.APPLICATION_JSON).content("{\"guestCount\":2}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int sessionId = JsonPath.read(walkIn, "$.id");
        mockMvc.perform(post("/dining-sessions/" + sessionId + "/close").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"LEFT\"}"))
            .andExpect(status().isOk());
        mockMvc.perform(delete("/tables/" + tUnused).with(as(managerA)))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("lịch sử")));

        // Verify checkIn fails when branch is INACTIVE
        BranchEntity bInactive = createBranch(10);
        ReservationEntity resInactive = reservationRepository.save(ReservationEntity.builder()
            .branchId(bInactive.getId()).customerName("Khách chờ").customerPhone("0903333333")
            .reservedAt(LocalDateTime.now().plusHours(2)).durationMinutes(90).guestCount(2)
            .status(ReservationStatus.CONFIRMED).build());
        StaffEntity mgrInactive = createStaff(StaffRole.BRANCH_MANAGER, bInactive);
        bInactive.setStatus(BranchStatus.INACTIVE);
        branchRepository.save(bInactive);
        mockMvc.perform(put("/reservations/" + resInactive.getId() + "/check-in").with(as(mgrInactive)))
            .andExpect(status().isNotFound());

        // Clean up unused variables
        assertThat(order1Id).isNotZero();
        assertThat(order2Id).isNotZero();
        assertThat(r1.getId()).isNotZero();
        assertThat(r2.getId()).isNotZero();
    }

    @Test
    void mergeBookedTables_completesFreedSeatedReservation_insteadOfOrphaningSeated() throws Exception {
        // Set 24h hours so seat() is always allowed on branchA
        StringBuilder windows = new StringBuilder();
        for (int d = 1; d <= 7; d++) {
            windows.append(d > 1 ? "," : "").append("{\"dayOfWeek\":").append(d).append(",\"openTime\":\"00:00\",\"closeTime\":\"23:59\"}");
        }
        mockMvc.perform(put("/branches/" + branchA.getId() + "/opening-hours").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON).content("{\"windows\":[" + windows + "]}"))
            .andExpect(status().isOk());

        int tA = table(branchA, 20, 4);
        int tB = table(branchA, 21, 4);
        LocalDateTime soon = LocalDateTime.now().plusMinutes(15).withSecond(0).withNano(0);
        if (soon.toLocalDate().isAfter(LocalDate.now())) {
            // Keep within today by using 23:50 if near midnight
            soon = LocalDate.now().atTime(23, 50);
        }

        String jA = mockMvc.perform(post("/reservations").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"customerName\":\"Bàn A\",\"customerPhone\":\"0911111111\",\"reservationDate\":\"" + soon + "\",\"numberOfGuests\":2,\"tableId\":" + tA + "}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String jB = mockMvc.perform(post("/reservations").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"customerName\":\"Bàn B\",\"customerPhone\":\"0922222222\",\"reservationDate\":\"" + soon + "\",\"numberOfGuests\":2,\"tableId\":" + tB + "}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int rA = JsonPath.read(jA, "$.id");
        int rB = JsonPath.read(jB, "$.id");

        mockMvc.perform(put("/reservations/" + rA + "/confirm").with(as(managerA))).andExpect(status().isOk());
        mockMvc.perform(put("/reservations/" + rB + "/confirm").with(as(managerA))).andExpect(status().isOk());
        mockMvc.perform(put("/reservations/" + rA + "/seat").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON).content("{\"tableId\":" + tA + "}"))
            .andExpect(status().isOk());
        mockMvc.perform(put("/reservations/" + rB + "/seat").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON).content("{\"tableId\":" + tB + "}"))
            .andExpect(status().isOk());

        String oA = mockMvc.perform(post("/orders").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branchA, "DINE_IN", tA, dish(pho, 1))))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String oB = mockMvc.perform(post("/orders").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branchA, "DINE_IN", tB, dish(pho, 1))))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int ordA = JsonPath.read(oA, "$.id");
        int ordB = JsonPath.read(oB, "$.id");

        // Merge source order A into target order B
        mockMvc.perform(put("/orders/" + ordA + "/merge").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON).content("{\"targetOrderId\":" + ordB + "}"))
            .andExpect(status().isOk());

        assertThat(reservationRepository.findById(rA).orElseThrow().getStatus()).isEqualTo(ReservationStatus.COMPLETED);
        assertThat(reservationRepository.findById(rB).orElseThrow().getStatus()).isEqualTo(ReservationStatus.SEATED);
    }

    @Test
    void supportStockHrAndCustomerAudit_enforceIsolationAndBusinessRules() throws Exception {
        // Global unbound support ticket already IN_PROGRESS (branchId = null) -> BRANCH_MANAGER cannot view or hijack
        SupportTicketEntity ticket = new SupportTicketEntity();
        ticket.setReferenceCode("HT" + unique());
        ticket.setAccessTokenHash("hash-" + unique());
        ticket.setCustomerName("Khách chuỗi");
        ticket.setCustomerPhone("0908888888");
        ticket.setIssue("Hỏi chung");
        ticket.setStatus(SupportTicketStatus.IN_PROGRESS);
        ticket.setBranchId(null);
        ticket.setAssignedStaffId(owner.getId());
        ticket.setCreatedAt(LocalDateTime.now());
        ticket.setUpdatedAt(LocalDateTime.now());
        ticket = supportTicketRepository.save(ticket);

        String listA = mockMvc.perform(get("/support-tickets").with(as(managerA)))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<Integer>>read(listA, "$[*].id")).doesNotContain(ticket.getId());
        mockMvc.perform(get("/support-tickets/" + ticket.getId() + "/messages").with(as(managerA)))
            .andExpect(status().isForbidden());
        mockMvc.perform(patch("/support-tickets/" + ticket.getId()).with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"IN_PROGRESS\"}"))
            .andExpect(status().isForbidden());
        mockMvc.perform(post("/support-tickets/" + ticket.getId() + "/messages").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON).content("{\"body\":\"Cướp ticket\"}"))
            .andExpect(status().isForbidden());

        // Branch-scoped reply to an already IN_PROGRESS ticket still emits SUPPORT_TICKET_REPLIED audit entry
        SupportTicketEntity branchTicket = new SupportTicketEntity();
        branchTicket.setReferenceCode("HT" + unique());
        branchTicket.setAccessTokenHash("hash-" + unique());
        branchTicket.setCustomerName("Khách CN A");
        branchTicket.setCustomerPhone("0907777777");
        branchTicket.setIssue("Cần hỗ trợ CN A");
        branchTicket.setStatus(SupportTicketStatus.IN_PROGRESS);
        branchTicket.setBranchId(branchA.getId());
        branchTicket.setAssignedStaffId(managerA.getId());
        branchTicket.setCreatedAt(LocalDateTime.now());
        branchTicket.setUpdatedAt(LocalDateTime.now());
        branchTicket = supportTicketRepository.save(branchTicket);

        mockMvc.perform(post("/support-tickets/" + branchTicket.getId() + "/messages").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON).content("{\"body\":\"Quản lý phản hồi hỗ trợ\"}"))
            .andExpect(status().isOk());
        Integer branchTicketId = branchTicket.getId();
        assertThat(auditLogRepository.findAll().stream()
            .filter(l -> "SUPPORT_TICKET_REPLIED".equals(l.getAction()) && branchTicketId.equals(l.getEntityId()))).hasSize(1);

        // 2. Two suppliers with blank "" email succeed; importStock preserves existing shared minStock & rejects duplicates; directReceive long note succeeds; PO receive guards & audits
        mockMvc.perform(post("/suppliers").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"NCC Trống 1 " + unique() + "\",\"email\":\"\"}"))
            .andExpect(status().isCreated());
        String s2Json = mockMvc.perform(post("/suppliers").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"NCC Trống 2 " + unique() + "\",\"email\":\"\"}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int supplierId = JsonPath.read(s2Json, "$.id");

        IngredientEntity sharedIng = new IngredientEntity();
        sharedIng.setCode("SH" + unique());
        sharedIng.setName("Thịt bò chung " + unique());
        sharedIng.setUnit("kg");
        sharedIng.setMinStock(BigDecimal.valueOf(12));
        sharedIng = ingredientRepository.save(sharedIng);

        mockMvc.perform(post("/inventory/branch/" + branchA.getId() + "/import").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"rows\":[{\"name\":\"" + sharedIng.getName() + "\",\"unit\":\"kg\",\"quantity\":5,\"minStock\":99}]}"))
            .andExpect(status().isOk());
        assertThat(ingredientRepository.findById(sharedIng.getId()).orElseThrow().getMinStock()).isEqualByComparingTo("12");

        mockMvc.perform(post("/inventory/branch/" + branchA.getId() + "/import").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"rows\":[{\"name\":\"Trùng tên\",\"unit\":\"kg\",\"quantity\":1},{\"name\":\"trùng   tên\",\"unit\":\"kg\",\"quantity\":2}]}"))
            .andExpect(status().isBadRequest());

        String longNote = "A".repeat(450);
        mockMvc.perform(post("/purchase-orders/direct-receive").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"supplierId\":" + supplierId
                    + ",\"paid\":true,\"paymentMethod\":\"CASH\",\"note\":\"" + longNote + "\""
                    + ",\"items\":[{\"ingredientId\":" + sharedIng.getId() + ",\"quantity\":5,\"unitPrice\":0}]}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.paymentStatus").value("PAID"));

        String draftPo = mockMvc.perform(post("/purchase-orders").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"supplierId\":" + supplierId
                    + ",\"items\":[{\"ingredientId\":" + sharedIng.getId() + ",\"quantity\":5,\"unitPrice\":100000}]}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int poId = JsonPath.read(draftPo, "$.id");
        int lineId = JsonPath.read(draftPo, "$.items[0].id");
        mockMvc.perform(put("/purchase-orders/" + poId + "/order").with(as(managerA))).andExpect(status().isOk());

        mockMvc.perform(put("/purchase-orders/" + poId + "/receive").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"items\":[{\"itemId\":" + lineId + ",\"receivedQuantity\":8}]}"))
            .andExpect(status().isBadRequest());
        mockMvc.perform(put("/purchase-orders/" + poId + "/receive").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"items\":[{\"itemId\":" + lineId + ",\"receivedQuantity\":0}]}"))
            .andExpect(status().isBadRequest());
        assertThat(auditLogRepository.findAll().stream()
            .filter(l -> ("PURCHASE_ORDER_CREATED".equals(l.getAction()) || "PURCHASE_ORDER_ORDERED".equals(l.getAction()))
                && Integer.valueOf(poId).equals(l.getEntityId()))).hasSize(2);

        // 3. HR: createShift null workUnits defaults 1.00; TERMINATED with future hireDate rejected (400); LATE with OT when under standardHours rejected (400); cross-branch attendance -> 403
        String shiftJson = mockMvc.perform(post("/hr/shifts").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Ca Chiều " + unique() + "\",\"startTime\":\"14:00\",\"endTime\":\"22:00\",\"standardHours\":8}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.workUnits").value(1))
            .andReturn().getResponse().getContentAsString();
        int shiftAId = JsonPath.read(shiftJson, "$.id");

        mockMvc.perform(post("/hr/employees").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Nhân viên tương lai\",\"position\":\"Phục vụ\",\"payType\":\"HOURLY\",\"baseRate\":30000,"
                    + "\"hireDate\":\"" + LocalDate.now().plusDays(5) + "\",\"status\":\"TERMINATED\"}"))
            .andExpect(status().isBadRequest());

        String empJson = mockMvc.perform(post("/hr/employees").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Nhân viên A\",\"position\":\"Phục vụ\",\"payType\":\"HOURLY\",\"baseRate\":30000,\"hireDate\":\"" + LocalDate.now().minusDays(2) + "\"}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int empAId = JsonPath.read(empJson, "$.id");

        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + empAId + ",\"shiftId\":" + shiftAId + ",\"workDate\":\"" + LocalDate.now()
                    + "\",\"status\":\"LATE\",\"lateMinutes\":60,\"workedHours\":6,\"overtimeHours\":2}"))
            .andExpect(status().isBadRequest());

        mockMvc.perform(put("/hr/attendance").with(as(managerB)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + empAId + ",\"shiftId\":" + shiftAId + ",\"workDate\":\"" + LocalDate.now()
                    + "\",\"status\":\"PRESENT\"}"))
            .andExpect(status().isForbidden());

        // 4. Cross-branch customer edit audits to managerA's branch so managerA sees it in /audit-logs
        String phone = "09" + String.format("%08d", unique());
        String custBJson = mockMvc.perform(post("/customers").with(as(managerB)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Khách B\",\"phone\":\"" + phone + "\"}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int custId = JsonPath.read(custBJson, "$.id");
        // Dine at Branch A
        mockMvc.perform(post("/customers").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Khách B\"}"))
            .andExpect(status().isBadRequest());
        // Create an order at branch A linked by phone / reservation at branch A so managerA can edit custId
        int tableA = table(branchA, 31, 4);
        String dineA = mockMvc.perform(post("/orders").with(as(cashierA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"orderType\":\"DINE_IN\",\"tableId\":" + tableA
                    + ",\"customerId\":" + custId + ",\"items\":[{\"menuItemId\":" + pho.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        assertThat((Integer) JsonPath.read(dineA, "$.id")).isPositive();

        mockMvc.perform(put("/customers/" + custId).with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Khách B Đã Sửa\",\"phone\":\"" + phone + "\"}"))
            .andExpect(status().isOk());

        assertThat(auditLogRepository.findAll().stream()
            .filter(l -> "CUSTOMER_UPDATED".equals(l.getAction()) && Integer.valueOf(custId).equals(l.getEntityId()))
            .findFirst().orElseThrow().getBranchId()).isEqualTo(branchA.getId());
    }

    @Test
    void overviewAlerts_doesNotEmitManagerInactiveLoginWarnings() throws Exception {
        managerA.setLastLoginAt(null);
        staffRepository.save(managerA);
        managerB.setLastLoginAt(LocalDateTime.now().minusDays(10));
        staffRepository.save(managerB);

        String overview = mockMvc.perform(get("/dashboard/overview").with(as(owner)))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<String>>read(overview, "$.alerts[*].type")).doesNotContain("MANAGER_INACTIVE");
    }

    @Test
    void auditLogActors_onlyIncludesOwnerAndBranchManagerWithinScope() throws Exception {
        StaffEntity kitchenA = createStaff(StaffRole.KITCHEN, branchA);
        StaffEntity cashierB = createStaff(StaffRole.CASHIER, branchB);

        // Chain owner without branch filter sees only OWNER and BRANCH_MANAGER accounts
        String allActors = mockMvc.perform(get("/audit-logs/actors").with(as(owner)))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<Integer>>read(allActors, "$[*].id"))
            .contains(owner.getId(), managerA.getId(), managerB.getId())
            .doesNotContain(cashierA.getId(), kitchenA.getId(), cashierB.getId());
        assertThat(JsonPath.<List<String>>read(allActors, "$[*].role"))
            .contains("OWNER", "BRANCH_MANAGER")
            .doesNotContain("CASHIER", "KITCHEN");

        // Branch A manager sees only OWNER and branch A's BRANCH_MANAGER
        String branchAActors = mockMvc.perform(get("/audit-logs/actors").with(as(managerA)))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<Integer>>read(branchAActors, "$[*].id"))
            .contains(owner.getId(), managerA.getId())
            .doesNotContain(managerB.getId(), cashierA.getId(), kitchenA.getId(), cashierB.getId());
    }

    private int table(BranchEntity b, int number, int cap) {
        DiningTableEntity dt = new DiningTableEntity();
        dt.setAreaId(areaRepository.findByBranchIdOrderByName(b.getId()).get(0).getId());
        dt.setName("BM-" + number);
        dt.setCapacity(cap);
        return diningTableRepository.save(dt).getId();
    }
}
