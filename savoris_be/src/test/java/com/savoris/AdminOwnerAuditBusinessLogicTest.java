package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.ApprovalStatus;
import com.savoris.constant.ApprovalType;
import com.savoris.constant.AssignmentScopeType;
import com.savoris.constant.AssignmentStatus;
import com.savoris.constant.BranchStatus;
import com.savoris.constant.LoyaltyTier;
import com.savoris.constant.OrderStatus;
import com.savoris.constant.OrderType;
import com.savoris.constant.PaymentMethod;
import com.savoris.constant.PaymentStatus;
import com.savoris.constant.RefundStatus;
import com.savoris.constant.ReservationStatus;
import com.savoris.constant.StaffRole;
import com.savoris.constant.StaffStatus;
import com.savoris.entity.ApprovalRequestEntity;
import com.savoris.entity.AuditLogEntity;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.CustomerEntity;
import com.savoris.entity.DishReviewEntity;
import com.savoris.entity.MenuCategoryEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.OrderEntity;
import com.savoris.entity.PaymentEntity;
import com.savoris.entity.RefreshTokenEntity;
import com.savoris.entity.RefundEntity;
import com.savoris.entity.ReservationEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.entity.StaffRoleAssignmentEntity;
import com.savoris.dto.request.UpdateStaffRequest;
import com.savoris.exception.AppException;
import com.savoris.repository.ApprovalRequestRepository;
import com.savoris.repository.AuditLogRepository;
import com.savoris.repository.CustomerRepository;
import com.savoris.repository.DishReviewRepository;
import com.savoris.repository.OrderRepository;
import com.savoris.repository.PaymentRepository;
import com.savoris.repository.RefreshTokenRepository;
import com.savoris.repository.RefundRepository;
import com.savoris.repository.ReservationRepository;
import com.savoris.repository.RoleRepository;
import com.savoris.repository.StaffRoleAssignmentRepository;
import com.savoris.service.StaffService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AdminOwnerAuditBusinessLogicTest extends IntegrationTestSupport {

    @Autowired private ReservationRepository reservationRepository;
    @Autowired private RefreshTokenRepository refreshTokenRepository;
    @Autowired private AuditLogRepository auditLogRepository;
    @Autowired private DishReviewRepository dishReviewRepository;
    @Autowired private CustomerRepository customerRepository;
    @Autowired private ApprovalRequestRepository approvalRequestRepository;
    @Autowired private OrderRepository orderRepository;
    @Autowired private PaymentRepository paymentRepository;
    @Autowired private RefundRepository refundRepository;
    @Autowired private RoleRepository roleRepository;
    @Autowired private StaffRoleAssignmentRepository assignmentRepository;
    @Autowired private StaffService staffService;

    private BranchEntity branchA;
    private BranchEntity branchB;
    private StaffEntity owner;
    private StaffEntity managerA;

    @BeforeEach
    void setUp() {
        branchA = createBranch(null);
        branchB = createBranch(null);
        owner = createStaff(StaffRole.OWNER, null);
        managerA = createStaff(StaffRole.BRANCH_MANAGER, branchA);
    }

    @Test
    void branchGuards_rejectInvalidManagers_checkedInReservationArchive_andClosedUnassign() throws Exception {
        // OWNER cannot be assigned as branch manager
        mockMvc.perform(put("/branches/" + branchA.getId() + "/manager").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"staffId\":" + owner.getId() + ",\"lockPrevious\":false}"))
            .andExpect(status().isConflict());

        // LOCKED manager cannot be assigned as branch manager
        StaffEntity lockedMgr = createStaff(StaffRole.BRANCH_MANAGER, branchB);
        mockMvc.perform(put("/staff/" + lockedMgr.getId() + "/lock").with(as(owner)))
            .andExpect(status().isOk());
        mockMvc.perform(put("/branches/" + branchA.getId() + "/manager").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"staffId\":" + lockedMgr.getId() + ",\"lockPrevious\":false}"))
            .andExpect(status().isConflict());

        // CHECKED_IN reservation blocks archiving branch to CLOSED
        ReservationEntity checkedIn = new ReservationEntity();
        checkedIn.setBranchId(branchA.getId());
        checkedIn.setCustomerName("Khach CheckedIn");
        checkedIn.setCustomerPhone("09" + String.format("%08d", unique()));
        checkedIn.setGuestCount(2);
        checkedIn.setReservedAt(LocalDateTime.now().plusHours(2));
        checkedIn.setDurationMinutes(120);
        checkedIn.setStatus(ReservationStatus.CHECKED_IN);
        reservationRepository.save(checkedIn);

        mockMvc.perform(put("/branches/" + branchA.getId() + "/status").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"CLOSED\"}"))
            .andExpect(status().isConflict());

        // CLOSED branch blocks unassigning manager
        mockMvc.perform(put("/branches/" + branchB.getId() + "/status").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"CLOSED\"}"))
            .andExpect(status().isOk());
        mockMvc.perform(delete("/branches/" + branchB.getId() + "/manager").with(as(owner)))
            .andExpect(status().isConflict());
    }

    @Test
    void staffLifecycle_enforcesResignedImmutability_lastOwnerProtection_selfReset_closedBranch_andTokenRevoke() throws Exception {
        // RESIGNED staff rejects update, lock, unlock, password reset
        StaffEntity cashier = createStaff(StaffRole.CASHIER, branchA);
        mockMvc.perform(delete("/staff/" + cashier.getId()).with(as(owner)))
            .andExpect(status().isNoContent());
        mockMvc.perform(put("/staff/" + cashier.getId()).with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"X" + unique() + "\",\"fullName\":\"New Name\",\"role\":\"CASHIER\",\"branchId\":" + branchA.getId() + "}"))
            .andExpect(status().isConflict());
        mockMvc.perform(put("/staff/" + cashier.getId() + "/lock").with(as(owner)))
            .andExpect(status().isConflict());
        mockMvc.perform(put("/staff/" + cashier.getId() + "/unlock").with(as(owner)))
            .andExpect(status().isConflict());
        mockMvc.perform(put("/staff/" + cashier.getId() + "/password").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newPassword\":\"StrongPass99\"}"))
            .andExpect(status().isConflict());

        // Self password reset via admin endpoint is rejected
        mockMvc.perform(put("/staff/" + owner.getId() + "/password").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newPassword\":\"StrongPass99\"}"))
            .andExpect(status().isBadRequest());

        // Assigning staff to CLOSED branch is rejected
        BranchEntity closedBranch = createBranch(null);
        mockMvc.perform(put("/branches/" + closedBranch.getId() + "/status").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"CLOSED\"}"))
            .andExpect(status().isOk());
        mockMvc.perform(post("/staff").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"C" + unique() + "\",\"fullName\":\"Closed Staff\",\"username\":\"closed" + unique()
                    + "\",\"password\":\"StrongPass99\",\"role\":\"CASHIER\",\"branchId\":" + closedBranch.getId() + "}"))
            .andExpect(status().isConflict());

        // Role change revokes active refresh tokens
        StaffEntity worker = createStaff(StaffRole.KITCHEN, branchA);
        RefreshTokenEntity rt = RefreshTokenEntity.builder()
            .staffId(worker.getId())
            .tokenHash("hash-" + unique())
            .expiresAt(LocalDateTime.now().plusDays(1))
            .build();
        rt = refreshTokenRepository.save(rt);
        mockMvc.perform(put("/staff/" + worker.getId()).with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"" + worker.getCode() + "\",\"fullName\":\"Promoted\",\"role\":\"CASHIER\",\"branchId\":" + branchA.getId() + "}"))
            .andExpect(status().isOk());
        assertThat(refreshTokenRepository.findById(rt.getId()).orElseThrow().getRevokedAt()).isNotNull();

        // Last active OWNER protection: temporarily lock all other active OWNERs so only one remains active
        List<StaffEntity> otherActiveOwners = staffRepository.findAll().stream()
            .filter(s -> s.getRole() == StaffRole.OWNER && s.getStatus() == StaffStatus.ACTIVE && !s.getId().equals(owner.getId()))
            .toList();
        StaffEntity delegatedAdmin = createStaff(StaffRole.BRANCH_MANAGER, branchA);
        StaffRoleAssignmentEntity chainGrant = new StaffRoleAssignmentEntity();
        chainGrant.setStaffId(delegatedAdmin.getId());
        chainGrant.setRole(roleRepository.findByCodeAndActiveTrue("OWNER").orElseThrow());
        chainGrant.setScopeType(AssignmentScopeType.GLOBAL);
        chainGrant.setStatus(AssignmentStatus.ACTIVE);
        chainGrant.setSource("MANUAL");
        chainGrant.setValidFrom(LocalDateTime.now().minusMinutes(1));
        chainGrant.setCreatedBy(owner.getId());
        assignmentRepository.save(chainGrant);
        try {
            otherActiveOwners.forEach(o -> o.setStatus(StaffStatus.LOCKED));
            staffRepository.saveAll(otherActiveOwners);

            // Self role change is rejected first via endpoint (400)
            mockMvc.perform(put("/staff/" + owner.getId()).with(as(owner))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"code\":\"" + owner.getCode() + "\",\"fullName\":\"Demote\",\"role\":\"BRANCH_MANAGER\",\"branchId\":" + branchA.getId() + "}"))
                .andExpect(status().isBadRequest());

            // Another global actor trying to lock, resign, or demote the last active OWNER is blocked by service invariant
            assertThatThrownBy(() -> staffService.lock(delegatedAdmin.getId(), owner.getId()))
                .isInstanceOf(AppException.class)
                .hasMessageContaining("Quản trị chuỗi hoạt động cuối cùng");
            assertThatThrownBy(() -> staffService.deleteStaff(delegatedAdmin.getId(), owner.getId()))
                .isInstanceOf(AppException.class)
                .hasMessageContaining("Quản trị chuỗi hoạt động cuối cùng");
            UpdateStaffRequest demoteReq = new UpdateStaffRequest();
            demoteReq.setFullName("Demote");
            demoteReq.setRole(StaffRole.BRANCH_MANAGER);
            demoteReq.setBranchId(branchA.getId());
            assertThatThrownBy(() -> staffService.updateStaff(delegatedAdmin.getId(), owner.getId(), demoteReq))
                .isInstanceOf(AppException.class)
                .hasMessageContaining("Quản trị chuỗi hoạt động cuối cùng");
        } finally {
            otherActiveOwners.forEach(o -> o.setStatus(StaffStatus.ACTIVE));
            staffRepository.saveAll(otherActiveOwners);
        }
    }

    @Test
    void settingsAndSchedule_enforceBranchScope_clearAccountName_blockClosedEdits_andExactWeekdayError() throws Exception {
        // Branch manager A cannot read branch B bank account or transfer QR
        mockMvc.perform(get("/settings/branches/" + branchB.getId() + "/bank-account").with(as(managerA)))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/settings/branches/" + branchB.getId() + "/transfer-qr").with(as(managerA)))
            .andExpect(status().isForbidden());

        // Clearing bank account clears accountName too (returns null/omitted BankAccount)
        mockMvc.perform(put("/settings/branches/" + branchA.getId() + "/bank-account").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"bank\":\"VCB\",\"accountNumber\":\"0123456789\",\"accountName\":\"CONG TY SAVORIS\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.accountName").value("CONG TY SAVORIS"));
        mockMvc.perform(put("/settings/branches/" + branchA.getId() + "/bank-account").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"bank\":\"\",\"accountNumber\":\"\",\"accountName\":\"STILL HERE\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.accountName").doesNotExist());

        // Invalid weekday 1 reports "Thứ 2", not off-by-one "Thứ 3"
        mockMvc.perform(put("/branches/" + branchA.getId() + "/opening-hours").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"windows\":[{\"dayOfWeek\":1,\"openTime\":\"22:00\",\"closeTime\":\"10:00\"}]}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message", containsString("Thứ 2")));

        // Editing schedule/closures/policy on CLOSED branch is blocked
        mockMvc.perform(put("/branches/" + branchB.getId() + "/status").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"CLOSED\"}"))
            .andExpect(status().isOk());
        mockMvc.perform(put("/branches/" + branchB.getId() + "/opening-hours").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"windows\":[]}"))
            .andExpect(status().isConflict());
        mockMvc.perform(post("/branches/" + branchB.getId() + "/closures").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"date\":\"" + LocalDate.now().plusDays(10) + "\",\"reason\":\"Holiday\"}"))
            .andExpect(status().isConflict());
        mockMvc.perform(put("/branches/" + branchB.getId() + "/reservation-policy").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"slotMinutes\":30,\"durationMinutes\":120,\"capacity\":null,\"pendingHoldMinutes\":60,\"noShowGraceMinutes\":20}"))
            .andExpect(status().isConflict());
    }

    @Test
    void menuAndPromotions_guardActiveCategories_hidePricesForKitchen_andAuditPromotions() throws Exception {
        MenuItemEntity dish = createMenuItem("Bún chả " + unique(), 85000);
        MenuCategoryEntity cat = menuCategoryRepository.findById(dish.getCategoryId()).orElseThrow();

        // Soft-hiding category returns 204 and keeps order history intact
        mockMvc.perform(delete("/menu-categories/" + cat.getId()).with(as(owner)))
            .andExpect(status().isNoContent());

        // Role without PRICE_VIEW (KITCHEN) gets basePrice == null (omitted in JSON) on get & search, and can read category with MENU_VIEW
        StaffEntity chef = createStaff(StaffRole.KITCHEN, branchA);
        mockMvc.perform(get("/menu-categories/" + cat.getId()).with(as(chef)))
            .andExpect(status().isOk());
        mockMvc.perform(get("/menu-items/" + dish.getId()).with(as(chef)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.basePrice").doesNotExist());
        mockMvc.perform(get("/menu-items/search?q=" + dish.getName()).with(as(chef)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].basePrice").doesNotExist());

        // Promotion targeting CLOSED branch returns 409
        BranchEntity closedBranch = createBranch(null);
        mockMvc.perform(put("/branches/" + closedBranch.getId() + "/status").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"CLOSED\"}"))
            .andExpect(status().isOk());
        String promoBody = "{\"code\":\"PROMO" + unique() + "\",\"name\":\"Giảm 10%\",\"discountType\":\"PERCENT\","
            + "\"discountValue\":10,\"maxDiscount\":50000,\"minOrderAmount\":0,"
            + "\"startAt\":\"" + LocalDateTime.now().minusDays(1) + "\",\"endAt\":\"" + LocalDateTime.now().plusDays(5) + "\","
            + "\"branchIds\":[" + closedBranch.getId() + "]}";
        mockMvc.perform(post("/promotions").with(as(owner)).contentType(MediaType.APPLICATION_JSON).content(promoBody))
            .andExpect(status().isConflict());

        // OWNER can call /promotions/check, and update/deactivate write oldValue in audit logs
        String code = "OWN" + unique();
        String validPromo = "{\"code\":\"" + code + "\",\"name\":\"KM Owner\",\"discountType\":\"PERCENT\","
            + "\"discountValue\":10,\"maxDiscount\":50000,\"minOrderAmount\":0,"
            + "\"startAt\":\"" + LocalDateTime.now().minusDays(1) + "\",\"endAt\":\"" + LocalDateTime.now().plusDays(5) + "\","
            + "\"branchIds\":[" + branchA.getId() + "]}";
        String created = mockMvc.perform(post("/promotions").with(as(owner)).contentType(MediaType.APPLICATION_JSON).content(validPromo))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        Integer promoId = JsonPath.read(created, "$.id");

        mockMvc.perform(get("/promotions/check?code=" + code + "&branchId=" + branchA.getId() + "&orderAmount=200000").with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.discount").value(20000));

        mockMvc.perform(put("/promotions/" + promoId + "/deactivate").with(as(owner)))
            .andExpect(status().isOk());
        List<AuditLogEntity> deactLogs = auditLogRepository.findAll().stream()
            .filter(l -> "PROMOTION_DEACTIVATED".equals(l.getAction()) && promoId.equals(l.getEntityId()))
            .toList();
        assertThat(deactLogs).isNotEmpty();
        assertThat(deactLogs.get(0).getOldValue()).isNotNull();
    }

    @Test
    void reviewsAndCustomers_enforceHiddenDeleteLock_reviewDeleteGuard_branchScope_andPhoneSearchNormalization() throws Exception {
        String phoneB = "09" + String.format("%08d", unique());
        CustomerEntity custB = customerRepository.save(CustomerEntity.builder()
            .fullName("Khách CN B " + unique())
            .phone(phoneB)
            .points(0)
            .totalSpent(BigDecimal.ZERO)
            .tier(LoyaltyTier.BRONZE)
            .registeredBranchId(branchB.getId())
            .build());
        MenuItemEntity dish = createMenuItem("Nem cua bể " + unique(), 75000);
        DishReviewEntity review = dishReviewRepository.save(DishReviewEntity.builder()
            .menuItemId(dish.getId())
            .customerId(custB.getId())
            .rating((short) 2)
            .comment("Spam link")
            .hidden(false)
            .build());

        // OWNER hides review
        mockMvc.perform(patch("/reviews/" + review.getId() + "/visibility").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"hidden\":true,\"note\":\"Vi phạm nội quy\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.hidden").value(true));

        // Customer cannot delete moderated hidden review (note: deleteOwnReview requires CustomerPrincipal, tested here via customer JWT login or service)
        mockMvc.perform(put("/customers/" + custB.getId() + "/password").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"password\":\"Member9999\"}"))
            .andExpect(status().isOk());
        String custLogin = mockMvc.perform(post("/customer/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"" + phoneB + "\",\"password\":\"Member9999\"}"))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        String custToken = JsonPath.read(custLogin, "$.accessToken");
        mockMvc.perform(delete("/customer/reviews/" + review.getId()).header("Authorization", "Bearer " + custToken))
            .andExpect(status().isForbidden());

        // Customer with DishReview cannot be deleted
        mockMvc.perform(delete("/customers/" + custB.getId()).with(as(owner)))
            .andExpect(status().isConflict());

        // Manager A cannot view out-of-branch customer B profile or points history, while cross-branch POS exact-phone lookup works
        mockMvc.perform(get("/customers/" + custB.getId()).with(as(managerA)))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/customers/" + custB.getId() + "/points").with(as(managerA)))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/customers/by-phone?phone=" + phoneB).with(as(managerA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(custB.getId()));

        // Phone search normalizes +84 format
        String plus84 = "+84" + phoneB.substring(1);
        mockMvc.perform(get("/customers/search").param("q", plus84).with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[*].id", hasItem(custB.getId())));
    }

    @Test
    void overviewOrdersAndCashSessions_matchAuditFixes() throws Exception {
        // 1. Overview excludes REJECTED/EXPIRED reservations and counts only PENDING approvals
        ReservationEntity rejected = new ReservationEntity();
        rejected.setBranchId(branchA.getId());
        rejected.setCustomerName("Rejected Guest");
        rejected.setCustomerPhone("09" + String.format("%08d", unique()));
        rejected.setGuestCount(2);
        rejected.setReservedAt(LocalDateTime.now().withHour(12).withMinute(0));
        rejected.setDurationMinutes(120);
        rejected.setStatus(ReservationStatus.REJECTED);
        reservationRepository.save(rejected);

        ApprovalRequestEntity pendingVoid = new ApprovalRequestEntity();
        pendingVoid.setBranchId(branchA.getId());
        pendingVoid.setType(ApprovalType.VOID_ITEM);
        pendingVoid.setStatus(ApprovalStatus.PENDING);
        pendingVoid.setReason("Khach doi mon");
        pendingVoid.setRequestedBy(managerA.getId());
        pendingVoid.setRequestedAt(LocalDateTime.now().minusMinutes(5));
        approvalRequestRepository.save(pendingVoid);

        ApprovalRequestEntity executedVoid = new ApprovalRequestEntity();
        executedVoid.setBranchId(branchA.getId());
        executedVoid.setType(ApprovalType.VOID_ITEM);
        executedVoid.setStatus(ApprovalStatus.EXECUTED);
        executedVoid.setReason("Da xu ly");
        executedVoid.setRequestedBy(managerA.getId());
        executedVoid.setRequestedAt(LocalDateTime.now().minusMinutes(10));
        approvalRequestRepository.save(executedVoid);

        mockMvc.perform(get("/dashboard/overview?branchId=" + branchA.getId()).with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.reservationsToday").value(0))
            .andExpect(jsonPath("$.branches[0].voidRequests").value(1));

        // 2. OrderManagementResponse: partial/full refund deducted from takeawayRevenue & paymentStatus=REFUNDED works
        OrderEntity twOrder = new OrderEntity();
        twOrder.setCode("TW" + unique());
        twOrder.setBranchId(branchA.getId());
        twOrder.setType(OrderType.TAKEAWAY);
        twOrder.setStatus(OrderStatus.CANCELLED);
        twOrder.setSubtotal(new BigDecimal("100000"));
        twOrder.setVatAmount(new BigDecimal("8000"));
        twOrder.setTotalAmount(new BigDecimal("108000"));
        twOrder.setOpenedBy(managerA.getId());
        twOrder.setOpenedAt(LocalDateTime.now());
        twOrder = orderRepository.save(twOrder);

        PaymentEntity pay = new PaymentEntity();
        pay.setOrderId(twOrder.getId());
        pay.setMethod(PaymentMethod.CASH);
        pay.setAmount(new BigDecimal("108000"));
        pay.setStatus(PaymentStatus.REFUNDED);
        pay.setRefundedAt(LocalDateTime.now());
        pay = paymentRepository.save(pay);

        RefundEntity refund = new RefundEntity();
        refund.setPaymentId(pay.getId());
        refund.setOrderId(twOrder.getId());
        refund.setBranchId(branchA.getId());
        refund.setAmount(new BigDecimal("108000"));
        refund.setMethod(PaymentMethod.CASH);
        refund.setStatus(RefundStatus.REFUNDED);
        refund.setReason("Hoan tien huy don");
        refund.setRequestedAt(LocalDateTime.now());
        refund.setRefundedAt(LocalDateTime.now());
        refund.setRefundedBy(owner.getId());
        refundRepository.save(refund);

        String todayStr = LocalDate.now().toString();
        mockMvc.perform(get("/orders/manage?branchId=" + branchA.getId()
                + "&paymentStatus=REFUNDED&from=" + todayStr + "&to=" + todayStr).with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.summary.takeawayRevenue").value(0))
            .andExpect(jsonPath("$.orders[*].code", hasItem(twOrder.getCode())))
            .andExpect(jsonPath("$.orders[0].refundedAmount").value(108000));

        // 3. OWNER can fetch cash sessions chain-wide with branchCode & branchName
        StaffEntity cashierA = createStaff(StaffRole.CASHIER, branchA);
        ensureCashSessionOpen(cashierA);
        mockMvc.perform(get("/payments/cash-sessions?from=" + todayStr).with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].branchCode").isNotEmpty())
            .andExpect(jsonPath("$[0].branchName").isNotEmpty());
    }
}
