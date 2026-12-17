package com.savoris;

import com.savoris.constant.OrderStatus;
import com.savoris.constant.OrderType;
import com.savoris.constant.StaffRole;
import com.savoris.constant.WaitlistStatus;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.IdempotencyRecordEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.OrderEntity;
import com.savoris.entity.PushSubscriptionEntity;
import com.savoris.entity.RefreshTokenEntity;
import com.savoris.entity.ReservationWaitlistEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.notification.DataHousekeepingJob;
import com.savoris.repository.AuditLogRepository;
import com.savoris.repository.IdempotencyRecordRepository;
import com.savoris.repository.OrderRepository;
import com.savoris.repository.PushSubscriptionRepository;
import com.savoris.repository.RefreshTokenRepository;
import com.savoris.repository.ReservationWaitlistRepository;
import com.savoris.service.WaitlistService;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Pageable;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.time.LocalDateTime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class DataHousekeepingAndWaitlistExpiryTest extends IntegrationTestSupport {

    @Autowired private DataHousekeepingJob dataHousekeepingJob;
    @Autowired private WaitlistService waitlistService;
    @Autowired private RefreshTokenRepository refreshTokenRepository;
    @Autowired private IdempotencyRecordRepository idempotencyRecordRepository;
    @Autowired private PushSubscriptionRepository pushSubscriptionRepository;
    @Autowired private ReservationWaitlistRepository waitlistRepository;
    @Autowired private OrderRepository orderRepository;
    @Autowired private AuditLogRepository auditLogRepository;
    @Autowired private JdbcTemplate jdbc;

    @Test
    void refreshTokensSweepDeletesExpiredAndOldRevokedWhileKeepingActiveAndRecentRevoked() {
        BranchEntity branch = createBranch(10);
        StaffEntity staff = createStaff(StaffRole.CASHIER, branch);
        LocalDateTime now = LocalDateTime.now();

        RefreshTokenEntity active = refreshTokenRepository.saveAndFlush(RefreshTokenEntity.builder()
            .staffId(staff.getId())
            .tokenHash("hash-active-" + unique())
            .expiresAt(now.plusDays(2))
            .revokedAt(null)
            .build());
        RefreshTokenEntity expired = refreshTokenRepository.saveAndFlush(RefreshTokenEntity.builder()
            .staffId(staff.getId())
            .tokenHash("hash-expired-" + unique())
            .expiresAt(now.minusMinutes(1))
            .revokedAt(null)
            .build());
        RefreshTokenEntity oldRevoked = refreshTokenRepository.saveAndFlush(RefreshTokenEntity.builder()
            .staffId(staff.getId())
            .tokenHash("hash-old-revoked-" + unique())
            .expiresAt(now.plusDays(5))
            .revokedAt(now.minusDays(8))
            .build());
        RefreshTokenEntity recentRevoked = refreshTokenRepository.saveAndFlush(RefreshTokenEntity.builder()
            .staffId(staff.getId())
            .tokenHash("hash-recent-revoked-" + unique())
            .expiresAt(now.plusDays(5))
            .revokedAt(now.minusDays(2))
            .build());

        DataHousekeepingJob.SweepResult result = dataHousekeepingJob.sweepAt(now);

        assertThat(result.tokensDeleted()).isGreaterThanOrEqualTo(2);
        assertThat(refreshTokenRepository.findById(active.getId())).isPresent();
        assertThat(refreshTokenRepository.findById(recentRevoked.getId())).isPresent();
        assertThat(refreshTokenRepository.findById(expired.getId())).isEmpty();
        assertThat(refreshTokenRepository.findById(oldRevoked.getId())).isEmpty();
    }

    @Test
    void idempotencySweepDeletesRecordsOlderThanRetentionAndPreservesRecentReplays() {
        BranchEntity branch = createBranch(10);
        StaffEntity staff = createStaff(StaffRole.CASHIER, branch);
        LocalDateTime now = LocalDateTime.now();

        IdempotencyRecordEntity oldRecord = new IdempotencyRecordEntity();
        oldRecord.setScope("PAYMENT");
        oldRecord.setStaffId(staff.getId());
        oldRecord.setIdempotencyKey("old-key-" + unique());
        oldRecord.setRequestHash("hash-old");
        oldRecord.setResponseBody("{\"id\":1}");
        oldRecord.setCreatedAt(now.minusDays(8));
        idempotencyRecordRepository.saveAndFlush(oldRecord);

        IdempotencyRecordEntity recentRecord = new IdempotencyRecordEntity();
        recentRecord.setScope("PAYMENT");
        recentRecord.setStaffId(staff.getId());
        recentRecord.setIdempotencyKey("recent-key-" + unique());
        recentRecord.setRequestHash("hash-recent");
        recentRecord.setResponseBody("{\"id\":2}");
        recentRecord.setCreatedAt(now.minusDays(1));
        idempotencyRecordRepository.saveAndFlush(recentRecord);

        DataHousekeepingJob.SweepResult result = dataHousekeepingJob.sweepAt(now);

        assertThat(result.idempotencyDeleted()).isGreaterThanOrEqualTo(1);
        assertThat(idempotencyRecordRepository.findById(
            new IdempotencyRecordEntity.Key("PAYMENT", staff.getId(), oldRecord.getIdempotencyKey()))).isEmpty();
        assertThat(idempotencyRecordRepository.findById(
            new IdempotencyRecordEntity.Key("PAYMENT", staff.getId(), recentRecord.getIdempotencyKey()))).isPresent();
    }

    @Test
    void pushSubscriptionsClearedImmediatelyOnOrderCloseAndSweptAfter24hForLegacyTerminalOrders() throws Exception {
        BranchEntity branch = createBranch(20);
        StaffEntity cashier = createStaff(StaffRole.CASHIER, branch);
        ensureCashSessionOpen(cashier);
        MenuItemEntity dish = createMenuItem("Banh mi " + unique(), 35000);
        dish.setNeedsKitchen(false);
        menuItemRepository.save(dish);

        // 1. Immediate cleanup on order completion
        String body = orderJson(branch, "TAKEAWAY", null, dish(dish, 1));
        String created = mockMvc.perform(post("/orders").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        Integer orderId = JsonPath.read(created, "$.id");

        PushSubscriptionEntity immediateSub = new PushSubscriptionEntity();
        immediateSub.setOrderId(orderId);
        immediateSub.setEndpoint("https://push.example/immediate-" + unique());
        immediateSub.setP256dh("p256dh-key");
        immediateSub.setAuth("auth-key");
        pushSubscriptionRepository.saveAndFlush(immediateSub);
        assertThat(pushSubscriptionRepository.findByOrderId(orderId)).hasSize(1);

        pay(cashier, orderId, 35000).andExpect(status().isCreated());
        mockMvc.perform(put("/orders/" + orderId + "/takeaway/handover").with(as(cashier)))
            .andExpect(status().isOk());

        assertThat(pushSubscriptionRepository.findByOrderId(orderId)).isEmpty();

        // 2. 24-hour safety sweep on residual terminal orders vs fresh/open orders
        LocalDateTime now = LocalDateTime.now();
        OrderEntity oldCompleted = saveOrder(branch.getId(), OrderStatus.COMPLETED, now.minusHours(25));
        OrderEntity recentCompleted = saveOrder(branch.getId(), OrderStatus.COMPLETED, now.minusHours(2));
        OrderEntity openOrder = saveOrder(branch.getId(), OrderStatus.OPEN, null);

        PushSubscriptionEntity oldSub = saveSub(oldCompleted.getId());
        PushSubscriptionEntity recentSub = saveSub(recentCompleted.getId());
        PushSubscriptionEntity openSub = saveSub(openOrder.getId());

        DataHousekeepingJob.SweepResult result = dataHousekeepingJob.sweepAt(now);

        assertThat(result.pushSubscriptionsDeleted()).isGreaterThanOrEqualTo(1);
        assertThat(pushSubscriptionRepository.findById(oldSub.getId())).isEmpty();
        assertThat(pushSubscriptionRepository.findById(recentSub.getId())).isPresent();
        assertThat(pushSubscriptionRepository.findById(openSub.getId())).isPresent();
    }

    @Test
    void waitlistSweepExpiresIdleWaitingAndNotifiedEntriesWhileKeepingRecentlyNotifiedAndFreshEntries() {
        BranchEntity branch = createBranch(10);
        StaffEntity manager = createStaff(StaffRole.BRANCH_MANAGER, branch);
        LocalDateTime now = LocalDateTime.now();

        ReservationWaitlistEntity staleWaiting = waitlistRepository.saveAndFlush(ReservationWaitlistEntity.builder()
            .branchId(branch.getId())
            .guestName("Stale Waiting")
            .guestPhone("0901000001")
            .guestCount(2)
            .status(WaitlistStatus.WAITING)
            .createdBy(manager.getId())
            .createdAt(now.minusMinutes(250))
            .build());
        ReservationWaitlistEntity staleNotified = waitlistRepository.saveAndFlush(ReservationWaitlistEntity.builder()
            .branchId(branch.getId())
            .guestName("Stale Notified")
            .guestPhone("0901000002")
            .guestCount(3)
            .status(WaitlistStatus.NOTIFIED)
            .createdBy(manager.getId())
            .createdAt(now.minusMinutes(300))
            .notifiedAt(now.minusMinutes(250))
            .build());
        ReservationWaitlistEntity recentlyNotified = waitlistRepository.saveAndFlush(ReservationWaitlistEntity.builder()
            .branchId(branch.getId())
            .guestName("Recently Notified")
            .guestPhone("0901000003")
            .guestCount(4)
            .status(WaitlistStatus.NOTIFIED)
            .createdBy(manager.getId())
            .createdAt(now.minusMinutes(260))
            .notifiedAt(now.minusMinutes(10))
            .build());
        ReservationWaitlistEntity freshWaiting = waitlistRepository.saveAndFlush(ReservationWaitlistEntity.builder()
            .branchId(branch.getId())
            .guestName("Fresh Waiting")
            .guestPhone("0901000004")
            .guestCount(2)
            .status(WaitlistStatus.WAITING)
            .createdBy(manager.getId())
            .createdAt(now.minusMinutes(30))
            .build());

        int expired = waitlistService.expireStale(240);

        assertThat(expired).isGreaterThanOrEqualTo(2);
        assertThat(waitlistRepository.findById(staleWaiting.getId()).orElseThrow().getStatus()).isEqualTo(WaitlistStatus.EXPIRED);
        assertThat(waitlistRepository.findById(staleNotified.getId()).orElseThrow().getStatus()).isEqualTo(WaitlistStatus.EXPIRED);
        assertThat(waitlistRepository.findById(recentlyNotified.getId()).orElseThrow().getStatus()).isEqualTo(WaitlistStatus.NOTIFIED);
        assertThat(waitlistRepository.findById(freshWaiting.getId()).orElseThrow().getStatus()).isEqualTo(WaitlistStatus.WAITING);

        assertThat(auditLogRepository.search(branch.getId(), "WAITLIST_EXPIRED", "WAITLIST", null, null, Pageable.unpaged()).getContent())
            .anyMatch(l -> staleWaiting.getId().equals(l.getEntityId()));
    }

    private OrderEntity saveOrder(Integer branchId, OrderStatus status, LocalDateTime closedAt) {
        LocalDateTime openedAt = closedAt != null ? closedAt.minusMinutes(20) : LocalDateTime.now().minusHours(48);
        OrderEntity order = OrderEntity.builder()
            .code("HK-" + unique())
            .branchId(branchId)
            .type(OrderType.TAKEAWAY)
            .status(status)
            .subtotal(BigDecimal.ZERO)
            .discountAmount(BigDecimal.ZERO)
            .vatAmount(BigDecimal.ZERO)
            .totalAmount(BigDecimal.ZERO)
            .pointsUsed(0)
            .openedAt(openedAt)
            .closedAt(closedAt)
            .build();
        OrderEntity saved = orderRepository.saveAndFlush(order);
        if (closedAt != null) {
            jdbc.update("UPDATE orders SET updated_at = ? WHERE id = ?", closedAt, saved.getId());
        }
        return saved;
    }

    private PushSubscriptionEntity saveSub(Integer orderId) {
        PushSubscriptionEntity sub = new PushSubscriptionEntity();
        sub.setOrderId(orderId);
        sub.setEndpoint("https://push.example/" + unique());
        sub.setP256dh("p256dh");
        sub.setAuth("auth");
        return pushSubscriptionRepository.saveAndFlush(sub);
    }
}
