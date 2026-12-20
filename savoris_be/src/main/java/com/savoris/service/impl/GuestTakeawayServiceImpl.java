package com.savoris.service.impl;

import com.savoris.constant.BranchStatus;
import com.savoris.constant.OrderStatus;
import com.savoris.constant.PaymentMethod;
import com.savoris.constant.PaymentStatus;
import com.savoris.constant.TakeawayStage;
import com.savoris.dto.request.WebTakeawayRequest;
import com.savoris.dto.response.BranchLoadResponse;
import com.savoris.dto.response.BranchPublicMenuResponse;
import com.savoris.dto.response.PublicBranchResponse;
import com.savoris.dto.response.WebTakeawayResponse;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.OrderEntity;
import com.savoris.entity.OrderItemEntity;
import com.savoris.entity.PushSubscriptionEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.notification.TakeawayNotifier;
import com.savoris.notification.WebPushSender;
import com.savoris.payment.Sepay;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.MenuCategoryRepository;
import com.savoris.repository.MenuItemRepository;
import com.savoris.repository.OrderItemRepository;
import com.savoris.repository.OrderRepository;
import com.savoris.repository.PaymentRepository;
import com.savoris.repository.PushSubscriptionRepository;
import com.savoris.service.BranchMenuService;
import com.savoris.service.BranchScheduleService;
import com.savoris.service.GuestTakeawayService;
import com.savoris.service.KitchenService;
import com.savoris.service.LoyaltyService;
import com.savoris.service.OrderService;
import com.savoris.service.SettingService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.net.URI;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

/**
 * Takeaway ordered from the website. The tracking token is the guest's secret key to their order.
 */
@Service
@RequiredArgsConstructor
public class GuestTakeawayServiceImpl implements GuestTakeawayService {

    private final BranchRepository branchRepository;
    private final MenuCategoryRepository menuCategoryRepository;
    private final OrderRepository orderRepository;
    private final OrderItemRepository orderItemRepository;
    private final MenuItemRepository menuItemRepository;
    private final PaymentRepository paymentRepository;
    private final BranchMenuService branchMenuService;
    private final BranchScheduleService branchScheduleService;
    private final KitchenService kitchenService;
    private final OrderService orderService;
    private final SettingService settingService;
    private final LoyaltyService loyaltyService;
    private final Sepay sepay;
    private final PushSubscriptionRepository pushSubscriptionRepository;
    private final TakeawayNotifier takeawayNotifier;
    private final WebPushSender webPushSender;

    @org.springframework.beans.factory.annotation.Value("${savoris.takeaway.payment-timeout-minutes:15}")
    private int paymentTimeoutMinutes;

    @org.springframework.beans.factory.annotation.Value("${savoris.takeaway.auto-complete-minutes:120}")
    private int autoCompleteMinutes;

    private static final List<String> PUSH_HOSTS = List.of(
        "fcm.googleapis.com", "updates.push.services.mozilla.com", "push.services.mozilla.com",
        "notify.windows.com", "push.apple.com");

