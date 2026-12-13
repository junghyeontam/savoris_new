package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.AssignmentScopeType;
import com.savoris.constant.AssignmentStatus;
import com.savoris.constant.OrderStatus;
import com.savoris.constant.OrderType;
import com.savoris.constant.ReservationStatus;
import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.CashSessionEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.OrderEntity;
import com.savoris.entity.ReservationEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.CashSessionRepository;
import com.savoris.repository.OrderRepository;
import com.savoris.repository.ReservationRepository;
import com.savoris.repository.StaffRoleAssignmentRepository;
import com.savoris.security.PrimaryAssignmentSynchronizer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class BranchCreationSyncTest extends IntegrationTestSupport {

    @Autowired
    private StaffRoleAssignmentRepository assignmentRepository;

    @Autowired
    private PrimaryAssignmentSynchronizer primaryAssignmentSynchronizer;

    @Autowired
    private OrderRepository orderRepository;

    @Autowired
    private CashSessionRepository cashSessionRepository;

    @Autowired
    private ReservationRepository reservationRepository;

    @Test
    void newBranchSyncsManagerPermissionsPublicMenuBookingAndVisibility() throws Exception {
        BranchEntity oldBranch = createBranch(null);
        StaffEntity owner = createStaff(StaffRole.OWNER, null);
        StaffEntity manager = createStaff(StaffRole.BRANCH_MANAGER, oldBranch);
        primaryAssignmentSynchronizer.sync(manager, owner.getId());
        MenuItemEntity dish = createMenuItem("Súp lươn xứ Nghệ " + unique(), 75000);

        String code = "CN" + (800 + unique());
        String createBody = "{\"code\":\"" + code + "\",\"name\":\"Nghệ An\",\"address\":\"Quỳnh Lưu\",\"city\":\"Nghệ An\","
            + "\"dayCutoff\":\"01:00\",\"takeawayEnabled\":true,\"onlineBookingEnabled\":true,\"managerId\":" + manager.getId() + "}";

        String created = mockMvc.perform(post("/branches").with(as(owner)).contentType(MediaType.APPLICATION_JSON).content(createBody))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.code").value(code))
            .andExpect(jsonPath("$.managerId").value(manager.getId()))
            .andExpect(jsonPath("$.takeawayEnabled").value(true))
            .andExpect(jsonPath("$.onlineBookingEnabled").value(true))
            .andReturn().getResponse().getContentAsString();
        int newBranchId = JsonPath.read(created, "$.id");

        // 1. Manager's branch_id & ACTIVE LEGACY_PRIMARY assignment now point to the newly created branch
        StaffEntity reloadedManager = staffRepository.findById(manager.getId()).orElseThrow();
        assertThat(reloadedManager.getBranchId()).isEqualTo(newBranchId);
        var activeAssignment = assignmentRepository.findFirstByStaffIdAndSourceAndStatusOrderByIdDesc(
            manager.getId(), PrimaryAssignmentSynchronizer.SOURCE, AssignmentStatus.ACTIVE).orElseThrow();
        assertThat(activeAssignment.getScopeType()).isEqualTo(AssignmentScopeType.BRANCH);
        assertThat(activeAssignment.getBranchId()).isEqualTo(newBranchId);

        // Manager immediately has permission to access the new branch menu
        mockMvc.perform(get("/branches/" + newBranchId + "/menu").with(as(reloadedManager)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].name", hasItem(dish.getName())));

        // 2. Public branches, public branch menu, chain dish-branch list, and booking slots include the new branch
        mockMvc.perform(get("/public/branches"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].code", hasItem(code)));

        mockMvc.perform(get("/public/branches/" + newBranchId + "/menu"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.menu[*].name", hasItem(dish.getName())));

        mockMvc.perform(get("/menu-items/" + dish.getId() + "/branches").with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[?(@.branchId == " + newBranchId + ")].offered", hasItem(true)));

        String tomorrow = LocalDate.now().plusDays(1).toString();
        mockMvc.perform(get("/reservations/guest/slots").param("branchId", String.valueOf(newBranchId)).param("date", tomorrow))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].available").value(true));

        // 3. Deactivating hides from /public/branches; reactivating restores it
        mockMvc.perform(put("/branches/" + newBranchId + "/status").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"INACTIVE\"}"))
            .andExpect(status().isOk());
        mockMvc.perform(get("/public/branches"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].code", not(hasItem(code))));

        mockMvc.perform(put("/branches/" + newBranchId + "/status").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"ACTIVE\"}"))
            .andExpect(status().isOk());
        mockMvc.perform(get("/public/branches"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].code", hasItem(code)));

        // 4. Unassigning manager clears branch.managerId cleanly
        mockMvc.perform(delete("/branches/" + newBranchId + "/manager").with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.managerId").doesNotExist());
    }

    @Test
    void deletingBranchEnforcesOperationalGuardsAndAllowsRestore() throws Exception {
        BranchEntity seedBranch = createBranch(null);
        StaffEntity owner = createStaff(StaffRole.OWNER, null);
        StaffEntity manager = createStaff(StaffRole.BRANCH_MANAGER, seedBranch);
        primaryAssignmentSynchronizer.sync(manager, owner.getId());

        String code = "DEL" + (800 + unique());
        String createBody = "{\"code\":\"" + code + "\",\"name\":\"Cơ sở Test Xóa\",\"address\":\"10 Lê Lợi\",\"city\":\"Hà Nội\","
            + "\"dayCutoff\":\"00:00\",\"takeawayEnabled\":true,\"onlineBookingEnabled\":true,\"managerId\":" + manager.getId() + "}";
        String created = mockMvc.perform(post("/branches").with(as(owner)).contentType(MediaType.APPLICATION_JSON).content(createBody))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int branchId = JsonPath.read(created, "$.id");

        // 1. Open/unpaid order blocks deletion
        OrderEntity openOrder = new OrderEntity();
        openOrder.setCode("ORD-" + unique());
        openOrder.setBranchId(branchId);
        openOrder.setType(OrderType.TAKEAWAY);
        openOrder.setStatus(OrderStatus.OPEN);
        openOrder = orderRepository.save(openOrder);

        mockMvc.perform(delete("/branches/" + branchId).with(as(owner)))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("INVALID_STATE"));

        openOrder.setStatus(OrderStatus.CANCELLED);
        orderRepository.save(openOrder);

        // 2. Unclosed cash session blocks deletion
        CashSessionEntity session = new CashSessionEntity();
        session.setBranchId(branchId);
        session.setCashierId(manager.getId());
        session.setOpenedAt(LocalDateTime.now());
        session = cashSessionRepository.save(session);

        mockMvc.perform(delete("/branches/" + branchId).with(as(owner)))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("INVALID_STATE"));

        session.setClosedAt(LocalDateTime.now());
        cashSessionRepository.save(session);

        // 3. Active/upcoming reservation blocks deletion
        ReservationEntity reservation = new ReservationEntity();
        reservation.setBranchId(branchId);
        reservation.setCustomerName("Khách Test");
        reservation.setCustomerPhone("0912345678");
        reservation.setGuestCount(4);
        reservation.setReservedAt(LocalDateTime.now().plusHours(2));
        reservation.setStatus(ReservationStatus.CONFIRMED);
        reservation = reservationRepository.save(reservation);

        mockMvc.perform(delete("/branches/" + branchId).with(as(owner)))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("INVALID_STATE"));

        reservation.setStatus(ReservationStatus.CANCELLED);
        reservationRepository.save(reservation);

        // 4. Deleting now succeeds, archives cleanly, and hides from public/active branch lists
        mockMvc.perform(delete("/branches/" + branchId).with(as(owner)))
            .andExpect(status().isNoContent());

        mockMvc.perform(get("/branches/" + branchId).with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("CLOSED"))
            .andExpect(jsonPath("$.takeawayEnabled").value(false))
            .andExpect(jsonPath("$.onlineBookingEnabled").value(false))
            .andExpect(jsonPath("$.managerId").doesNotExist());

        mockMvc.perform(get("/public/branches"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].code", not(hasItem(code))));

        mockMvc.perform(get("/branches").with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].code", not(hasItem(code))));

        mockMvc.perform(get("/branches?all=true").with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[?(@.code == '" + code + "')].status", hasItem("CLOSED")));

        // Assigning manager to a CLOSED branch is blocked until restored
        mockMvc.perform(put("/branches/" + branchId + "/manager").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON).content("{\"staffId\":" + manager.getId() + ",\"lockPrevious\":false}"))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("INVALID_STATE"));

        // 5. Restoring via PUT /branches/{id}/status ACTIVE re-enables public channels & visibility
        mockMvc.perform(put("/branches/" + branchId + "/status").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"ACTIVE\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("ACTIVE"))
            .andExpect(jsonPath("$.takeawayEnabled").value(true))
            .andExpect(jsonPath("$.onlineBookingEnabled").value(true));

        mockMvc.perform(get("/public/branches"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].code", hasItem(code)));
    }

    @Test
    void updatingBranchPreservesOptionalFieldsSyncsManagerAndPublicApi() throws Exception {
        BranchEntity oldBranch = createBranch(null);
        BranchEntity targetBranch = createBranch(35);
        targetBranch.setLatitude(21.0285);
        targetBranch.setLongitude(105.8542);
        targetBranch.setDiscountApprovalPercent(BigDecimal.valueOf(15));
        targetBranch = branchRepository.save(targetBranch);

        StaffEntity owner = createStaff(StaffRole.OWNER, null);
        StaffEntity manager = createStaff(StaffRole.BRANCH_MANAGER, oldBranch);
        primaryAssignmentSynchronizer.sync(manager, owner.getId());

        // Non-owner BRANCH_MANAGER cannot edit branch or read another branch's menu
        String forbiddenUpdate = "{\"name\":\"Hack\",\"address\":\"X\",\"city\":\"HN\"}";
        mockMvc.perform(put("/branches/" + targetBranch.getId()).with(as(manager))
                .contentType(MediaType.APPLICATION_JSON).content(forbiddenUpdate))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/branches/" + targetBranch.getId() + "/menu").with(as(manager)))
            .andExpect(status().isForbidden());

        // Updating via PUT /branches/{id} preserves optional fields, trims/normalizes fields, updates /public/branches, and syncs manager
        String updateBody = "{\"name\":\"  Hoàn Kiếm Mới  \",\"address\":\"  12 Lý Quốc Sư  \",\"city\":\"  Hà Nội  \","
            + "\"phone\":\"0912345678\",\"dayCutoff\":\"02:30\",\"takeawayEnabled\":true,\"onlineBookingEnabled\":false,"
            + "\"managerId\":" + manager.getId() + "}";
        mockMvc.perform(put("/branches/" + targetBranch.getId()).with(as(owner))
                .contentType(MediaType.APPLICATION_JSON).content(updateBody))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.name").value("Hoàn Kiếm Mới"))
            .andExpect(jsonPath("$.address").value("12 Lý Quốc Sư"))
            .andExpect(jsonPath("$.city").value("Hà Nội"))
            .andExpect(jsonPath("$.phone").value("0912345678"))
            .andExpect(jsonPath("$.kitchenCapacity").value(35))
            .andExpect(jsonPath("$.latitude").value(21.0285))
            .andExpect(jsonPath("$.longitude").value(105.8542))
            .andExpect(jsonPath("$.discountApprovalPercent").value(15))
            .andExpect(jsonPath("$.managerId").value(manager.getId()));

        StaffEntity syncedManager = staffRepository.findById(manager.getId()).orElseThrow();
        assertThat(syncedManager.getBranchId()).isEqualTo(targetBranch.getId());
        var activeAssign = assignmentRepository.findFirstByStaffIdAndSourceAndStatusOrderByIdDesc(
            manager.getId(), PrimaryAssignmentSynchronizer.SOURCE, AssignmentStatus.ACTIVE).orElseThrow();
        assertThat(activeAssign.getBranchId()).isEqualTo(targetBranch.getId());

        // Manager can now access the updated branch's menu
        mockMvc.perform(get("/branches/" + targetBranch.getId() + "/menu").with(as(syncedManager)))
            .andExpect(status().isOk());

        // Public API reflects updated name, address, phone and onlineBookingEnabled
        mockMvc.perform(get("/public/branches"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[?(@.id == " + targetBranch.getId() + ")].name", hasItem("Hoàn Kiếm Mới")))
            .andExpect(jsonPath("$[?(@.id == " + targetBranch.getId() + ")].phone", hasItem("0912345678")))
            .andExpect(jsonPath("$[?(@.id == " + targetBranch.getId() + ")].onlineBookingEnabled", hasItem(false)));

        // Creating and resigning a BRANCH_MANAGER via /staff syncs branches.managerId automatically
        BranchEntity thirdBranch = createBranch(null);
        String createStaffBody = "{\"code\":\"NV" + unique() + "\",\"fullName\":\"Quản Lý Mới\",\"username\":\"qlnew" + unique() + "\","
            + "\"email\":\"qlnew" + unique() + "@savoris.local\",\"phone\":\"0987654321\",\"role\":\"BRANCH_MANAGER\","
            + "\"branchId\":" + thirdBranch.getId() + ",\"hourlyRate\":50000,\"password\":\"Savoris@2026\"}";
        String createdStaffJson = mockMvc.perform(post("/staff").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON).content(createStaffBody))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int newMgrId = JsonPath.read(createdStaffJson, "$.id");
        assertThat(branchRepository.findById(thirdBranch.getId()).orElseThrow().getManagerId()).isEqualTo(newMgrId);

        mockMvc.perform(delete("/staff/" + newMgrId).with(as(owner)))
            .andExpect(status().isNoContent());
        assertThat(branchRepository.findById(thirdBranch.getId()).orElseThrow().getManagerId()).isNull();
    }
}