    @Override
    @Transactional(readOnly = true)
    public List<PublicBranchResponse> getBranches() {
        List<BranchEntity> branches = branchRepository.findAll().stream()
            .filter(b -> b.getStatus() == BranchStatus.ACTIVE)
            .sorted(Comparator.comparing(BranchEntity::getCode))
            .toList();
        Map<Integer, BranchLoadResponse> loads = kitchenService.computeLoadOfBranches(branches);
        return branches.stream()
            .map(b -> {
                BranchLoadResponse load = loads.get(b.getId());
                boolean transferReady = settingService.transferAvailable(b.getId());
                boolean accepting = Boolean.TRUE.equals(b.getTakeawayEnabled()) && transferReady && load != null && load.isAcceptingTakeaway();
                return new PublicBranchResponse(b.getId(), b.getCode(), b.getName(), b.getAddress(),
                    accepting, load != null ? load.getEstimatedWaitMinutes() : null,
                    transferReady,
                    b.getCity(), b.getLatitude(), b.getLongitude(),
                    Boolean.TRUE.equals(b.getOnlineBookingEnabled()),
                    b.getReservationSlotMinutes(),
                    branchScheduleService.publicHours(b.getId()),
                    b.getPhone());
            })
            .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public BranchPublicMenuResponse getBranchMenu(Integer branchId) {
        BranchEntity branch = branchRepository.findById(branchId)
            .filter(b -> b.getStatus() == BranchStatus.ACTIVE)
            .orElseThrow(() -> new AppException(ErrorCode.BRANCH_NOT_FOUND));
        return new BranchPublicMenuResponse(branch.getCode(), branch.getName(), branch.getAddress(),
            settingService.getVatPercent(),
            menuCategoryRepository.findByIsActiveTrueOrderBySortOrderAscNameAsc().stream()
                .map(c -> new BranchPublicMenuResponse.Category(c.getId(), c.getName()))
                .toList(),
            branchMenuService.getPublicMenu(branch.getId()));
    }

    @Override
    @Transactional(readOnly = true)
    public EstimateResponse estimatePickup(Integer branchId, List<EstimateItem> items) {
        BranchEntity branch = branchRepository.findById(branchId)
            .filter(b -> b.getStatus() == BranchStatus.ACTIVE)
            .orElseThrow(() -> new AppException(ErrorCode.BRANCH_NOT_FOUND));
        if (!Boolean.TRUE.equals(branch.getTakeawayEnabled())) {
            return new EstimateResponse(0, null, null, false, "Chi nhánh tạm không nhận đơn mang về trực tuyến.");
        }
        if (!settingService.transferAvailable(branch.getId())) {
            return new EstimateResponse(0, null, null, false,
                "Chi nhánh chưa cấu hình tài khoản chuyển khoản trực tuyến (VietQR), tạm khóa đặt mang về online.");
        }
        BranchLoadResponse load = kitchenService.computeLoad(branch);
        if (!load.isAcceptingTakeaway()) {
            return new EstimateResponse(
                load.getEstimatedWaitMinutes() != null ? load.getEstimatedWaitMinutes() : 45,
                null, null, false, "Bếp chi nhánh đang quá tải, vui lòng thử lại sau."
            );
        }
        int totalQty = items == null ? 0 : items.stream()
            .mapToInt(i -> i.quantity() != null && i.quantity() > 0 ? i.quantity() : 0)
            .sum();
        int queueWait = load.getEstimatedWaitMinutes() != null ? load.getEstimatedWaitMinutes() : 0;
        int minutes = Math.min(90, Math.max(10, 10 + queueWait + Math.min(30, totalQty * 2)));
        LocalDateTime now = LocalDateTime.now().withSecond(0).withNano(0);
        LocalDateTime pickupAt = now.plusMinutes(minutes);

        List<BranchScheduleService.Window> todayWindows = branchScheduleService.windowsOn(branchId, now.toLocalDate());
        String closingTime = todayWindows.isEmpty()
            ? null
            : todayWindows.get(todayWindows.size() - 1).close().toString().substring(0, 5);

        String message = "Dự kiến sẵn sàng sau khoảng " + minutes + " phút sau khi chi nhánh xác nhận đơn.";
        if (!todayWindows.isEmpty()) {
            LocalTime t = pickupAt.toLocalTime();
            boolean inside = todayWindows.stream().anyMatch(w -> !t.isBefore(w.open()) && !t.isAfter(w.close()));
            if (!inside) {
                LocalTime nextOpen = todayWindows.stream()
                    .map(BranchScheduleService.Window::open)
                    .filter(open -> open.isAfter(now.toLocalTime()))
                    .findFirst().orElse(null);
                if (nextOpen != null) {
                    pickupAt = LocalDateTime.of(now.toLocalDate(), nextOpen).plusMinutes(minutes);
                    message = "Ngoài khung giờ mở cửa hiện tại · nhận sớm nhất vào ca kế tiếp ("
                        + BranchScheduleService.describe(todayWindows) + ").";
                } else {
                    LocalDateTime nextDayPickup = findNextOpeningPickup(branchId, now.toLocalDate().plusDays(1), minutes);
                    if (nextDayPickup == null) {
                        return new EstimateResponse(minutes, null, closingTime, false,
                            "Chi nhánh hiện đóng cửa trong 7 ngày tới, vui lòng chọn chi nhánh khác.");
                    }
                    pickupAt = nextDayPickup;
                    List<BranchScheduleService.Window> targetWin = branchScheduleService.windowsOn(branchId, nextDayPickup.toLocalDate());
                    message = "Chi nhánh đã đóng cửa hôm nay · nhận sớm nhất vào ngày " + nextDayPickup.toLocalDate()
                        + " (" + BranchScheduleService.describe(targetWin) + ").";
                }
            }
        } else {
            LocalDateTime nextDayPickup = findNextOpeningPickup(branchId, now.toLocalDate().plusDays(1), minutes);
            if (nextDayPickup == null) {
                return new EstimateResponse(minutes, null, null, false,
                    "Chi nhánh hiện đóng cửa trong 7 ngày tới, vui lòng chọn chi nhánh khác.");
            }
            pickupAt = nextDayPickup;
            List<BranchScheduleService.Window> targetWin = branchScheduleService.windowsOn(branchId, nextDayPickup.toLocalDate());
            message = "Chi nhánh nghỉ hôm nay · nhận sớm nhất vào ngày " + nextDayPickup.toLocalDate()
                + " (" + BranchScheduleService.describe(targetWin) + ").";
        }
        return new EstimateResponse(minutes, pickupAt, closingTime, true, message);
    }

    private LocalDateTime findNextOpeningPickup(Integer branchId, LocalDate startDate, int minutes) {
        for (int offset = 0; offset < 7; offset++) {
            LocalDate day = startDate.plusDays(offset);
            List<BranchScheduleService.Window> windows = branchScheduleService.windowsOn(branchId, day);
            if (!windows.isEmpty()) {
                return LocalDateTime.of(day, windows.get(0).open()).plusMinutes(minutes);
            }
        }
        return null;
    }

    @Override
    public WebTakeawayResponse placeOrder(WebTakeawayRequest request) {
        return placeOrder(request, null, request.idempotencyKey());
    }

    @Override
    public WebTakeawayResponse placeOrder(WebTakeawayRequest request, Integer authenticatedCustomerId, String idempotencyKey) {
        return getOrder(orderService.placeWebTakeaway(request, authenticatedCustomerId, idempotencyKey));
    }

    @Override
    @Transactional(readOnly = true)
    public WebTakeawayResponse getOrder(String token) {
        OrderEntity order = orderRepository.findByPublicToken(token)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Unknown takeaway order"));
        BranchEntity branch = branchRepository.findById(order.getBranchId()).orElseThrow();
        boolean paid = paymentRepository.existsByOrderIdAndStatus(order.getId(), PaymentStatus.PAID);
        boolean transferring = (order.getStatus() == OrderStatus.AWAITING_PAYMENT || order.getStatus() == OrderStatus.OPEN)
            && order.getPayMethod() == PaymentMethod.BANK_TRANSFER && !paid;
        SettingService.BankAccount account = transferring ? settingService.getBankAccount(order.getBranchId()) : null;
        String qr = !transferring ? null
            : account != null ? Sepay.qrUrl(account, order.getTotalAmount(), order.getCode())
            : settingService.getTransferQrUrl(order.getBranchId());
        List<OrderItemEntity> lines = orderItemRepository.findByOrderId(order.getId());
        Map<Integer, String> images = menuItemRepository.imagesOf(lines.stream().map(OrderItemEntity::getMenuItemId).toList());
        List<WebTakeawayResponse.Item> items = lines.stream()
            .map(i -> new WebTakeawayResponse.Item(i.getMenuItemId(), i.getItemName(), i.getQuantity(), i.getAmount(),
                i.getStatus(), i.getNote(), images.get(i.getMenuItemId())))
            .toList();
        TakeawayStage stage = order.getTakeawayStage() != null ? order.getTakeawayStage() : inferStage(order);
        BigDecimal pointsDiscount = order.getPointsUsed() != null && order.getPointsUsed() > 0
            ? loyaltyService.pointValue().multiply(BigDecimal.valueOf(order.getPointsUsed()))
            : BigDecimal.ZERO;
        boolean canCancel = !paid && order.getStatus() == OrderStatus.AWAITING_PAYMENT
            && (stage == TakeawayStage.PENDING) && order.getTransferClaimedAt() == null;
        LocalDateTime paymentExpiresAt = !paid && order.getStatus() == OrderStatus.AWAITING_PAYMENT
            && order.getOpenedAt() != null
            ? order.getOpenedAt().plusMinutes(paymentTimeoutMinutes)
            : null;
        LocalDateTime autoCompleteAt = stage == TakeawayStage.HANDED_OVER
            && order.getHandedOverAt() != null && autoCompleteMinutes > 0
            ? order.getHandedOverAt().plusMinutes(autoCompleteMinutes)
            : null;

        return new WebTakeawayResponse(
            order.getId(),
            order.getBranchId(),
            order.getPublicToken(),
            order.getCode(),
            branch.getName(),
            branch.getAddress(),
            order.getGuestName(),
            order.getPickupAt(),
            order.getStatus(),
            stage,
            order.getPayMethod(),
            paid,
            qr,
            order.getSubtotal(),
            order.getDiscountAmount(),
            order.getPointsUsed(),
            pointsDiscount,
            order.getVatAmount(),
            order.getTotalAmount(),
            order.getNote(),
            order.getOpenedAt(),
            items,
            order.getTransferClaimedAt() != null,
            order.getCancelReason(),
            account,
            account != null && sepay.enabled(),
            canCancel,
            paymentExpiresAt,
            order.getHandedOverAt(),
            order.getCustomerConfirmedAt(),
            autoCompleteAt
        );
    }

    @Override
    public WebTakeawayResponse cancelOrder(String token, String reason) {
        orderService.cancelWebTakeawayByToken(token, reason);
        return getOrder(token);
    }

    @Override
    @Transactional
    public WebTakeawayResponse claimTransfer(String token) {
        OrderEntity found = orderRepository.findByPublicToken(token)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Unknown takeaway order"));
        OrderEntity order = orderRepository.findByIdForUpdate(found.getId())
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Unknown takeaway order"));
        if ((order.getStatus() != OrderStatus.AWAITING_PAYMENT && order.getStatus() != OrderStatus.OPEN)
            || order.getPayMethod() != PaymentMethod.BANK_TRANSFER
            || paymentRepository.existsByOrderIdAndStatus(order.getId(), PaymentStatus.PAID)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Order " + order.getCode() + " is not waiting for a transfer");
        }
        if (order.getTransferClaimedAt() == null) {
            order.setTransferClaimedAt(LocalDateTime.now());
            orderRepository.save(order);
        }
        return getOrder(token);
    }

    @Override
    public WebTakeawayResponse confirmReceived(String token) {
        orderService.confirmWebTakeawayReceivedByToken(token);
        return getOrder(token);
    }

    @Override
    @Transactional
    public void subscribe(String token, String endpoint, String p256dh, String auth) {
        OrderEntity order = orderRepository.findByPublicToken(token)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Unknown takeaway order"));
        if (!isPushService(endpoint)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Not a browser push service");
        }
        PushSubscriptionEntity subscription = pushSubscriptionRepository.findByOrderIdAndEndpoint(order.getId(), endpoint)
            .orElseGet(PushSubscriptionEntity::new);
        subscription.setOrderId(order.getId());
        subscription.setEndpoint(endpoint);
        subscription.setP256dh(p256dh);
        subscription.setAuth(auth);
        pushSubscriptionRepository.save(subscription);
        takeawayNotifier.notifyIfReady(order);
    }

    @Override
    public String pushPublicKey() {
        return webPushSender.publicKey();
    }

    private static TakeawayStage inferStage(OrderEntity order) {
        return switch (order.getStatus()) {
            case AWAITING_PAYMENT -> TakeawayStage.PENDING;
            case OPEN -> TakeawayStage.CONFIRMED;
            case COMPLETED -> TakeawayStage.COMPLETED;
            case CANCELLED -> TakeawayStage.CANCELLED;
        };
    }

    private static boolean isPushService(String endpoint) {
        try {
            URI uri = URI.create(endpoint);
            String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase();
            return "https".equals(uri.getScheme()) && PUSH_HOSTS.stream().anyMatch(h -> host.equals(h) || host.endsWith("." + h));
        } catch (IllegalArgumentException e) {
            return false;
        }
    }
}
