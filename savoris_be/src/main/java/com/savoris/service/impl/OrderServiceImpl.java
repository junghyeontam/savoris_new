package com.savoris.service.impl;

import com.savoris.constant.ApprovalStatus;
import com.savoris.constant.ApprovalType;
import com.savoris.constant.BranchStatus;
import com.savoris.constant.KitchenStation;
import com.savoris.constant.OrderItemStatus;
import com.savoris.constant.OrderStatus;
import com.savoris.constant.OrderType;
import com.savoris.constant.PaymentMethod;
import com.savoris.constant.PaymentStatus;
import com.savoris.constant.TableStatus;
import com.savoris.constant.TakeawayStage;
import com.savoris.dto.request.AddOrderItemsRequest;
import com.savoris.dto.request.CreateOrderRequest;
import com.savoris.dto.request.WebTakeawayRequest;
import com.savoris.dto.response.BranchLoadResponse;
import com.savoris.dto.response.OrderItemResponse;
import com.savoris.dto.response.OrderManagementResponse;
import com.savoris.dto.response.OrderResponse;
import com.savoris.entity.ApprovalRequestEntity;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.BranchMenuItemEntity;
import com.savoris.entity.CustomerEntity;
import com.savoris.entity.DiningTableEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.OrderEntity;
import com.savoris.entity.OrderItemEntity;
import com.savoris.entity.PromotionEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.ApprovalRequestRepository;
import com.savoris.repository.BranchMenuItemRepository;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.CashSessionRepository;
import com.savoris.repository.CustomerRepository;
import com.savoris.repository.DiningTableRepository;
import com.savoris.repository.MenuItemRepository;
import com.savoris.repository.OrderItemRepository;
import com.savoris.repository.OrderRepository;
import com.savoris.repository.PaymentRepository;
import com.savoris.repository.PromotionRepository;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Permission;
import com.savoris.service.ApprovalPolicy;
import com.savoris.service.AuditLogger;
import com.savoris.service.InventoryService;
import com.savoris.service.KitchenService;
import com.savoris.service.LoyaltyService;
import com.savoris.service.OrderCodeGenerator;
import com.savoris.service.OrderService;
import com.savoris.service.PromotionService;
import com.savoris.service.SettingService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class OrderServiceImpl implements OrderService {

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    // Items the kitchen has not handed over yet (used when cancelling/rejecting an order)
    private static final List<OrderItemStatus> UNFINISHED_ITEM_STATUSES =
        List.of(OrderItemStatus.PENDING, OrderItemStatus.COOKING, OrderItemStatus.VOID_REQUESTED, OrderItemStatus.READY);

    // Items still being prepared by kitchen/bar; READY items do not block completing a paid dine-in order
    private static final List<OrderItemStatus> KITCHEN_IN_PROGRESS_STATUSES =
        List.of(OrderItemStatus.PENDING, OrderItemStatus.COOKING, OrderItemStatus.VOID_REQUESTED);

    private final OrderRepository orderRepository;
    private final OrderItemRepository orderItemRepository;
    private final BranchRepository branchRepository;
    private final MenuItemRepository menuItemRepository;
    private final com.savoris.repository.MenuCategoryRepository menuCategoryRepository;
    private final BranchMenuItemRepository branchMenuItemRepository;
    private final BranchAccessGuard branchAccessGuard;
    private final OrderCodeGenerator orderCodeGenerator;
    private final PromotionRepository promotionRepository;
    private final KitchenService kitchenService;
    private final PaymentRepository paymentRepository;
    private final CashSessionRepository cashSessionRepository;
    private final DiningTableRepository diningTableRepository;
    private final CustomerRepository customerRepository;
    private final PromotionService promotionService;
    private final LoyaltyService loyaltyService;
    private final SettingService settingService;
    private final InventoryService inventoryService;
    private final ApprovalRequestRepository approvalRequestRepository;
    private final ApprovalPolicy approvalPolicy;
    private final AuditLogger auditLogger;
    private final com.savoris.service.DiningSessionService diningSessionService;
    private final com.savoris.service.BranchScheduleService branchScheduleService;
    private final com.savoris.notification.TakeawayNotifier takeawayNotifier;
    private final com.savoris.repository.StaffRepository staffRepository;
    private final com.savoris.repository.RefundRepository refundRepository;
    private final com.savoris.live.LiveChangePublisher liveChangePublisher;

    @Override
    @Transactional
    public OrderResponse createOrder(Integer staffId, CreateOrderRequest request) {
        Integer branchId = request.getBranchId();
        boolean dineIn = request.getOrderType() == OrderType.DINE_IN;
        // POS & cashier (ORDER_TAKE for dine-in; ORDER_TAKE / PAYMENT_TAKE for counter takeaway)
        StaffEntity staff = dineIn
            ? branchAccessGuard.check(staffId, branchId, Permission.ORDER_TAKE)
            : branchAccessGuard.checkAny(staffId, branchId, Permission.ORDER_TAKE, Permission.PAYMENT_TAKE);
        // Require an open cash session at this branch before opening any dine-in or counter order
        if (!cashSessionRepository.existsByBranchIdAndClosedAtIsNull(branchId)) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "Vui lòng mở ca thu ngân tại chi nhánh trước khi tạo đơn hàng");
        }
        // Takeaway & delivery lock the branch row so concurrent orders cannot all pass the "kitchen full?" check at once
        BranchEntity branch = (dineIn ? branchRepository.findById(branchId) : branchRepository.findByIdForUpdate(branchId))
            .orElseThrow(() -> new AppException(ErrorCode.BRANCH_NOT_FOUND));
        if (branch.getStatus() != BranchStatus.ACTIVE) {
            throw new AppException(ErrorCode.INVALID_STATE, "Branch " + branch.getCode() + " is not active");
        }
        if (dineIn && request.getTableId() == null) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Dine-in order requires a table");
        }
        if (dineIn) {
            DiningTableEntity table = diningTableRepository.findInBranch(request.getTableId(), branchId)
                .orElseThrow(() -> new AppException(ErrorCode.INVALID_REQUEST,
                    "Table " + request.getTableId() + " does not belong to this branch"));
            if (table.getStatus() == TableStatus.MAINTENANCE) {
                throw new AppException(ErrorCode.INVALID_STATE, "Bàn " + table.getName() + " đang bảo trì");
            }
        }
        if (request.getCustomerId() != null && !customerRepository.existsById(request.getCustomerId())) {
            throw new AppException(ErrorCode.NOT_FOUND, "Customer not found: " + request.getCustomerId());
        }

        // Peak hours: guests already seated are always served, takeaway & delivery wait until the kitchen catches up
        if (!dineIn) {
            checkKitchenAcceptsTakeaway(branch);
        }

        List<OrderItemEntity> items = buildItems(branchId, request.getItems(), request.getOrderType());
        BigDecimal subtotal = items.stream().map(OrderItemEntity::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);

        OrderEntity order = new OrderEntity();
        order.setCode(orderCodeGenerator.next(branchId));
        order.setBranchId(branchId);
        order.setType(request.getOrderType());
        order.setTableId(request.getTableId());
        order.setCustomerId(request.getCustomerId());
        order.setStatus(OrderStatus.OPEN);
        order.setOrderSource("POS");
        if (request.getOrderType() == OrderType.TAKEAWAY) {
            LocalDateTime now = LocalDateTime.now();
            boolean allReadyMade = items.stream().allMatch(i -> !Boolean.TRUE.equals(i.getNeedsKitchen()));
            order.setTakeawayStage(allReadyMade ? TakeawayStage.READY_FOR_PICKUP : TakeawayStage.PREPARING);
            order.setConfirmedBy(staffId);
            order.setConfirmedAt(now);
            if (allReadyMade) {
                order.setReadyForPickupAt(now);
            }
            order.setPickupAt(now.plusMinutes(15).withSecond(0).withNano(0));
        }
        order.setOpenedBy(staffId);
        order.setNote(request.getNotes());
        applyPricing(order, subtotal, request);
        OrderEntity savedOrder = orderRepository.save(order);
        if (savedOrder.getPointsUsed() > 0) {
            loyaltyService.spend(savedOrder.getCustomerId(), savedOrder.getPointsUsed(), savedOrder);
        }

        items.forEach(item -> item.setOrderId(savedOrder.getId()));
        List<OrderItemEntity> savedItems = orderItemRepository.saveAll(items);
        handOutReadyMade(branchId, savedItems, staffId);
        if (dineIn) {
            // The bill joins the party at the table (a walk-in party gets its session now)
            diningSessionService.attach(savedOrder, staffId);
            diningTableRepository.updateStatus(savedOrder.getTableId(), TableStatus.OCCUPIED);
        }

        log.info("Created order {} for branch {}", savedOrder.getCode(), branchId);
        return toResponse(savedOrder, savedItems);
    }

    private void applyPricing(OrderEntity order, BigDecimal subtotal, CreateOrderRequest request) {
        if (request.getPromotionCode() != null && !request.getPromotionCode().isBlank()) {
            PromotionEntity promotion = promotionService.redeem(request.getPromotionCode().trim(), order.getBranchId(), subtotal);
            order.setPromotionId(promotion.getId());
        }
        int points = request.getPointsToUse() != null ? request.getPointsToUse() : 0;
        if (points > 0) {
            if (order.getCustomerId() == null) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Spending points needs a customer");
            }
            BigDecimal discount = order.getPromotionId() != null
                ? promotionService.discountFor(promotionService.get(order.getPromotionId()), subtotal)
                : BigDecimal.ZERO;
            int maxPoints = maxPoints(subtotal.subtract(discount));
            if (points > maxPoints) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "At most " + maxPoints + " points can be spent on this order");
            }
        }
        order.setPointsUsed(points);
        price(order, subtotal);
    }

    // subtotal - promotion - points - manual discount = net, + service charge (DINE_IN) + VAT = what the customer pays
    private void price(OrderEntity order, BigDecimal subtotal) {
        BigDecimal discount = order.getPromotionId() != null
            ? promotionService.discountFor(promotionService.get(order.getPromotionId()), subtotal)
            : BigDecimal.ZERO;
        BigDecimal pointsDiscount = loyaltyService.pointValue().multiply(BigDecimal.valueOf(order.getPointsUsed()));
        BigDecimal afterCodes = subtotal.subtract(discount).subtract(pointsDiscount).max(BigDecimal.ZERO);
        BigDecimal percent = order.getManualDiscountPercent() != null ? order.getManualDiscountPercent() : BigDecimal.ZERO;
        BigDecimal manual = afterCodes.multiply(percent).divide(HUNDRED, 0, RoundingMode.HALF_UP);
        BigDecimal net = afterCodes.subtract(manual);
        BigDecimal scPercent = order.getType() == OrderType.DINE_IN
            ? settingService.getServiceChargePercent() : BigDecimal.ZERO;
        BigDecimal serviceCharge = net.multiply(scPercent).divide(HUNDRED, 0, RoundingMode.HALF_UP);
        BigDecimal taxable = net.add(serviceCharge);
        BigDecimal vat = taxable.multiply(settingService.getVatPercent()).divide(HUNDRED, 0, RoundingMode.HALF_UP);
        order.setSubtotal(subtotal);
        order.setDiscountAmount(discount);
        order.setManualDiscountAmount(manual);
        order.setServiceChargePercent(scPercent);
        order.setServiceChargeAmount(serviceCharge);
        order.setVatAmount(vat);
        order.setTotalAmount(taxable.add(vat));
    }

    private int maxPoints(BigDecimal payable) {
        return payable.max(BigDecimal.ZERO).divide(loyaltyService.pointValue(), 0, RoundingMode.FLOOR).intValue();
    }

    // After dishes were added or removed: the promotion and the points must still fit the new bill
    private void recalculate(OrderEntity order) {
        BigDecimal subtotal = orderItemRepository.findByOrderId(order.getId()).stream()
            .filter(i -> i.getStatus() != OrderItemStatus.CANCELLED)
            .map(OrderItemEntity::getAmount)
            .reduce(BigDecimal.ZERO, BigDecimal::add);

        if (order.getPromotionId() != null
            && (subtotal.signum() <= 0
                || subtotal.compareTo(promotionService.get(order.getPromotionId()).getMinOrderAmount()) < 0)) {
            promotionService.release(order.getPromotionId());
            order.setPromotionId(null);
        }
        BigDecimal discount = order.getPromotionId() != null
            ? promotionService.discountFor(promotionService.get(order.getPromotionId()), subtotal)
            : BigDecimal.ZERO;
        int fits = maxPoints(subtotal.subtract(discount));
        if (order.getPointsUsed() > fits) {
            loyaltyService.giveBack(order, order.getPointsUsed() - fits);
            order.setPointsUsed(fits);
        }
        price(order, subtotal);
        orderRepository.save(order);
    }

    private void checkKitchenAcceptsTakeaway(BranchEntity branch) {
        BranchLoadResponse load = kitchenService.computeLoad(branch);
        if (!load.isAcceptingTakeaway()) {
            String wait = load.getEstimatedWaitMinutes() != null
                ? " Estimated wait: " + load.getEstimatedWaitMinutes() + " minutes."
                : "";
            throw new AppException(ErrorCode.BRANCH_BUSY, ErrorCode.BRANCH_BUSY.getMessage() + "." + wait);
        }
    }

    // Guests order another round on the same bill
    @Override
    @Transactional
    public OrderResponse addItems(Integer staffId, Integer orderId, AddOrderItemsRequest request) {
        OrderEntity order = findOpenOrder(staffId, orderId, Permission.ORDER_TAKE);
        if (paymentRepository.findByOrderId(orderId).isPresent()) {
            throw new AppException(ErrorCode.ALREADY_PAID, "Order " + order.getCode() + " is already paid or refunded: open a new order for more dishes");
        }
        if (order.getType() != OrderType.DINE_IN) {
            checkKitchenAcceptsTakeaway(branchRepository.findByIdForUpdate(order.getBranchId())
                .orElseThrow(() -> new AppException(ErrorCode.BRANCH_NOT_FOUND)));
        }
        List<OrderItemEntity> items = buildItems(order.getBranchId(), request.getItems(), order.getType());
        items.forEach(item -> item.setOrderId(orderId));
        List<OrderItemEntity> savedItems = orderItemRepository.saveAll(items);
        if (order.getType() == OrderType.TAKEAWAY
            && savedItems.stream().anyMatch(i -> Boolean.TRUE.equals(i.getNeedsKitchen()))
            && (order.getTakeawayStage() == TakeawayStage.PACKING
                || order.getTakeawayStage() == TakeawayStage.READY_FOR_PICKUP)) {
            order.setTakeawayStage(TakeawayStage.PREPARING);
            order.setPackedBy(null);
            order.setPackedAt(null);
            order.setReadyForPickupAt(null);
        }
        handOutReadyMade(order.getBranchId(), savedItems, staffId);
        recalculate(order);

        log.info("Added {} dishes to order {}", items.size(), order.getCode());
        return toResponse(order, orderItemRepository.findByOrderId(orderId));
    }

    @Override
    @Transactional
    public String placeWebTakeaway(WebTakeawayRequest request) {
        return placeWebTakeaway(request, null, request.idempotencyKey());
    }

    // Takeaway ordered on the website: priced 100% server-side, idempotent, linked to customer account if authenticated
    @Override
    @Transactional
    public String placeWebTakeaway(WebTakeawayRequest request, Integer authenticatedCustomerId, String idempotencyKey) {
        BranchEntity branch = branchRepository.findByIdForUpdate(request.branchId())
            .orElseThrow(() -> new AppException(ErrorCode.BRANCH_NOT_FOUND));
        String cleanKey = (idempotencyKey != null && !idempotencyKey.isBlank()) ? idempotencyKey.trim() : null;
        if (cleanKey != null) {
            OrderEntity existing = orderRepository.findByBranchIdAndIdempotencyKey(branch.getId(), cleanKey).orElse(null);
            if (existing != null) {
                log.info("Idempotent replay for web takeaway {} (key={})", existing.getCode(), cleanKey);
                return existing.getPublicToken();
            }
        }
        if (branch.getStatus() != BranchStatus.ACTIVE) {
            throw new AppException(ErrorCode.INVALID_STATE, "Chi nhánh " + branch.getCode() + " hiện không hoạt động");
        }
        if (!Boolean.TRUE.equals(branch.getTakeawayEnabled())) {
            throw new AppException(ErrorCode.INVALID_STATE, "Chi nhánh " + branch.getCode() + " tạm không nhận đơn mang về trực tuyến");
        }
        if (request.payMethod() != PaymentMethod.BANK_TRANSFER) {
            throw new AppException(ErrorCode.PAYMENT_METHOD_NOT_SUPPORTED,
                "Đơn mang về trực tuyến chỉ hỗ trợ thanh toán chuyển khoản trước (VietQR)");
        }
        if (!settingService.transferAvailable(branch.getId())) {
            throw new AppException(ErrorCode.PAYMENT_METHOD_NOT_SUPPORTED,
                "Chi nhánh chưa cấu hình tài khoản chuyển khoản trực tuyến (VietQR), tạm khóa đặt mang về online");
        }
        checkKitchenAcceptsTakeaway(branch);

        // Validate pickup time (or calculate earliest pickup time)
        LocalDateTime now = LocalDateTime.now().withSecond(0).withNano(0);
        BranchLoadResponse load = kitchenService.computeLoad(branch);
        int totalQty = request.items().stream().mapToInt(i -> i.getQuantity() != null ? i.getQuantity() : 0).sum();
        int queueWait = load.getEstimatedWaitMinutes() != null ? load.getEstimatedWaitMinutes() : 0;
        int minPrep = Math.min(90, Math.max(10, 10 + queueWait + Math.min(30, totalQty * 2)));
        LocalDateTime pickupAt;
        if (request.pickupAt() != null) {
            pickupAt = request.pickupAt().withSecond(0).withNano(0);
            if (pickupAt.isBefore(now.plusMinutes(5))) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Thời gian nhận món phải sau thời điểm hiện tại ít nhất 5 phút");
            }
            if (pickupAt.isAfter(now.plusDays(7))) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Chỉ hỗ trợ đặt giờ nhận món trong vòng 7 ngày tới");
            }
            List<com.savoris.service.BranchScheduleService.Window> windows = branchScheduleService.windowsOn(branch.getId(), pickupAt.toLocalDate());
            if (windows.isEmpty()) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Chi nhánh không mở cửa vào ngày " + pickupAt.toLocalDate());
            }
            LocalTime t = pickupAt.toLocalTime();
            boolean inside = windows.stream().anyMatch(w -> !t.isBefore(w.open()) && !t.isAfter(w.close()));
            if (!inside) {
                throw new AppException(ErrorCode.INVALID_REQUEST,
                    "Giờ nhận món nằm ngoài giờ mở cửa của chi nhánh (" + com.savoris.service.BranchScheduleService.describe(windows) + ")");
            }
        } else {
            pickupAt = resolveAsapPickupAt(branch.getId(), now, minPrep);
        }

        List<OrderItemEntity> items = buildItems(branch.getId(), request.items(), OrderType.TAKEAWAY);
        BigDecimal subtotal = items.stream().map(OrderItemEntity::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);

        OrderEntity order = new OrderEntity();
        order.setCode(orderCodeGenerator.next(branch.getId()));
        order.setBranchId(branch.getId());
        order.setType(OrderType.TAKEAWAY);
        order.setStatus(OrderStatus.AWAITING_PAYMENT);
        order.setTakeawayStage(TakeawayStage.PENDING);
        order.setOrderSource("WEB_TAKEAWAY");
        order.setPickupAt(pickupAt);
        order.setIdempotencyKey(cleanKey);
        order.setGuestName(request.guestName().trim());
        String phone = com.savoris.constant.PhoneNumbers.normalizeRequired(request.guestPhone());
        order.setGuestPhone(phone);
        Integer linkedCustomerId = authenticatedCustomerId != null
            ? authenticatedCustomerId
            : customerRepository.findByPhone(phone).map(com.savoris.entity.CustomerEntity::getId).orElse(null);
        order.setCustomerId(linkedCustomerId);
        order.setPayMethod(request.payMethod());
        order.setPublicToken(UUID.randomUUID().toString().replace("-", ""));
        order.setNote(request.notes() != null && !request.notes().isBlank() ? request.notes().trim() : null);

        if (request.promotionCode() != null && !request.promotionCode().isBlank()) {
            PromotionEntity promotion = promotionService.redeem(request.promotionCode().trim(), branch.getId(), subtotal);
            order.setPromotionId(promotion.getId());
        }
        int pointsToUse = request.pointsToUse() != null ? request.pointsToUse() : 0;
        if (pointsToUse > 0) {
            if (authenticatedCustomerId == null) {
                throw new AppException(ErrorCode.UNAUTHORIZED, "Cần đăng nhập tài khoản hội viên để sử dụng điểm thưởng");
            }
            BigDecimal promoDiscount = order.getPromotionId() != null
                ? promotionService.discountFor(promotionService.get(order.getPromotionId()), subtotal)
                : BigDecimal.ZERO;
            int maxPts = maxPoints(subtotal.subtract(promoDiscount));
            if (pointsToUse > maxPts) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Chỉ có thể dùng tối đa " + maxPts + " điểm cho đơn này");
            }
        }
        order.setPointsUsed(pointsToUse);
        price(order, subtotal);

        OrderEntity saved = orderRepository.save(order);
        Integer savedOrderId = saved.getId();
        if (saved.getPointsUsed() > 0) {
            loyaltyService.spend(saved.getCustomerId(), saved.getPointsUsed(), saved);
        }
        items.forEach(item -> item.setOrderId(savedOrderId));
        List<OrderItemEntity> savedItems = orderItemRepository.saveAll(items);
        handOutReadyMade(branch.getId(), savedItems, null);

        if (saved.getTotalAmount() != null && saved.getTotalAmount().signum() == 0) {
            com.savoris.entity.PaymentEntity zeroPay = new com.savoris.entity.PaymentEntity();
            zeroPay.setOrderId(saved.getId());
            zeroPay.setMethod(PaymentMethod.BANK_TRANSFER);
            zeroPay.setAmount(BigDecimal.ZERO);
            zeroPay.setStatus(PaymentStatus.PAID);
            paymentRepository.save(zeroPay);
            LocalDateTime paidNow = LocalDateTime.now();
            boolean allReady = savedItems.stream()
                .filter(i -> i.getStatus() != OrderItemStatus.CANCELLED)
                .allMatch(i -> i.getStatus() == OrderItemStatus.READY || i.getStatus() == OrderItemStatus.SERVED);
            saved.setStatus(OrderStatus.OPEN);
            saved.setTakeawayStage(allReady ? TakeawayStage.READY_FOR_PICKUP : TakeawayStage.PREPARING);
            saved.setConfirmedAt(paidNow);
            if (allReady) {
                saved.setReadyForPickupAt(paidNow);
            }
            saved = orderRepository.save(saved);
            orderItemRepository.requeue(saved.getId(), paidNow);
            takeawayNotifier.notifyIfReady(saved);
        }

        auditLogger.log(null, branch.getId(), "WEB_TAKEAWAY_CREATED", "ORDER", saved.getId(), null,
            auditLogger.json(Map.of("code", saved.getCode(), "payMethod", saved.getPayMethod().name(),
                "total", saved.getTotalAmount(), "items", savedItems.size())));
        log.info("Web takeaway {} at branch {} created (pickup {}, pay {})", saved.getCode(), branch.getCode(), pickupAt, request.payMethod());
        return saved.getPublicToken();
    }

    @Override
    @Transactional
    public void cancelWebTakeawayByToken(String token, String reason) {
        OrderEntity ref = orderRepository.findByPublicToken(token)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy đơn mang về"));
        OrderEntity order = orderRepository.findByIdForUpdate(ref.getId()).orElseThrow();
        cancelCustomerOwnedTakeaway(order, reason, "Khách tự hủy đơn mang về");
    }

    @Override
    @Transactional
    public void cancelCustomerTakeaway(Integer customerId, String customerPhone, Integer orderId, String reason) {
        OrderEntity order = orderRepository.findByIdForUpdate(orderId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy đơn hàng"));
        boolean owns = Objects.equals(customerId, order.getCustomerId())
            || (customerPhone != null && !customerPhone.isBlank() && customerPhone.equals(order.getGuestPhone()));
        if (!owns) {
            throw new AppException(ErrorCode.FORBIDDEN, "Bạn không có quyền thao tác đơn hàng này");
        }
        cancelCustomerOwnedTakeaway(order, reason, "Hội viên tự hủy đơn mang về");
    }

    private void cancelCustomerOwnedTakeaway(OrderEntity order, String reason, String defaultReason) {
        if (order.getType() != OrderType.TAKEAWAY) {
            throw new AppException(ErrorCode.INVALID_STATE, "Chỉ hỗ trợ hủy trực tuyến đối với đơn mang về");
        }
        if (paymentRepository.existsByOrderIdAndStatus(order.getId(), PaymentStatus.PAID)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Đơn đã thanh toán, vui lòng liên hệ chi nhánh để được hỗ trợ hoàn tiền");
        }
        if (order.getStatus() != OrderStatus.AWAITING_PAYMENT
            || (order.getTakeawayStage() != null && order.getTakeawayStage() != TakeawayStage.PENDING)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Đơn đã được tiếp nhận hoặc đang chế biến, không thể tự hủy");
        }
        if (order.getTransferClaimedAt() != null) {
            throw new AppException(ErrorCode.INVALID_STATE, "Bạn đã báo chuyển khoản cho đơn này, vui lòng liên hệ quầy để kiểm tra");
        }
        LocalDateTime now = LocalDateTime.now();
        restockIfUnpaid(order);
        orderItemRepository.cancelByOrderId(order.getId(), UNFINISHED_ITEM_STATUSES, now);
        order.setStatus(OrderStatus.CANCELLED);
        order.setTakeawayStage(TakeawayStage.CANCELLED);
        order.setCancelReason(reason != null && !reason.isBlank() ? reason.trim() : defaultReason);
        order.setClosedAt(now);
        orderRepository.save(order);
        takeawayNotifier.clearSubscriptions(order.getId());
        loyaltyService.giveBackSpent(order);
        if (order.getPromotionId() != null) {
            promotionService.release(order.getPromotionId());
        }
        auditLogger.log(null, order.getBranchId(), "TAKEAWAY_CANCELLED_BY_CUSTOMER", "ORDER", order.getId(), null,
            auditLogger.json(Map.of("code", order.getCode(), "reason", order.getCancelReason())));
    }

    @Override
    @Transactional
    public OrderResponse confirmTakeaway(Integer staffId, Integer orderId) {
        OrderEntity order = findOrderForUpdateAny(staffId, orderId,
            new Permission[]{Permission.TAKEAWAY_MANAGE, Permission.ORDER_TAKE, Permission.PAYMENT_TAKE},
            OrderStatus.AWAITING_PAYMENT, OrderStatus.OPEN);
        if (order.getType() != OrderType.TAKEAWAY) {
            throw new AppException(ErrorCode.INVALID_STATE, "Chỉ áp dụng cho đơn mang về");
        }
        if (order.getStatus() == OrderStatus.OPEN && order.getTakeawayStage() != null && order.getTakeawayStage() != TakeawayStage.PENDING) {
            return enrichResponse(order, orderItemRepository.findByOrderId(orderId));
        }
        if (("WEB_TAKEAWAY".equals(order.getOrderSource()) || order.getPayMethod() == PaymentMethod.BANK_TRANSFER)
            && !paymentRepository.existsByOrderIdAndStatus(orderId, PaymentStatus.PAID)) {
            throw new AppException(ErrorCode.ORDER_NOT_PAID,
                "Đơn mang về trực tuyến cần được thu ngân xác nhận đã nhận chuyển khoản trước khi gửi bếp");
        }
        LocalDateTime now = LocalDateTime.now();
        String prevStatus = order.getStatus().name();
        order.setStatus(OrderStatus.OPEN);
        order.setTakeawayStage(TakeawayStage.CONFIRMED);
        order.setConfirmedBy(staffId);
        order.setConfirmedAt(now);
        orderRepository.save(order);
        orderItemRepository.requeue(order.getId(), now);
        takeawayNotifier.notifyIfReady(order);
        auditLogger.log(staffId, order.getBranchId(), "TAKEAWAY_CONFIRMED", "ORDER", orderId,
            auditLogger.json(Map.of("status", prevStatus)),
            auditLogger.json(Map.of("code", order.getCode(), "stage", TakeawayStage.CONFIRMED.name())));
        return enrichResponse(order, orderItemRepository.findByOrderId(orderId));
    }

    @Override
    @Transactional
    public OrderResponse rejectTakeaway(Integer staffId, Integer orderId, String reason) {
        if (reason == null || reason.isBlank()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Vui lòng nhập lý do từ chối đơn");
        }
        OrderEntity order = findOrderForUpdate(staffId, orderId, Permission.TAKEAWAY_MANAGE, OrderStatus.AWAITING_PAYMENT);
        if (order.getType() != OrderType.TAKEAWAY) {
            throw new AppException(ErrorCode.INVALID_STATE, "Chỉ áp dụng từ chối cho đơn mang về đang chờ xác nhận");
        }
        if (paymentRepository.existsByOrderIdAndStatus(orderId, PaymentStatus.PAID)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Đơn đã thanh toán: cần hoàn tiền trước khi hủy");
        }
        LocalDateTime now = LocalDateTime.now();
        if (order.getPayMethod() == PaymentMethod.BANK_TRANSFER && order.getTransferClaimedAt() != null) {
            order.setRefundDueAt(now);
        }
        restockIfUnpaid(order, staffId);
        orderItemRepository.cancelByOrderId(orderId, UNFINISHED_ITEM_STATUSES, now);
        order.setStatus(OrderStatus.CANCELLED);
        order.setTakeawayStage(TakeawayStage.REJECTED);
        order.setCancelReason("Từ chối: " + reason.trim());
        order.setClosedBy(staffId);
        order.setClosedAt(now);
        orderRepository.save(order);
        takeawayNotifier.clearSubscriptions(order.getId());
        loyaltyService.giveBackSpent(order);
        if (order.getPromotionId() != null) {
            promotionService.release(order.getPromotionId());
        }
        auditLogger.log(staffId, order.getBranchId(), "TAKEAWAY_REJECTED", "ORDER", orderId, null,
            auditLogger.json(Map.of("code", order.getCode(), "reason", reason.trim())));
        return enrichResponse(order, orderItemRepository.findByOrderId(orderId));
    }

    @Override
    @Transactional
    public OrderResponse packTakeaway(Integer staffId, Integer orderId) {
        OrderEntity order = findOrderForUpdateAny(staffId, orderId,
            new Permission[]{Permission.TAKEAWAY_MANAGE, Permission.SERVE, Permission.PAYMENT_TAKE},
            OrderStatus.OPEN);
        if (order.getType() != OrderType.TAKEAWAY) {
            throw new AppException(ErrorCode.INVALID_STATE, "Chỉ áp dụng đóng gói cho đơn mang về");
        }
        if (order.getTakeawayStage() == TakeawayStage.READY_FOR_PICKUP || order.getTakeawayStage() == TakeawayStage.COMPLETED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Đơn " + order.getCode() + " đã qua bước đóng gói");
        }
        List<OrderItemEntity> items = orderItemRepository.findByOrderId(orderId);
        if (order.getTakeawayStage() == TakeawayStage.READY_FOR_PICKUP) {
            return enrichResponse(order, items);
        }
        requireAllDishesPrepared(order, items);
        LocalDateTime now = LocalDateTime.now();
        String prev = order.getTakeawayStage() != null ? order.getTakeawayStage().name() : "";
        order.setTakeawayStage(TakeawayStage.PACKING);
        order.setPackedBy(staffId);
        order.setPackedAt(now);
        orderRepository.save(order);
        auditLogger.log(staffId, order.getBranchId(), "TAKEAWAY_PACKING", "ORDER", orderId,
            auditLogger.json(Map.of("stage", prev)),
            auditLogger.json(Map.of("code", order.getCode(), "stage", TakeawayStage.PACKING.name())));
        return enrichResponse(order, items);
    }

    @Override
    @Transactional
    public OrderResponse markTakeawayReadyForPickup(Integer staffId, Integer orderId) {
        OrderEntity order = findOrderForUpdateAny(staffId, orderId,
            new Permission[]{Permission.TAKEAWAY_MANAGE, Permission.SERVE, Permission.PAYMENT_TAKE},
            OrderStatus.OPEN);
        if (order.getType() != OrderType.TAKEAWAY) {
            throw new AppException(ErrorCode.INVALID_STATE, "Chỉ áp dụng cho đơn mang về");
        }
        List<OrderItemEntity> items = orderItemRepository.findByOrderId(orderId);
        if (order.getTakeawayStage() == TakeawayStage.READY_FOR_PICKUP) {
            return enrichResponse(order, items);
        }
        requireAllDishesPrepared(order, items);
        LocalDateTime now = LocalDateTime.now();
        String prev = order.getTakeawayStage() != null ? order.getTakeawayStage().name() : "";
        if (order.getPackedAt() == null) {
            order.setPackedBy(staffId);
            order.setPackedAt(now);
        }
        order.setTakeawayStage(TakeawayStage.READY_FOR_PICKUP);
        order.setReadyForPickupAt(now);
        orderRepository.save(order);
        takeawayNotifier.notifyIfReady(order);
        auditLogger.log(staffId, order.getBranchId(), "TAKEAWAY_READY_FOR_PICKUP", "ORDER", orderId,
            auditLogger.json(Map.of("stage", prev)),
            auditLogger.json(Map.of("code", order.getCode(), "stage", TakeawayStage.READY_FOR_PICKUP.name())));
        return enrichResponse(order, items);
    }

    @Override
    @Transactional
    public OrderResponse dispatchTakeaway(Integer staffId, Integer orderId) {
        OrderEntity order = findOrderForUpdateAny(staffId, orderId,
            new Permission[]{Permission.TAKEAWAY_MANAGE, Permission.SERVE, Permission.PAYMENT_TAKE},
            OrderStatus.OPEN);
        if (order.getType() != OrderType.TAKEAWAY) {
            throw new AppException(ErrorCode.INVALID_STATE, "Chỉ áp dụng bàn giao cho đơn mang về");
        }
        List<OrderItemEntity> items = orderItemRepository.findByOrderId(orderId);
        if (order.getTakeawayStage() == TakeawayStage.HANDED_OVER) {
            return enrichResponse(order, items);
        }
        requireAllDishesPrepared(order, items);
        if (!paymentRepository.existsByOrderIdAndStatus(orderId, PaymentStatus.PAID)) {
            throw new AppException(ErrorCode.ORDER_NOT_PAID, "Đơn chưa thanh toán: thu ngân cần thu tiền trước khi bàn giao");
        }
        LocalDateTime now = LocalDateTime.now();
        for (OrderItemEntity item : items) {
            if (item.getStatus() == OrderItemStatus.READY) {
                item.setStatus(OrderItemStatus.SERVED);
                item.setServedBy(staffId);
                item.setUpdatedAt(now);
            }
        }
        orderItemRepository.saveAll(items);
        if (order.getPackedAt() == null) {
            order.setPackedBy(staffId);
            order.setPackedAt(now);
        }
        if (order.getReadyForPickupAt() == null) {
            order.setReadyForPickupAt(now);
        }
        order.setTakeawayStage(TakeawayStage.HANDED_OVER);
        order.setHandedOverBy(staffId);
        order.setHandedOverAt(now);
        orderRepository.save(order);
        auditLogger.log(staffId, order.getBranchId(), "TAKEAWAY_HANDED_OVER", "ORDER", orderId, null,
            auditLogger.json(Map.of("code", order.getCode(), "stage", TakeawayStage.HANDED_OVER.name())));
        return enrichResponse(order, items);
    }

    @Override
    @Transactional
    public OrderResponse handoverTakeaway(Integer staffId, Integer orderId) {
        OrderEntity order = findOrderForUpdateAny(staffId, orderId,
            new Permission[]{Permission.TAKEAWAY_MANAGE, Permission.SERVE, Permission.PAYMENT_TAKE},
            OrderStatus.OPEN);
        if (order.getType() != OrderType.TAKEAWAY) {
            throw new AppException(ErrorCode.INVALID_STATE, "Chỉ áp dụng bàn giao cho đơn mang về");
        }
        if ("WEB_TAKEAWAY".equals(order.getOrderSource()) || order.getTakeawayStage() == TakeawayStage.HANDED_OVER) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "Đơn mang về đặt trực tuyến cần khách hàng xác nhận đã nhận hàng hoặc hệ thống tự hoàn tất sau 2 giờ");
        }
        List<OrderItemEntity> items = orderItemRepository.findByOrderId(orderId);
        requireAllDishesPrepared(order, items);
        if (!paymentRepository.existsByOrderIdAndStatus(orderId, PaymentStatus.PAID)) {
            throw new AppException(ErrorCode.ORDER_NOT_PAID, "Đơn chưa thanh toán: thu ngân cần thu tiền trước khi bàn giao hoàn tất");
        }
        LocalDateTime now = LocalDateTime.now();
        for (OrderItemEntity item : items) {
            if (item.getStatus() == OrderItemStatus.READY) {
                item.setStatus(OrderItemStatus.SERVED);
                item.setServedBy(staffId);
                item.setUpdatedAt(now);
            }
        }
        orderItemRepository.saveAll(items);
        if (order.getPackedAt() == null) {
            order.setPackedBy(staffId);
            order.setPackedAt(now);
        }
        if (order.getReadyForPickupAt() == null) {
            order.setReadyForPickupAt(now);
        }
        if (order.getHandedOverAt() == null) {
            order.setHandedOverBy(staffId);
            order.setHandedOverAt(now);
        }
        order.setStatus(OrderStatus.COMPLETED);
        order.setTakeawayStage(TakeawayStage.COMPLETED);
        order.setClosedBy(staffId);
        order.setClosedAt(now);
        linkCustomerByPhoneIfMissing(order);
        orderRepository.save(order);
        takeawayNotifier.clearSubscriptions(order.getId());
        loyaltyService.earn(order);
        auditLogger.log(staffId, order.getBranchId(), "TAKEAWAY_HANDOVER_COMPLETED", "ORDER", orderId, null,
            auditLogger.json(Map.of("code", order.getCode(), "total", order.getTotalAmount())));
        return enrichResponse(order, items);
    }

    private void requireAllDishesPrepared(OrderEntity order, List<OrderItemEntity> items) {
        List<OrderItemEntity> active = items.stream().filter(i -> i.getStatus() != OrderItemStatus.CANCELLED).toList();
        if (active.isEmpty()) {
            throw new AppException(ErrorCode.INVALID_STATE, "Đơn " + order.getCode() + " không còn món hợp lệ");
        }
        boolean hasUnfinished = active.stream().anyMatch(i ->
            i.getStatus() == OrderItemStatus.PENDING
                || i.getStatus() == OrderItemStatus.COOKING
                || i.getStatus() == OrderItemStatus.VOID_REQUESTED);
        if (hasUnfinished) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "Đơn " + order.getCode() + " vẫn còn món đang chờ hoặc đang chế biến trong bếp/bar");
        }
    }

    @Override
    @Transactional(readOnly = true)
    public OrderManagementResponse getManagedOrders(Integer staffId, Integer branchId, OrderType orderType, OrderStatus status,
                                                    TakeawayStage takeawayStage, Boolean paid, String paymentStatus,
                                                    String search, LocalDate from, LocalDate to) {
        Integer scope = branchAccessGuard.scopeAny(staffId, branchId,
            Permission.ORDER_VIEW, Permission.TAKEAWAY_VIEW);
        boolean canSeeAllOrders = scope != null
            ? branchAccessGuard.hasAtBranch(staffId, scope, Permission.ORDER_VIEW)
            : branchAccessGuard.hasGlobal(staffId, Permission.ORDER_VIEW);
        boolean canSeePrice = scope != null
            ? branchAccessGuard.hasAtBranch(staffId, scope, Permission.PRICE_VIEW)
            : branchAccessGuard.hasGlobal(staffId, Permission.PRICE_VIEW);
        boolean canSeeCustomerPii = scope != null
            ? branchAccessGuard.hasAtBranch(staffId, scope, Permission.CUSTOMER_MANAGE)
                || branchAccessGuard.hasAtBranch(staffId, scope, Permission.ORDER_VIEW)
                || branchAccessGuard.hasAtBranch(staffId, scope, Permission.TAKEAWAY_MANAGE)
            : branchAccessGuard.hasGlobal(staffId, Permission.ORDER_VIEW);

        // Roles without full ORDER_VIEW are limited to TAKEAWAY in unified order management
        OrderType effectiveType = canSeeAllOrders ? orderType : OrderType.TAKEAWAY;
        LocalDate startDate = from != null ? from : LocalDate.now().minusDays(6);
        LocalDate endDate = to != null ? to : LocalDate.now();
        if (startDate.isAfter(endDate)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Ngày bắt đầu không được lớn hơn ngày kết thúc");
        }
        List<OrderEntity> raw = orderRepository.findManagedOrders(
            scope, canSeeAllOrders ? null : OrderType.TAKEAWAY, null, startDate.atStartOfDay(), endDate.plusDays(1).atStartOfDay());

        List<OrderResponse> enriched = toResponses(raw);
        if (!canSeeCustomerPii) {
            enriched.forEach(r -> r.setGuestPhone(maskPhone(r.getGuestPhone())));
        }

        // Compute KPI summary over the date/scope window (before optional type/status/search/stage/paid filter)
        List<OrderResponse> takeawayPool = enriched.stream().filter(o -> o.getOrderType() == OrderType.TAKEAWAY).toList();
        long twPending = takeawayPool.stream().filter(o -> o.getStatus() == OrderStatus.AWAITING_PAYMENT || o.getTakeawayStage() == TakeawayStage.PENDING).count();
        long twInProgress = takeawayPool.stream().filter(o -> o.getStatus() == OrderStatus.OPEN
            && o.getTakeawayStage() != TakeawayStage.READY_FOR_PICKUP
            && o.getTakeawayStage() != TakeawayStage.HANDED_OVER).count();
        long twReady = takeawayPool.stream().filter(o -> o.getStatus() == OrderStatus.OPEN
            && (o.getTakeawayStage() == TakeawayStage.READY_FOR_PICKUP
                || o.getTakeawayStage() == TakeawayStage.HANDED_OVER)).count();
        long twCompleted = takeawayPool.stream().filter(o -> o.getStatus() == OrderStatus.COMPLETED).count();
        long twCancelled = takeawayPool.stream().filter(o -> o.getStatus() == OrderStatus.CANCELLED).count();
        BigDecimal twRevenue = canSeePrice
            ? takeawayPool.stream()
                .filter(o -> o.isPaid() || "REFUNDED".equals(o.getPaymentStatus()))
                .map(o -> {
                    BigDecimal paidAmt = o.getPaidAmount() != null ? o.getPaidAmount() : BigDecimal.ZERO;
                    BigDecimal refAmt = o.getRefundedAmount() != null ? o.getRefundedAmount() : BigDecimal.ZERO;
                    return paidAmt.subtract(refAmt).max(BigDecimal.ZERO);
                })
                .reduce(BigDecimal.ZERO, BigDecimal::add)
            : null;

        String q = search != null && !search.isBlank() ? search.trim().toLowerCase() : null;
        String payFilter = paymentStatus != null && !paymentStatus.isBlank() ? paymentStatus.trim().toUpperCase() : null;
        List<OrderResponse> filtered = enriched.stream()
            .filter(o -> effectiveType == null || o.getOrderType() == effectiveType)
            .filter(o -> status == null || o.getStatus() == status)
            .filter(o -> takeawayStage == null || o.getTakeawayStage() == takeawayStage)
            .filter(o -> paid == null || (Boolean.TRUE.equals(paid) ? o.isPaid() : "UNPAID".equals(o.getPaymentStatus())))
            .filter(o -> payFilter == null || switch (payFilter) {
                case "PAID" -> o.isPaid();
                case "REFUNDED" -> "REFUNDED".equals(o.getPaymentStatus())
                    || (o.getRefundedAmount() != null && o.getRefundedAmount().signum() > 0);
                default -> payFilter.equals(o.getPaymentStatus());
            })
            .filter(o -> q == null
                || (o.getCode() != null && o.getCode().toLowerCase().contains(q))
                || (o.getGuestName() != null && o.getGuestName().toLowerCase().contains(q))
                || (o.getGuestPhone() != null && o.getGuestPhone().toLowerCase().contains(q)))
            .toList();

        OrderManagementResponse.Summary summary = new OrderManagementResponse.Summary(
            enriched.size(), takeawayPool.size(), twPending, twInProgress, twReady, twCompleted, twCancelled, twRevenue);
        return new OrderManagementResponse(summary, filtered);
    }

    private static String maskPhone(String phone) {
        if (phone == null || phone.length() < 6) {
            return phone;
        }
        return phone.substring(0, 3) + "****" + phone.substring(phone.length() - 3);
    }

    // Ready-made unserved items (or READY items) cancel directly.
    // Kitchen/bar dishes still awaiting preparation (PENDING / COOKING) send a void request (VOID_REQUESTED)
    // to the kitchen screen so the chef confirms or rejects before money is removed.
    @Override
    @Transactional
    public OrderResponse cancelItem(Integer staffId, Integer orderId, Integer itemId, String reason) {
        OrderEntity order = findOpenOrder(staffId, orderId, Permission.ORDER_TAKE);
        if (paymentRepository.existsByOrderIdAndStatus(orderId, PaymentStatus.PAID)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Order " + order.getCode() + " has been paid: refund it before changing it");
        }
        OrderItemEntity item = findItem(order, itemId);

        OrderItemStatus from = item.getStatus();
        if (from == OrderItemStatus.SERVED || from == OrderItemStatus.CANCELLED) {
            throw new AppException(ErrorCode.INVALID_STATE, item.getItemName() + " is already " + from);
        }
        if (from == OrderItemStatus.VOID_REQUESTED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Món đang chờ bếp xác nhận hủy");
        }
        String cleanReason = reason != null && !reason.isBlank() ? reason.trim() : "Huỷ tại quầy";
        LocalDateTime now = LocalDateTime.now();

        // Kitchen/bar dish not yet marked READY -> send to kitchen for confirm/reject
        if (Boolean.TRUE.equals(item.getNeedsKitchen())
            && (from == OrderItemStatus.PENDING || from == OrderItemStatus.COOKING)) {
            if (orderItemRepository.transition(itemId, from, OrderItemStatus.VOID_REQUESTED, now) == 0) {
                throw new AppException(ErrorCode.INVALID_STATE, item.getItemName() + " vừa được bếp cập nhật, vui lòng thử lại");
            }
            OrderItemEntity requested = orderItemRepository.findById(itemId).orElseThrow();
            requested.setVoidReason(cleanReason);
            requested.setVoidRequestedBy(staffId);
            requested.setVoidDecision(null);
            requested.setVoidRejectReason(null);
            requested.setVoidDecidedBy(null);
            requested.setVoidDecidedAt(null);
            orderItemRepository.save(requested);
            auditLogger.log(staffId, order.getBranchId(), "KITCHEN_VOID_REQUESTED", "ORDER", orderId,
                auditLogger.json(Map.of("item", itemId, "dish", item.getItemName(), "status", from.name())),
                auditLogger.json(Map.of("item", itemId, "status", OrderItemStatus.VOID_REQUESTED.name(), "reason", cleanReason)));
            log.info("Requested kitchen void for {} on order {} ({})", item.getItemName(), order.getCode(), cleanReason);
            return toResponse(order, orderItemRepository.findByOrderId(orderId));
        }

        // Compare-and-set for ready-made or READY items: cancel directly
        if (orderItemRepository.transition(itemId, from, OrderItemStatus.CANCELLED, now) == 0) {
            throw new AppException(ErrorCode.INVALID_STATE, item.getItemName() + " changed in the meantime, try again");
        }
        OrderItemEntity cancelled = orderItemRepository.findById(itemId).orElseThrow();
        cancelled.setCancelReason(cleanReason);
        orderItemRepository.save(cancelled);
        boolean stockWasDeducted = Boolean.FALSE.equals(item.getNeedsKitchen()) || from != OrderItemStatus.PENDING;
        if (stockWasDeducted) {
            inventoryService.restockForDish(order.getBranchId(), cancelled, staffId);
        }
        recalculate(order);
        if (order.getType() == OrderType.TAKEAWAY) {
            takeawayNotifier.notifyIfReady(order);
        }

        auditLogger.log(staffId, order.getBranchId(), "ORDER_ITEM_CANCELLED", "ORDER", orderId,
            auditLogger.json(Map.of("item", itemId, "dish", item.getItemName(), "status", from.name())),
            auditLogger.json(Map.of("item", itemId, "status", OrderItemStatus.CANCELLED.name(), "reason", cleanReason)));
        log.info("Cancelled {} on order {} ({})", item.getItemName(), order.getCode(), cleanReason);
        return toResponse(order, orderItemRepository.findByOrderId(orderId));
    }

    @Override
    @Transactional
    public com.savoris.dto.response.KitchenTicketResponse decideKitchenVoid(Integer staffId, Integer itemId,
                                                                            boolean approve, String rejectReason) {
        OrderItemEntity item = orderItemRepository.findById(itemId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Order item not found: " + itemId));
        OrderEntity order = orderRepository.findByIdForUpdate(item.getOrderId())
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Order not found: " + item.getOrderId()));
        branchAccessGuard.check(staffId, order.getBranchId(), Permission.KITCHEN_WORK);
        if (order.getStatus() != OrderStatus.OPEN) {
            throw new AppException(ErrorCode.INVALID_STATE, "Order " + order.getCode() + " is already " + order.getStatus());
        }
        if (item.getStatus() != OrderItemStatus.VOID_REQUESTED) {
            throw new AppException(ErrorCode.INVALID_STATE, item.getItemName() + " không ở trạng thái chờ bếp xác nhận hủy");
        }
        LocalDateTime now = LocalDateTime.now();
        OrderItemEntity updated;
        if (approve) {
            if (orderItemRepository.transition(itemId, OrderItemStatus.VOID_REQUESTED, OrderItemStatus.CANCELLED, now) == 0) {
                throw new AppException(ErrorCode.INVALID_STATE, item.getItemName() + " đã thay đổi trạng thái");
            }
            updated = orderItemRepository.findById(itemId).orElseThrow();
            updated.setCancelReason(updated.getVoidReason() != null ? updated.getVoidReason() : "Bếp xác nhận hủy");
            updated.setVoidDecision("APPROVED");
            updated.setVoidRejectReason(null);
            updated.setVoidDecidedBy(staffId);
            updated.setVoidDecidedAt(now);
            orderItemRepository.save(updated);
            if (updated.getCookedBy() != null) {
                inventoryService.restockForDish(order.getBranchId(), updated, staffId);
            }
            recalculate(order);
            if (order.getType() == OrderType.TAKEAWAY) {
                takeawayNotifier.notifyIfReady(order);
            }
            auditLogger.log(staffId, order.getBranchId(), "KITCHEN_VOID_APPROVED", "ORDER", order.getId(),
                auditLogger.json(Map.of("item", itemId, "dish", updated.getItemName(), "status", OrderItemStatus.VOID_REQUESTED.name())),
                auditLogger.json(Map.of("item", itemId, "status", OrderItemStatus.CANCELLED.name(), "reason", updated.getCancelReason())));
            log.info("Kitchen approved void for {} on order {}", updated.getItemName(), order.getCode());
        } else {
            if (rejectReason == null || rejectReason.isBlank()) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Vui lòng chọn hoặc nhập lý do từ chối hủy món");
            }
            String cleanReject = rejectReason.trim();
            OrderItemStatus backTo = item.getCookedBy() != null ? OrderItemStatus.COOKING : OrderItemStatus.PENDING;
            if (orderItemRepository.transition(itemId, OrderItemStatus.VOID_REQUESTED, backTo, now) == 0) {
                throw new AppException(ErrorCode.INVALID_STATE, item.getItemName() + " đã thay đổi trạng thái");
            }
            updated = orderItemRepository.findById(itemId).orElseThrow();
            updated.setVoidDecision("REJECTED");
            updated.setVoidRejectReason(cleanReject);
            updated.setVoidDecidedBy(staffId);
            updated.setVoidDecidedAt(now);
            orderItemRepository.save(updated);
            auditLogger.log(staffId, order.getBranchId(), "KITCHEN_VOID_REJECTED", "ORDER", order.getId(),
                auditLogger.json(Map.of("item", itemId, "dish", updated.getItemName(), "status", OrderItemStatus.VOID_REQUESTED.name())),
                auditLogger.json(Map.of("item", itemId, "status", backTo.name(), "rejectReason", cleanReject)));
            log.info("Kitchen rejected void for {} on order {} ({})", updated.getItemName(), order.getCode(), cleanReject);
        }
        com.savoris.dto.response.KitchenTicketResponse ticket = com.savoris.dto.response.KitchenTicketResponse.from(updated, order, now);
        if (order.getTableId() != null) {
            diningTableRepository.findById(order.getTableId()).ifPresent(t -> ticket.setTableName(t.getName()));
        }
        return ticket;
    }

    @Override
    @Transactional
    public OrderResponse requestVoid(Integer staffId, Integer orderId, Integer itemId, String reason) {
        if (reason == null || reason.isBlank()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Hãy ghi lý do hủy món");
        }
        OrderEntity order = findOpenOrder(staffId, orderId, Permission.VOID_REQUEST);
        if (paymentRepository.existsByOrderIdAndStatus(orderId, PaymentStatus.PAID)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Đơn hàng đã thanh toán, vui lòng sử dụng chức năng hoàn tiền");
        }
        OrderItemEntity item = findItem(order, itemId);

        OrderItemStatus from = item.getStatus();
        if (Boolean.FALSE.equals(item.getNeedsKitchen()) && from == OrderItemStatus.READY) {
            throw new AppException(ErrorCode.INVALID_STATE, item.getItemName() + " chưa gửi bếp: hủy trực tiếp");
        }
        if (from == OrderItemStatus.SERVED || from == OrderItemStatus.CANCELLED) {
            throw new AppException(ErrorCode.INVALID_STATE, item.getItemName() + " đã " + from + ", không thể yêu cầu hủy");
        }
        if (from == OrderItemStatus.VOID_REQUESTED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Yêu cầu hủy đã được gửi, đang chờ quản lý duyệt");
        }
        if (orderItemRepository.transition(itemId, from, OrderItemStatus.VOID_REQUESTED, LocalDateTime.now()) == 0) {
            throw new AppException(ErrorCode.INVALID_STATE, item.getItemName() + " đã thay đổi, thử lại");
        }
        OrderItemEntity updated = orderItemRepository.findById(itemId).orElseThrow();
        updated.setVoidReason(reason.trim());
        updated.setVoidRequestedBy(staffId);
        orderItemRepository.save(updated);

        ApprovalRequestEntity request = approvalRequestRepository.save(ApprovalRequestEntity.builder()
            .branchId(order.getBranchId())
            .type(ApprovalType.VOID_ITEM)
            .orderId(orderId)
            .orderItemId(itemId)
            .amount(item.getAmount())
            .reason(reason.trim())
            .itemPreviousStatus(from.name())
            .requestedBy(staffId)
            .requestedAt(LocalDateTime.now())
            .build());
        auditLogger.log(staffId, order.getBranchId(), "APPROVAL_REQUESTED", "APPROVAL", request.getId(), null,
            auditLogger.json(Map.of("type", "VOID_ITEM", "order", order.getCode(), "dish", item.getItemName(),
                "quantity", item.getQuantity())), reason.trim());

        log.info("Void requested for item {} on order {} by staff {}: {}", itemId, order.getCode(), staffId, reason);
        return toResponse(order, orderItemRepository.findByOrderId(orderId));
    }

    @Override
    @Transactional
    public void decideVoid(Integer deciderId, ApprovalRequestEntity request, boolean approved) {
        OrderEntity order = orderRepository.findByIdForUpdate(request.getOrderId())
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Order not found: " + request.getOrderId()));
        if (approved && paymentRepository.existsByOrderIdAndStatus(order.getId(), PaymentStatus.PAID)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Đơn hàng đã thanh toán, vui lòng sử dụng chức năng hoàn tiền");
        }
        OrderItemEntity item = findItem(order, request.getOrderItemId());
        if (item.getStatus() != OrderItemStatus.VOID_REQUESTED) {
            throw new AppException(ErrorCode.INVALID_STATE, item.getItemName() + " is not waiting for a void decision");
        }
        LocalDateTime now = LocalDateTime.now();
        if (approved) {
            if (orderItemRepository.transition(item.getId(), OrderItemStatus.VOID_REQUESTED, OrderItemStatus.CANCELLED, now) == 0) {
                throw new AppException(ErrorCode.INVALID_STATE, "Concurrent update");
            }
            OrderItemEntity cancelled = orderItemRepository.findById(item.getId()).orElseThrow();
            cancelled.setCancelReason("Quản lý duyệt hủy: " + request.getReason());
            orderItemRepository.save(cancelled);
            // Ingredients were only taken once cooking started
            String before = request.getItemPreviousStatus();
            if (!OrderItemStatus.PENDING.name().equals(before)) {
                inventoryService.restockForDish(order.getBranchId(), cancelled, deciderId);
            }
            recalculate(order);
        } else {
            OrderItemStatus back = request.getItemPreviousStatus() != null
                ? OrderItemStatus.valueOf(request.getItemPreviousStatus())
                : OrderItemStatus.PENDING;
            if (orderItemRepository.transition(item.getId(), OrderItemStatus.VOID_REQUESTED, back, now) == 0) {
                throw new AppException(ErrorCode.INVALID_STATE, "Concurrent update");
            }
            liveChangePublisher.branchMenuChanged(order.getBranchId());
        }
        log.info("Void of item {} on order {} {} by staff {}", item.getId(), order.getCode(),
            approved ? "approved" : "rejected", deciderId);
    }

    @Override
    @Transactional
    public OrderResponse applyManualDiscount(Integer staffId, Integer orderId, BigDecimal percent, String reason) {
        OrderEntity order = findOrderForUpdate(staffId, orderId, Permission.DISCOUNT_APPLY,
            OrderStatus.OPEN, OrderStatus.AWAITING_PAYMENT);
        if (paymentRepository.findByOrderId(orderId).isPresent()) {
            throw new AppException(ErrorCode.ALREADY_PAID, "Order " + order.getCode() + " has already been paid");
        }
        if (approvalRequestRepository.existsByOrderIdAndTypeAndStatus(orderId, ApprovalType.DISCOUNT, ApprovalStatus.PENDING)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Đơn đã có yêu cầu giảm giá đang chờ duyệt");
        }
        BigDecimal value = percent.setScale(2, RoundingMode.HALF_UP);
        BranchEntity branch = branchRepository.findById(order.getBranchId()).orElseThrow();
        BigDecimal threshold = approvalPolicy.discountThreshold(branch);

        if (value.compareTo(threshold) > 0) {
            ApprovalRequestEntity request = approvalRequestRepository.save(ApprovalRequestEntity.builder()
                .branchId(order.getBranchId())
                .type(ApprovalType.DISCOUNT)
                .orderId(orderId)
                .discountPercent(value)
                .amount(order.getTotalAmount())
                .reason(reason.trim())
                .requestedBy(staffId)
                .requestedAt(LocalDateTime.now())
                .build());
            auditLogger.log(staffId, order.getBranchId(), "APPROVAL_REQUESTED", "APPROVAL", request.getId(), null,
                auditLogger.json(Map.of("type", "DISCOUNT", "order", order.getCode(), "percent", value,
                    "threshold", threshold)), reason.trim());
            return toResponse(order, orderItemRepository.findByOrderId(orderId));
        }

        BigDecimal before = order.getManualDiscountPercent();
        setManualDiscount(order, value, staffId, reason.trim());
        auditLogger.log(staffId, order.getBranchId(), "DISCOUNT", "ORDER", orderId,
            auditLogger.json(Map.of("percent", before)), auditLogger.json(Map.of("percent", value,
                "amount", order.getManualDiscountAmount())), reason.trim());
        return toResponse(order, orderItemRepository.findByOrderId(orderId));
    }

    @Override
    @Transactional
    public void applyApprovedDiscount(ApprovalRequestEntity request) {
        OrderEntity order = orderRepository.findByIdForUpdate(request.getOrderId())
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Order not found: " + request.getOrderId()));
        if (order.getStatus() != OrderStatus.OPEN && order.getStatus() != OrderStatus.AWAITING_PAYMENT
            || paymentRepository.findByOrderId(order.getId()).isPresent()) {
            throw new AppException(ErrorCode.INVALID_STATE, "Order " + order.getCode() + " is already settled");
        }
        setManualDiscount(order, request.getDiscountPercent(), request.getRequestedBy(), request.getReason());
    }

    private void setManualDiscount(OrderEntity order, BigDecimal percent, Integer staffId, String reason) {
        order.setManualDiscountPercent(percent);
        order.setManualDiscountBy(staffId);
        order.setManualDiscountReason(reason);
        recalculate(order);
    }

    @Override
    @Transactional
    public OrderResponse applyPromotionCode(Integer staffId, Integer orderId, String code) {
        OrderEntity order = findOrderForUpdateAny(staffId, orderId,
            new Permission[]{Permission.DISCOUNT_APPLY, Permission.MENU_MANAGE},
            OrderStatus.OPEN, OrderStatus.AWAITING_PAYMENT);
        if (paymentRepository.findByOrderId(orderId).isPresent()) {
            throw new AppException(ErrorCode.ALREADY_PAID, "Order " + order.getCode() + " has already been paid");
        }
        if (approvalRequestRepository.existsByOrderIdAndTypeAndStatus(orderId, ApprovalType.DISCOUNT, ApprovalStatus.PENDING)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Đơn đã có yêu cầu giảm giá đang chờ duyệt");
        }
        BigDecimal subtotal = orderItemRepository.findByOrderId(orderId).stream()
            .filter(i -> i.getStatus() != OrderItemStatus.CANCELLED)
            .map(OrderItemEntity::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        if (subtotal.signum() <= 0) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Đơn hàng chưa có món hợp lệ để áp dụng mã khuyến mãi");
        }
        String cleanCode = code.trim();
        if (order.getPromotionId() != null) {
            PromotionEntity existing = promotionService.get(order.getPromotionId());
            if (existing.getCode().equalsIgnoreCase(cleanCode)) {
                promotionService.validateStillApplicable(existing, order.getBranchId(), subtotal);
                recalculate(order);
                return toResponse(order, orderItemRepository.findByOrderId(orderId));
            }
        }
        PromotionEntity promotion = promotionService.redeem(cleanCode, order.getBranchId(), subtotal);
        if (order.getPromotionId() != null) {
            promotionService.release(order.getPromotionId());
        }
        order.setPromotionId(promotion.getId());
        recalculate(order);
        auditLogger.log(staffId, order.getBranchId(), "DISCOUNT_CODE", "ORDER", orderId, null,
            auditLogger.json(Map.of("code", cleanCode, "discount", order.getDiscountAmount())));
        return toResponse(order, orderItemRepository.findByOrderId(orderId));
    }

    @Override
    @Transactional
    public OrderResponse removePromotionCode(Integer staffId, Integer orderId) {
        OrderEntity order = findOrderForUpdateAny(staffId, orderId,
            new Permission[]{Permission.DISCOUNT_APPLY, Permission.MENU_MANAGE},
            OrderStatus.OPEN, OrderStatus.AWAITING_PAYMENT);
        if (paymentRepository.findByOrderId(orderId).isPresent()) {
            throw new AppException(ErrorCode.ALREADY_PAID, "Order " + order.getCode() + " has already been paid");
        }
        if (approvalRequestRepository.existsByOrderIdAndTypeAndStatus(orderId, ApprovalType.DISCOUNT, ApprovalStatus.PENDING)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Đơn đã có yêu cầu giảm giá đang chờ duyệt");
        }
        if (order.getPromotionId() != null) {
            Integer oldPromoId = order.getPromotionId();
            BigDecimal oldDiscount = order.getDiscountAmount() != null ? order.getDiscountAmount() : BigDecimal.ZERO;
            String oldCode = promotionRepository.findById(oldPromoId).map(PromotionEntity::getCode).orElse(String.valueOf(oldPromoId));
            promotionService.release(oldPromoId);
            order.setPromotionId(null);
            recalculate(order);
            auditLogger.log(staffId, order.getBranchId(), "DISCOUNT_CODE_REMOVED", "ORDER", orderId,
                auditLogger.json(Map.of("code", oldCode, "discount", oldDiscount)), null);
        }
        return toResponse(order, orderItemRepository.findByOrderId(orderId));
    }

    @Override
    @Transactional
    public OrderResponse applyLoyalty(Integer staffId, Integer orderId, Integer customerId, Integer pointsToUse) {
        OrderEntity order = findOrderForUpdateAny(staffId, orderId,
            new Permission[]{Permission.PAYMENT_TAKE, Permission.ORDER_TAKE, Permission.DISCOUNT_APPLY},
            OrderStatus.OPEN);
        if (paymentRepository.findByOrderId(orderId).isPresent()) {
            throw new AppException(ErrorCode.ALREADY_PAID, "Order " + order.getCode() + " has already been paid");
        }
        if (customerId != null) {
            customerRepository.findById(customerId)
                .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Customer not found: " + customerId));
            if (order.getCustomerId() != null && !order.getCustomerId().equals(customerId)
                && order.getPointsUsed() != null && order.getPointsUsed() > 0) {
                loyaltyService.giveBackSpent(order);
                order.setPointsUsed(0);
            }
            order.setCustomerId(customerId);
        }
        int requested = pointsToUse != null ? pointsToUse : (order.getPointsUsed() != null ? order.getPointsUsed() : 0);
        if (requested < 0) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Số điểm sử dụng không hợp lệ");
        }
        if (requested > 0 && order.getCustomerId() == null) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Cần gắn tài khoản hội viên trước khi đổi điểm");
        }
        List<OrderItemEntity> allItems = orderItemRepository.findByOrderId(orderId);
        BigDecimal subtotal = allItems.stream()
            .filter(i -> i.getStatus() != OrderItemStatus.CANCELLED)
            .map(OrderItemEntity::getAmount)
            .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal promoDiscount = order.getPromotionId() != null
            ? promotionService.discountFor(promotionService.get(order.getPromotionId()), subtotal)
            : BigDecimal.ZERO;
        int maxPts = maxPoints(subtotal.subtract(promoDiscount));
        if (requested > maxPts) {
            throw new AppException(ErrorCode.INVALID_REQUEST,
                "Chỉ có thể dùng tối đa " + maxPts + " điểm cho hóa đơn này");
        }
        int current = order.getPointsUsed() != null ? order.getPointsUsed() : 0;
        if (requested > current) {
            loyaltyService.spend(order.getCustomerId(), requested - current, order);
        } else if (requested < current) {
            loyaltyService.giveBack(order, current - requested);
        }
        order.setPointsUsed(requested);
        price(order, subtotal);
        orderRepository.save(order);
        auditLogger.log(staffId, order.getBranchId(), "LOYALTY_APPLIED", "ORDER", orderId, null,
            auditLogger.json(Map.of(
                "customerId", order.getCustomerId() != null ? order.getCustomerId() : 0,
                "pointsUsed", requested,
                "pointsDiscount", loyaltyService.pointValue().multiply(BigDecimal.valueOf(requested)),
                "totalAmount", order.getTotalAmount())));
        return enrichResponse(order, allItems);
    }

    @Override
    @Transactional
    public OrderResponse moveTable(Integer staffId, Integer orderId, Integer tableId) {
        OrderEntity order = findOpenOrderAny(staffId, orderId, Permission.FLOOR_MANAGE, Permission.ORDER_TAKE);
        if (order.getType() != OrderType.DINE_IN) {
            throw new AppException(ErrorCode.INVALID_STATE, "Only a dine-in order sits at a table");
        }
        Integer from = order.getTableId();
        if (Objects.equals(from, tableId)) {
            return toResponse(order, orderItemRepository.findByOrderId(orderId));
        }
        if (from != null) {
            int firstId = Math.min(from, tableId);
            int secondId = Math.max(from, tableId);
            diningTableRepository.findByIdForUpdate(firstId);
            diningTableRepository.findByIdForUpdate(secondId);
        } else {
            diningTableRepository.findByIdForUpdate(tableId);
        }
        DiningTableEntity target = diningTableRepository.findInBranch(tableId, order.getBranchId())
            .orElseThrow(() -> new AppException(ErrorCode.INVALID_REQUEST, "Table " + tableId + " does not belong to this branch"));
        if (target.getStatus() == TableStatus.MAINTENANCE) {
            throw new AppException(ErrorCode.INVALID_STATE, "Bàn " + target.getName() + " đang bảo trì");
        }
        if (target.getStatus() == TableStatus.OCCUPIED || orderRepository.existsByTableIdAndStatus(tableId, OrderStatus.OPEN)) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "Bàn " + target.getName() + " đang có khách — hãy dùng chức năng Gộp bàn nếu muốn ghép hóa đơn");
        }
        order.setTableId(tableId);
        orderRepository.save(order);
        diningTableRepository.updateStatus(tableId, TableStatus.OCCUPIED);
        diningSessionService.moveOrder(order, from, staffId);
        if (from != null && !orderRepository.existsByTableIdAndStatus(from, OrderStatus.OPEN)) {
            diningTableRepository.updateStatus(from, TableStatus.AVAILABLE);
            diningSessionService.releaseIfDone(from, staffId, "MOVED");
        }
        Map<String, Object> fromTable = new java.util.HashMap<>();
        fromTable.put("tableId", from);
        auditLogger.log(staffId, order.getBranchId(), "ORDER_TABLE_MOVED", "ORDER", orderId,
            auditLogger.json(fromTable), auditLogger.json(Map.of("tableId", tableId)));
        log.info("Order {} moved from table {} to {}", order.getCode(), from, tableId);
        return toResponse(order, orderItemRepository.findByOrderId(orderId));
    }

    // Two tables pushed together: the dishes of this bill join the other one, this bill is closed
    @Override
    @Transactional
    public OrderResponse mergeInto(Integer staffId, Integer orderId, Integer targetOrderId) {
        if (Objects.equals(orderId, targetOrderId)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Cannot merge an order into itself");
        }
        OrderEntity first = findOpenOrderAny(staffId, Math.min(orderId, targetOrderId), Permission.FLOOR_MANAGE, Permission.ORDER_TAKE);
        OrderEntity second = findOpenOrderAny(staffId, Math.max(orderId, targetOrderId), Permission.FLOOR_MANAGE, Permission.ORDER_TAKE);
        OrderEntity source = orderId < targetOrderId ? first : second;
        OrderEntity target = orderId < targetOrderId ? second : first;
        if (!Objects.equals(source.getBranchId(), target.getBranchId())) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Orders belong to different branches");
        }
        if (source.getType() != OrderType.DINE_IN || target.getType() != OrderType.DINE_IN) {
            throw new AppException(ErrorCode.INVALID_STATE, "Chỉ hỗ trợ gộp hai đơn ăn tại bàn (DINE_IN)");
        }
        if (paymentRepository.findByOrderId(orderId).isPresent() || paymentRepository.findByOrderId(targetOrderId).isPresent()) {
            throw new AppException(ErrorCode.ALREADY_PAID, "A paid order cannot be merged");
        }
        if (!approvalRequestRepository.findByOrderIdInAndStatus(List.of(orderId, targetOrderId), ApprovalStatus.PENDING).isEmpty()) {
            throw new AppException(ErrorCode.APPROVAL_REQUIRED, "Một trong hai đơn đang có yêu cầu chờ quản lý duyệt");
        }
        List<OrderItemEntity> moving = orderItemRepository.findByOrderId(orderId);
        List<OrderItemEntity> targetItems = orderItemRepository.findByOrderId(targetOrderId);
        if (moving.stream().anyMatch(i -> i.getStatus() == OrderItemStatus.VOID_REQUESTED)
            || targetItems.stream().anyMatch(i -> i.getStatus() == OrderItemStatus.VOID_REQUESTED)) {
            throw new AppException(ErrorCode.APPROVAL_REQUIRED, "Đơn đang có món chờ duyệt hủy");
        }
        moving.forEach(item -> item.setOrderId(targetOrderId));
        orderItemRepository.saveAll(moving);

        diningSessionService.preserveReservationOnMerge(source, target);

        LocalDateTime now = LocalDateTime.now();
        source.setStatus(OrderStatus.CANCELLED);
        source.setCancelReason("Gộp vào đơn " + target.getCode());
        source.setClosedBy(staffId);
        source.setClosedAt(now);
        if (source.getPromotionId() != null) {
            promotionService.release(source.getPromotionId());
            source.setPromotionId(null);
        }
        loyaltyService.giveBackSpent(source);
        source.setPointsUsed(0);
        price(source, BigDecimal.ZERO);
        orderRepository.save(source);
        recalculate(target);
        Integer freed = source.getTableId();
        if (freed != null && !orderRepository.existsByTableIdAndStatus(freed, OrderStatus.OPEN)) {
            diningTableRepository.updateStatus(freed, TableStatus.AVAILABLE);
            diningSessionService.releaseIfDone(freed, staffId, "MERGED");
        }
        diningSessionService.refreshForOrder(target);
        auditLogger.log(staffId, source.getBranchId(), "ORDER_MERGED", "ORDER", targetOrderId,
            auditLogger.json(Map.of("sourceOrderId", orderId, "sourceCode", source.getCode(), "fromTableId", freed != null ? freed : 0)),
            auditLogger.json(Map.of("targetOrderId", targetOrderId, "targetCode", target.getCode(), "toTableId", target.getTableId() != null ? target.getTableId() : 0)));
        log.info("Order {} merged into {}", source.getCode(), target.getCode());
        return toResponse(target, orderItemRepository.findByOrderId(targetOrderId));
    }

    /**
     * Guests pay separately: the chosen dishes leave this bill for a new one on the same table and dining session.
     * Refused once anything was paid, while an approval is pending, or when the bill carries a promotion code,
     * points or a manual discount (they belong to the whole bill: remove them, split, then apply them per bill).
     * Dishes keep their name and price as ordered; both bills are priced again from their dishes.
     */
    @Override
    @Transactional
    public OrderResponse splitOrder(Integer staffId, Integer orderId, List<Integer> itemIds) {
        OrderEntity source = findOpenOrderAny(staffId, orderId, Permission.FLOOR_MANAGE, Permission.ORDER_TAKE, Permission.PAYMENT_TAKE);
        if (source.getType() != OrderType.DINE_IN) {
            throw new AppException(ErrorCode.INVALID_STATE, "Chỉ hỗ trợ tách hóa đơn ăn tại bàn (DINE_IN)");
        }
        if (itemIds == null || itemIds.isEmpty()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Chọn món cần tách sang hóa đơn mới");
        }
        if (paymentRepository.findByOrderId(orderId).isPresent()) {
            throw new AppException(ErrorCode.ALREADY_PAID, "Hóa đơn đã thanh toán không tách được");
        }
        if (!approvalRequestRepository.findByOrderIdInAndStatus(List.of(orderId), ApprovalStatus.PENDING).isEmpty()) {
            throw new AppException(ErrorCode.APPROVAL_REQUIRED, "Hóa đơn đang có yêu cầu chờ quản lý duyệt");
        }
        if (source.getPromotionId() != null || source.getPointsUsed() > 0
            || (source.getManualDiscountPercent() != null && source.getManualDiscountPercent().signum() > 0)) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "Bỏ mã khuyến mãi / điểm / giảm giá trước khi tách hóa đơn, rồi áp dụng lại cho từng hóa đơn");
        }
        List<OrderItemEntity> all = orderItemRepository.findByOrderId(orderId);
        java.util.Set<Integer> chosen = new java.util.HashSet<>(itemIds);
        List<OrderItemEntity> moving = all.stream().filter(i -> chosen.contains(i.getId())).toList();
        if (moving.size() != chosen.size()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Có món không thuộc hóa đơn " + source.getCode());
        }
        if (moving.stream().anyMatch(i -> i.getStatus() == OrderItemStatus.CANCELLED || i.getStatus() == OrderItemStatus.VOID_REQUESTED)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Không tách món đã hủy hoặc đang chờ duyệt hủy");
        }
        long staying = all.stream().filter(i -> !chosen.contains(i.getId()) && i.getStatus() != OrderItemStatus.CANCELLED).count();
        if (staying == 0) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Phải để lại ít nhất một món ở hóa đơn cũ");
        }

        OrderEntity split = new OrderEntity();
        split.setCode(orderCodeGenerator.next(source.getBranchId()));
        split.setBranchId(source.getBranchId());
        split.setType(source.getType());
        split.setTableId(source.getTableId());
        split.setCustomerId(source.getCustomerId());
        split.setGuestPhone(source.getGuestPhone());
        split.setGuestName(source.getGuestName());
        split.setStatus(OrderStatus.OPEN);
        split.setOpenedBy(source.getOpenedBy());
        split.setDiningSessionId(source.getDiningSessionId());
        split.setReservationId(source.getReservationId());
        split.setNote("Tách từ hóa đơn " + source.getCode());
        price(split, BigDecimal.ZERO);
        OrderEntity saved = orderRepository.save(split);
        moving.forEach(item -> item.setOrderId(saved.getId()));
        orderItemRepository.saveAll(moving);

        recalculate(source);
        recalculate(saved);
        if (source.getTableId() != null) {
            diningTableRepository.updateStatus(source.getTableId(), TableStatus.OCCUPIED);
        }
        diningSessionService.refreshForOrder(source);
        auditLogger.log(staffId, source.getBranchId(), "ORDER_SPLIT", "ORDER", orderId, null,
            auditLogger.json(Map.of("newOrder", saved.getCode(), "items", moving.stream().map(OrderItemEntity::getId).toList())));
        log.info("Order {} split: {} dish line(s) moved to {}", source.getCode(), moving.size(), saved.getCode());
        return toResponse(saved, orderItemRepository.findByOrderId(saved.getId()));
    }

    // Name, price and station always come from the menu, never from the client
    private List<OrderItemEntity> buildItems(Integer branchId, List<CreateOrderRequest.OrderItemRequest> requests, OrderType orderType) {
        List<Integer> menuItemIds = requests.stream().map(CreateOrderRequest.OrderItemRequest::getMenuItemId).distinct().toList();
        Map<Integer, MenuItemEntity> menuItems = menuItemRepository.findAllById(menuItemIds).stream()
            .collect(Collectors.toMap(MenuItemEntity::getId, Function.identity()));
        Set<Integer> categoryIds = menuItems.values().stream().map(MenuItemEntity::getCategoryId).filter(Objects::nonNull).collect(Collectors.toSet());
        Map<Integer, com.savoris.entity.MenuCategoryEntity> categories = categoryIds.isEmpty() ? Map.of()
            : menuCategoryRepository.findAllById(categoryIds).stream()
                .collect(Collectors.toMap(com.savoris.entity.MenuCategoryEntity::getId, Function.identity()));
        Map<Integer, BranchMenuItemEntity> branchOverrides = branchMenuItemRepository
            .findByBranchIdAndMenuItemIdIn(branchId, menuItemIds).stream()
            .collect(Collectors.toMap(BranchMenuItemEntity::getMenuItemId, Function.identity()));

        List<OrderItemEntity> items = new ArrayList<>();
        for (CreateOrderRequest.OrderItemRequest itemReq : requests) {
            MenuItemEntity menuItem = menuItems.get(itemReq.getMenuItemId());
            if (menuItem == null || !Boolean.TRUE.equals(menuItem.getIsActive()) || menuItem.getDeletedAt() != null) {
                throw new AppException(ErrorCode.MENU_ITEM_UNAVAILABLE, "Menu item not available: " + itemReq.getMenuItemId());
            }
            com.savoris.entity.MenuCategoryEntity category = categories.get(menuItem.getCategoryId());
            if (category == null || !Boolean.TRUE.equals(category.getIsActive())) {
                throw new AppException(ErrorCode.MENU_ITEM_UNAVAILABLE, menuItem.getName() + " belongs to an inactive category");
            }
            if (orderType != OrderType.DINE_IN && Boolean.FALSE.equals(menuItem.getTakeawayAvailable())) {
                throw new AppException(ErrorCode.MENU_ITEM_UNAVAILABLE, menuItem.getName() + " chỉ phục vụ tại bàn, không bán mang về");
            }
            // A dish from the chain menu is sold at every branch unless the branch turned it off
            BranchMenuItemEntity override = branchOverrides.get(menuItem.getId());
            if (override != null && !Boolean.TRUE.equals(override.getOffered())) {
                throw new AppException(ErrorCode.MENU_ITEM_UNAVAILABLE, menuItem.getName() + " không được bán tại chi nhánh này");
            }
            if (override != null && !Boolean.TRUE.equals(override.getIsAvailable())) {
                throw new AppException(ErrorCode.MENU_ITEM_UNAVAILABLE, menuItem.getName() + " hiện đã hết món tại chi nhánh");
            }
            BigDecimal unitPrice = override != null && override.getPrice() != null ? override.getPrice() : menuItem.getBasePrice();

            OrderItemEntity item = new OrderItemEntity();
            item.setMenuItemId(menuItem.getId());
            item.setItemName(menuItem.getName());
            item.setUnitPrice(unitPrice);
            item.setQuantity(itemReq.getQuantity());
            item.setAmount(unitPrice.multiply(BigDecimal.valueOf(itemReq.getQuantity())));
            item.setNote(itemReq.getNotes());
            item.setAllergyNote(itemReq.getAllergyNote() == null || itemReq.getAllergyNote().isBlank() ? null : itemReq.getAllergyNote().trim());
            KitchenStation itemStation = menuItem.getStation() != null ? menuItem.getStation() : KitchenStation.KITCHEN;
            item.setStation(itemStation);
            // Drinks (BAR) and ready-made dishes skip the kitchen screen: ready immediately at the counter
            boolean kitchen = !Boolean.FALSE.equals(menuItem.getNeedsKitchen()) && itemStation != KitchenStation.BAR;
            item.setNeedsKitchen(kitchen);
            item.setStatus(kitchen ? OrderItemStatus.PENDING : OrderItemStatus.READY);
            if (!kitchen) {
                item.setReadyAt(LocalDateTime.now());
            }
            items.add(item);
        }
        // A ready-made dish linked to stock can only be sold while the stock lasts
        Map<Integer, Integer> readyMade = items.stream().filter(i -> !i.getNeedsKitchen())
            .collect(Collectors.groupingBy(OrderItemEntity::getMenuItemId, Collectors.summingInt(OrderItemEntity::getQuantity)));
        readyMade.forEach((menuItemId, portions) -> {
            if (!inventoryService.enoughFor(branchId, menuItemId, portions)) {
                throw new AppException(ErrorCode.MENU_ITEM_UNAVAILABLE, menuItems.get(menuItemId).getName() + " đã hết tồn kho tại chi nhánh");
            }
        });
        return items;
    }

    @Override
    @Transactional
    public int cancelExpiredWebTakeaways(int minutes) {
        LocalDateTime cutoff = LocalDateTime.now().minusMinutes(minutes);
        int cancelled = 0;
        for (OrderEntity stale : orderRepository.findExpiredWebTakeaways(cutoff)) {
            OrderEntity order = orderRepository.findByIdForUpdate(stale.getId()).orElse(null);
            // Re-checked under the lock: the cashier may have just taken the money or the guest just said they paid
            if (order == null || order.getStatus() != OrderStatus.AWAITING_PAYMENT || order.getTransferClaimedAt() != null
                || paymentRepository.existsByOrderIdAndStatus(order.getId(), PaymentStatus.PAID)) {
                continue;
            }
            LocalDateTime now = LocalDateTime.now();
            restockIfUnpaid(order);
            orderItemRepository.cancelByOrderId(order.getId(), UNFINISHED_ITEM_STATUSES, now);
            order.setStatus(OrderStatus.CANCELLED);
            if (order.getType() == OrderType.TAKEAWAY) {
                order.setTakeawayStage(TakeawayStage.CANCELLED);
            }
            order.setClosedAt(now);
            order.setCancelReason("Quá " + minutes + " phút chưa thanh toán");
            orderRepository.save(order);
            takeawayNotifier.clearSubscriptions(order.getId());
            loyaltyService.giveBackSpent(order);
            if (order.getPromotionId() != null) {
                promotionService.release(order.getPromotionId());
            }
            auditLogger.log(null, order.getBranchId(), "TAKEAWAY_EXPIRED", "ORDER", order.getId(), null,
                auditLogger.json(Map.of("code", order.getCode(), "timeoutMinutes", minutes)));
            cancelled++;
            log.info("Web takeaway {} cancelled: not paid within {} minutes", order.getCode(), minutes);
        }
        return cancelled;
    }

    @Override
    @Transactional
    public void confirmWebTakeawayReceivedByToken(String token) {
        OrderEntity found = orderRepository.findByPublicToken(token)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Unknown takeaway order"));
        OrderEntity order = orderRepository.findByIdForUpdate(found.getId())
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Unknown takeaway order"));
        if (order.getStatus() == OrderStatus.COMPLETED) {
            return;
        }
        if (order.getStatus() != OrderStatus.OPEN || order.getTakeawayStage() != TakeawayStage.HANDED_OVER) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "Đơn " + order.getCode() + " chưa được quán bàn giao nên chưa thể xác nhận đã nhận hàng");
        }
        if (!paymentRepository.existsByOrderIdAndStatus(order.getId(), PaymentStatus.PAID)) {
            throw new AppException(ErrorCode.ORDER_NOT_PAID, "Đơn " + order.getCode() + " chưa thanh toán");
        }
        LocalDateTime now = LocalDateTime.now();
        order.setStatus(OrderStatus.COMPLETED);
        order.setTakeawayStage(TakeawayStage.COMPLETED);
        order.setCustomerConfirmedAt(now);
        order.setClosedAt(now);
        linkCustomerByPhoneIfMissing(order);
        orderRepository.save(order);
        takeawayNotifier.clearSubscriptions(order.getId());
        loyaltyService.earn(order);
        auditLogger.log(null, order.getBranchId(), "TAKEAWAY_CUSTOMER_CONFIRMED", "ORDER", order.getId(), null,
            auditLogger.json(Map.of("code", order.getCode(), "total", order.getTotalAmount())));
    }

    @Override
    @Transactional
    public int autoCompleteHandedOverTakeaways(int minutes) {
        if (minutes <= 0) {
            return 0;
        }
        LocalDateTime cutoff = LocalDateTime.now().minusMinutes(minutes);
        int completed = 0;
        for (OrderEntity stale : orderRepository.findHandedOverTakeawaysBefore(cutoff)) {
            OrderEntity order = orderRepository.findByIdForUpdate(stale.getId()).orElse(null);
            if (order == null || order.getStatus() != OrderStatus.OPEN
                || order.getTakeawayStage() != TakeawayStage.HANDED_OVER
                || order.getHandedOverAt() == null || !order.getHandedOverAt().isBefore(cutoff)) {
                continue;
            }
            if (!paymentRepository.existsByOrderIdAndStatus(order.getId(), PaymentStatus.PAID)) {
                continue;
            }
            LocalDateTime now = LocalDateTime.now();
            order.setStatus(OrderStatus.COMPLETED);
            order.setTakeawayStage(TakeawayStage.COMPLETED);
            order.setClosedAt(now);
            linkCustomerByPhoneIfMissing(order);
            orderRepository.save(order);
            takeawayNotifier.clearSubscriptions(order.getId());
            loyaltyService.earn(order);
            auditLogger.log(null, order.getBranchId(), "TAKEAWAY_AUTO_COMPLETED", "ORDER", order.getId(), null,
                auditLogger.json(Map.of("code", order.getCode(), "autoCompleteMinutes", minutes)));
            completed++;
            log.info("Takeaway {} auto-completed after {} minutes since handover", order.getCode(), minutes);
        }
        return completed;
    }

    private LocalDateTime resolveAsapPickupAt(Integer branchId, LocalDateTime now, int minPrep) {
        LocalDateTime candidate = now.plusMinutes(minPrep);
        List<com.savoris.service.BranchScheduleService.Window> todayWindows =
            branchScheduleService.windowsOn(branchId, now.toLocalDate());
        LocalTime t = candidate.toLocalTime();
        if (todayWindows.stream().anyMatch(w -> !t.isBefore(w.open()) && !t.isAfter(w.close()))) {
            return candidate;
        }
        LocalTime nextOpenToday = todayWindows.stream()
            .map(com.savoris.service.BranchScheduleService.Window::open)
            .filter(open -> open.isAfter(now.toLocalTime()))
            .findFirst().orElse(null);
        if (nextOpenToday != null) {
            return LocalDateTime.of(now.toLocalDate(), nextOpenToday).plusMinutes(minPrep);
        }
        for (int d = 1; d <= 7; d++) {
            LocalDate day = now.toLocalDate().plusDays(d);
            List<com.savoris.service.BranchScheduleService.Window> wins = branchScheduleService.windowsOn(branchId, day);
            if (!wins.isEmpty()) {
                return LocalDateTime.of(day, wins.get(0).open()).plusMinutes(minPrep);
            }
        }
        throw new AppException(ErrorCode.INVALID_STATE, "Chi nhánh hiện đóng cửa trong 7 ngày tới, không thể tiếp nhận đơn mang về");
    }

    // Ready-made dishes of an unpaid/open cancelled order go back on the shelf
    private void restockIfUnpaid(OrderEntity order) {
        restockIfUnpaid(order, null);
    }

    private void restockIfUnpaid(OrderEntity order, Integer staffId) {
        if (order.getStatus() != OrderStatus.AWAITING_PAYMENT && order.getStatus() != OrderStatus.OPEN) {
            return;
        }
        orderItemRepository.findByOrderId(order.getId()).stream()
            .filter(i -> i.getStatus() != OrderItemStatus.CANCELLED
                && i.getStatus() != OrderItemStatus.SERVED
                && (!Boolean.TRUE.equals(i.getNeedsKitchen()) || i.getStatus() != OrderItemStatus.PENDING))
            .forEach(i -> inventoryService.restockForDish(order.getBranchId(), i, staffId));
    }

    // Ready-made lines leave the stock when ordered, since no cook starts them
    private void handOutReadyMade(Integer branchId, List<OrderItemEntity> saved, Integer staffId) {
        saved.stream().filter(i -> !i.getNeedsKitchen()).forEach(i -> inventoryService.deductForDish(branchId, i, staffId));
    }

    @Override
    @Transactional(readOnly = true)
    public OrderResponse getOrder(Integer staffId, Integer orderId) {
        OrderEntity order = findOrder(orderId);
        if (order.getType() == OrderType.TAKEAWAY) {
            branchAccessGuard.checkAny(staffId, order.getBranchId(), Permission.ORDER_VIEW, Permission.TAKEAWAY_VIEW);
        } else {
            branchAccessGuard.check(staffId, order.getBranchId(), Permission.ORDER_VIEW);
        }
        OrderResponse resp = enrichResponse(order, orderItemRepository.findByOrderId(orderId));
        boolean canSeePii = branchAccessGuard.hasAtBranch(staffId, order.getBranchId(), Permission.CUSTOMER_MANAGE)
            || branchAccessGuard.hasAtBranch(staffId, order.getBranchId(), Permission.ORDER_VIEW)
            || branchAccessGuard.hasAtBranch(staffId, order.getBranchId(), Permission.TAKEAWAY_MANAGE);
        if (!canSeePii) {
            resp.setGuestPhone(maskPhone(resp.getGuestPhone()));
        }
        return resp;
    }

    @Override
    @Transactional
    public OrderResponse completeOrder(Integer staffId, Integer orderId) {
        OrderEntity order = findOpenOrder(staffId, orderId, Permission.PAYMENT_TAKE);
        if (orderItemRepository.countByOrderIdAndStatusIn(orderId, KITCHEN_IN_PROGRESS_STATUSES) > 0) {
            throw new AppException(ErrorCode.INVALID_STATE, "Order " + order.getCode() + " still has dishes in the kitchen");
        }
        if (!paymentRepository.existsByOrderIdAndStatus(orderId, PaymentStatus.PAID)) {
            throw new AppException(ErrorCode.ORDER_NOT_PAID, "Order " + order.getCode() + " has not been paid yet");
        }

        LocalDateTime now = LocalDateTime.now();
        List<OrderItemEntity> items = orderItemRepository.findByOrderId(orderId);
        List<OrderItemEntity> readyToServe = new ArrayList<>();
        for (OrderItemEntity item : items) {
            if (item.getStatus() == OrderItemStatus.READY) {
                item.setStatus(OrderItemStatus.SERVED);
                item.setServedBy(staffId);
                item.setUpdatedAt(now);
                readyToServe.add(item);
            }
        }
        if (!readyToServe.isEmpty()) {
            orderItemRepository.saveAll(readyToServe);
        }

        order.setStatus(OrderStatus.COMPLETED);
        if (order.getType() == OrderType.TAKEAWAY) {
            order.setTakeawayStage(TakeawayStage.COMPLETED);
        }
        order.setClosedBy(staffId);
        order.setClosedAt(now);
        linkCustomerByPhoneIfMissing(order);
        orderRepository.save(order);
        takeawayNotifier.clearSubscriptions(order.getId());
        releaseTable(order, TableStatus.CLEANING, staffId, "PAID");
        loyaltyService.earn(order);
        auditLogger.log(staffId, order.getBranchId(), "ORDER_COMPLETED", "ORDER", orderId, null,
            auditLogger.json(Map.of("code", order.getCode(), "type", order.getType().name(), "total", order.getTotalAmount())));

        log.info("Completed order {}", order.getCode());
        return enrichResponse(order, orderItemRepository.findByOrderId(orderId));
    }

    // Closing a whole unpaid order with no served items (kitchen/bar unserved items are removed without manager approval)
    @Override
    @Transactional
    public OrderResponse cancelOrder(Integer staffId, Integer orderId) {
        OrderEntity order = findOrderForUpdateAny(staffId, orderId,
            new Permission[]{Permission.ORDER_TAKE, Permission.PAYMENT_TAKE},
            OrderStatus.OPEN, OrderStatus.AWAITING_PAYMENT);
        if (!approvalRequestRepository.findByOrderIdInAndStatus(List.of(orderId), ApprovalStatus.PENDING).isEmpty()) {
            throw new AppException(ErrorCode.APPROVAL_REQUIRED, "Đơn đang có yêu cầu chờ quản lý duyệt");
        }
        List<OrderItemEntity> orderItems = orderItemRepository.findByOrderId(orderId);
        if (orderItems.stream().anyMatch(i -> i.getStatus() == OrderItemStatus.SERVED)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Đơn đã có món đã phục vụ khách, không thể hủy cả đơn");
        }
        if (paymentRepository.existsByOrderIdAndStatus(orderId, PaymentStatus.PAID)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Order " + order.getCode() + " has been paid: refund it before cancelling");
        }
        LocalDateTime now = LocalDateTime.now();
        // The guest said the money left their account: whoever cancels owes them a refund unless it never arrives
        if ((order.getStatus() == OrderStatus.AWAITING_PAYMENT || order.getStatus() == OrderStatus.OPEN)
            && order.getPayMethod() == PaymentMethod.BANK_TRANSFER
            && order.getTransferClaimedAt() != null) {
            order.setRefundDueAt(now);
        }
        restockIfUnpaid(order, staffId);
        // Take the dishes off the kitchen queue too
        orderItemRepository.cancelByOrderId(orderId, UNFINISHED_ITEM_STATUSES, now);

        order.setStatus(OrderStatus.CANCELLED);
        if (order.getType() == OrderType.TAKEAWAY && order.getTakeawayStage() != TakeawayStage.REJECTED) {
            order.setTakeawayStage(TakeawayStage.CANCELLED);
        }
        order.setClosedBy(staffId);
        order.setClosedAt(now);
        orderRepository.save(order);
        takeawayNotifier.clearSubscriptions(order.getId());
        releaseTable(order, TableStatus.AVAILABLE, staffId, "CANCELLED");
        loyaltyService.giveBackSpent(order);
        if (order.getPromotionId() != null) {
            promotionService.release(order.getPromotionId());
        }
        auditLogger.log(staffId, order.getBranchId(), "ORDER_CANCELLED", "ORDER", orderId, null,
            auditLogger.json(Map.of("code", order.getCode(), "type", order.getType().name())));

        log.info("Cancelled order {}", order.getCode());
        return enrichResponse(order, orderItemRepository.findByOrderId(orderId));
    }

    private void linkCustomerByPhoneIfMissing(OrderEntity order) {
        if (order.getCustomerId() != null || order.getGuestPhone() == null || order.getGuestPhone().isBlank()) {
            return;
        }
        customerRepository.findByPhone(order.getGuestPhone().trim())
            .map(com.savoris.entity.CustomerEntity::getId)
            .ifPresent(order::setCustomerId);
    }

    @Override
    @Transactional(readOnly = true)
    public List<OrderResponse> getOrdersByBranch(Integer staffId, Integer branchId) {
        branchAccessGuard.check(staffId, branchId, Permission.ORDER_VIEW);
        List<OrderEntity> orders = orderRepository.findByBranchIdAndStatusInOrderByIdAsc(branchId,
            List.of(OrderStatus.AWAITING_PAYMENT, OrderStatus.OPEN));
        return toResponses(orders);
    }

    @Override
    @Transactional(readOnly = true)
    public List<OrderResponse> getRefundsDue(Integer staffId, Integer branchId) {
        branchAccessGuard.check(staffId, branchId, Permission.PAYMENT_VIEW);
        return toResponses(orderRepository.findByBranchIdAndRefundDueAtIsNotNullAndRefundSettledAtIsNullOrderByIdAsc(branchId));
    }

    @Override
    @Transactional
    public OrderResponse settleRefund(Integer staffId, Integer orderId, PaymentMethod method, String reference, String note) {
        OrderEntity order = findOrderForUpdate(staffId, orderId, Permission.PAYMENT_TAKE, OrderStatus.CANCELLED);
        if (order.getRefundDueAt() == null || order.getRefundSettledAt() != null) {
            throw new AppException(ErrorCode.INVALID_STATE, "Order " + order.getCode() + " has no refund waiting");
        }
        order.setRefundSettledAt(LocalDateTime.now());
        order.setRefundSettledBy(staffId);
        orderRepository.save(order);
        Map<String, Object> details = new java.util.LinkedHashMap<>();
        details.put("order", order.getCode());
        details.put("amount", order.getTotalAmount());
        if (method != null) {
            details.put("method", method.name());
        }
        if (reference != null && !reference.isBlank()) {
            details.put("reference", reference.trim());
        }
        String cleanNote = note != null && !note.isBlank() ? note.trim() : null;
        auditLogger.log(staffId, order.getBranchId(), "REFUND_SETTLED", "ORDER", orderId, null,
            auditLogger.json(details), cleanNote);
        log.info("Refund for cancelled order {} settled by staff {}", order.getCode(), staffId);
        return toResponse(order, orderItemRepository.findByOrderId(orderId));
    }

    private OrderEntity findOrder(Integer orderId) {
        return orderRepository.findById(orderId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Order not found: " + orderId));
    }

    private OrderItemEntity findItem(OrderEntity order, Integer itemId) {
        return orderItemRepository.findById(itemId)
            .filter(i -> i.getOrderId().equals(order.getId()))
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Dish " + itemId + " is not on order " + order.getCode()));
    }

    // Row lock: complete, cancel and payment of the same order cannot interleave
    private OrderEntity findOpenOrder(Integer staffId, Integer orderId, Permission permission) {
        return findOrderForUpdate(staffId, orderId, permission, OrderStatus.OPEN);
    }

    private OrderEntity findOpenOrderAny(Integer staffId, Integer orderId, Permission... permissions) {
        return findOrderForUpdateAny(staffId, orderId, permissions, OrderStatus.OPEN);
    }

    private OrderEntity findOrderForUpdate(
        Integer staffId,
        Integer orderId,
        Permission permission,
        OrderStatus... allowed
    ) {
        OrderEntity order = orderRepository.findByIdForUpdate(orderId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Order not found: " + orderId));
        branchAccessGuard.check(staffId, order.getBranchId(), permission);
        if (!List.of(allowed).contains(order.getStatus())) {
            throw new AppException(ErrorCode.INVALID_STATE, "Order " + order.getCode() + " is already " + order.getStatus());
        }
        return order;
    }

    private OrderEntity findOrderForUpdateAny(
        Integer staffId,
        Integer orderId,
        Permission[] permissions,
        OrderStatus... allowed
    ) {
        OrderEntity order = orderRepository.findByIdForUpdate(orderId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Order not found: " + orderId));
        branchAccessGuard.checkAny(staffId, order.getBranchId(), permissions);
        if (!List.of(allowed).contains(order.getStatus())) {
            throw new AppException(ErrorCode.INVALID_STATE, "Order " + order.getCode() + " is already " + order.getStatus());
        }
        return order;
    }

    // Once the table's last open bill is closed: "needs clearing" after guests ate, free right away after a cancel
    // The last open bill of the table is closed: the table is released and the party's session ends
    private void releaseTable(OrderEntity order, TableStatus next, Integer staffId, String reason) {
        if (order.getTableId() != null && !orderRepository.existsByTableIdAndStatus(order.getTableId(), OrderStatus.OPEN)) {
            diningTableRepository.updateStatus(order.getTableId(), next);
            diningSessionService.releaseIfDone(order.getTableId(), staffId, reason);
        } else {
            diningSessionService.refreshForOrder(order);
        }
    }

    // Loads items of all orders in one query instead of one query per order
    private List<OrderResponse> toResponses(List<OrderEntity> orders) {
        List<Integer> ids = orders.stream().map(OrderEntity::getId).toList();
        List<OrderItemEntity> allItems = ids.isEmpty() ? List.of() : orderItemRepository.findByOrderIdIn(ids);
        Map<Integer, List<OrderItemEntity>> itemsByOrder = allItems.stream()
            .collect(Collectors.groupingBy(OrderItemEntity::getOrderId));
        Map<Integer, List<String>> pending = ids.isEmpty() ? Map.of() : approvalRequestRepository
            .findByOrderIdInAndStatus(ids, ApprovalStatus.PENDING).stream()
            .collect(Collectors.groupingBy(ApprovalRequestEntity::getOrderId,
                Collectors.mapping(a -> a.getType().name(), Collectors.toList())));
        Map<Integer, PaymentStatus> paymentStatusByOrder = ids.isEmpty() ? Map.of()
            : paymentRepository.findByOrderIdIn(ids).stream()
                .collect(Collectors.toMap(com.savoris.entity.PaymentEntity::getOrderId,
                    com.savoris.entity.PaymentEntity::getStatus,
                    (a, b) -> paymentPriority(a) >= paymentPriority(b) ? a : b));
        Map<Integer, BigDecimal> refundedByOrder = ids.isEmpty() ? Map.of()
            : refundRepository.findByOrderIdInAndStatus(ids, com.savoris.constant.RefundStatus.REFUNDED).stream()
                .collect(Collectors.groupingBy(com.savoris.entity.RefundEntity::getOrderId,
                    Collectors.reducing(BigDecimal.ZERO, com.savoris.entity.RefundEntity::getAmount, BigDecimal::add)));
        Map<Integer, BranchEntity> branchesById = orders.isEmpty() ? Map.of()
            : branchRepository.findAllById(orders.stream().map(OrderEntity::getBranchId).distinct().toList()).stream()
                .collect(Collectors.toMap(BranchEntity::getId, Function.identity()));
        List<Integer> tableIds = orders.stream().map(OrderEntity::getTableId).filter(Objects::nonNull).distinct().toList();
        Map<Integer, String> tableNames = tableIds.isEmpty() ? Map.of()
            : diningTableRepository.findAllById(tableIds).stream()
                .collect(Collectors.toMap(DiningTableEntity::getId, DiningTableEntity::getName, (a, b) -> a));
        List<Integer> customerIds = orders.stream().map(OrderEntity::getCustomerId).filter(Objects::nonNull).distinct().toList();
        Map<Integer, CustomerEntity> customersById = customerIds.isEmpty() ? Map.of()
            : customerRepository.findAllById(customerIds).stream()
                .collect(Collectors.toMap(CustomerEntity::getId, Function.identity()));
        List<Integer> staffIds = orders.stream()
            .flatMap(o -> java.util.stream.Stream.of(o.getOpenedBy(), o.getConfirmedBy(), o.getPackedBy(), o.getClosedBy()))
            .filter(Objects::nonNull).distinct().toList();
        Map<Integer, String> staffNames = staffIds.isEmpty() ? Map.of()
            : staffRepository.findAllById(staffIds).stream()
                .collect(Collectors.toMap(StaffEntity::getId, StaffEntity::getFullName, (a, b) -> a));
        List<Integer> promoIds = orders.stream().map(OrderEntity::getPromotionId).filter(Objects::nonNull).distinct().toList();
        Map<Integer, String> promoCodes = promoIds.isEmpty() ? Map.of()
            : promotionRepository.findAllById(promoIds).stream()
                .collect(Collectors.toMap(PromotionEntity::getId, PromotionEntity::getCode, (a, b) -> a));
        return orders.stream()
            .map(order -> {
                OrderResponse r = withMeta(OrderResponse.from(order,
                    itemsByOrder.getOrDefault(order.getId(), List.of()).stream().map(OrderItemResponse::from).toList(),
                    loyaltyService.pointValue()), pending.get(order.getId()), paymentStatusByOrder.get(order.getId()),
                    refundedByOrder.getOrDefault(order.getId(), BigDecimal.ZERO),
                    branchesById.get(order.getBranchId()),
                    order.getTableId() != null ? tableNames.get(order.getTableId()) : null,
                    order.getCustomerId() != null ? customersById.get(order.getCustomerId()) : null,
                    staffNames, order);
                if (order.getPromotionId() != null) {
                    r.setPromotionCode(promoCodes.get(order.getPromotionId()));
                }
                return r;
            })
            .toList();
    }

    private OrderResponse toResponse(OrderEntity order, List<OrderItemEntity> items) {
        return enrichResponse(order, items);
    }

    private OrderResponse enrichResponse(OrderEntity order, List<OrderItemEntity> items) {
        List<String> pending = approvalRequestRepository.findByOrderIdInAndStatus(List.of(order.getId()), ApprovalStatus.PENDING)
            .stream().map(a -> a.getType().name()).toList();
        PaymentStatus payStatus = paymentRepository.findByOrderId(order.getId())
            .map(com.savoris.entity.PaymentEntity::getStatus).orElse(null);
        BigDecimal refundedAmount = refundRepository
            .findByOrderIdAndStatus(order.getId(), com.savoris.constant.RefundStatus.REFUNDED).stream()
            .map(com.savoris.entity.RefundEntity::getAmount)
            .filter(Objects::nonNull)
            .reduce(BigDecimal.ZERO, BigDecimal::add);
        BranchEntity branch = branchRepository.findById(order.getBranchId()).orElse(null);
        String tableName = order.getTableId() != null
            ? diningTableRepository.findById(order.getTableId()).map(DiningTableEntity::getName).orElse(null)
            : null;
        CustomerEntity customer = order.getCustomerId() != null
            ? customerRepository.findById(order.getCustomerId()).orElse(null) : null;
        List<Integer> staffIds = java.util.stream.Stream.of(order.getOpenedBy(), order.getConfirmedBy(), order.getPackedBy(), order.getClosedBy())
            .filter(Objects::nonNull).distinct().toList();
        Map<Integer, String> staffNames = staffIds.isEmpty() ? Map.of()
            : staffRepository.findAllById(staffIds).stream()
                .collect(Collectors.toMap(StaffEntity::getId, StaffEntity::getFullName, (a, b) -> a));
        OrderResponse resp = withMeta(OrderResponse.from(order,
            items.stream().map(OrderItemResponse::from).toList(),
            loyaltyService.pointValue()), pending, payStatus, refundedAmount, branch, tableName, customer, staffNames, order);
        if (order.getPromotionId() != null) {
            promotionRepository.findById(order.getPromotionId()).ifPresent(p -> resp.setPromotionCode(p.getCode()));
        }
        return resp;
    }

    private static int paymentPriority(PaymentStatus s) {
        if (s == PaymentStatus.PAID) return 4;
        if (s == PaymentStatus.REFUNDED) return 3;
        if (s == PaymentStatus.PENDING) return 2;
        return s != null ? 1 : 0;
    }

    private static OrderResponse withMeta(OrderResponse response, List<String> pending, PaymentStatus payStatus,
                                          BigDecimal refundedAmount,
                                          BranchEntity branch, String tableName, CustomerEntity customer,
                                          Map<Integer, String> staffNames, OrderEntity order) {
        response.setTableName(tableName);
        response.setPendingApprovals(pending != null ? pending : List.of());
        if (customer != null) {
            if ((response.getGuestName() == null || response.getGuestName().isBlank()) && customer.getFullName() != null) {
                response.setGuestName(customer.getFullName());
            }
            if ((response.getGuestPhone() == null || response.getGuestPhone().isBlank()) && customer.getPhone() != null) {
                response.setGuestPhone(customer.getPhone());
            }
        }
        boolean paid = payStatus == PaymentStatus.PAID;
        boolean refunded = payStatus == PaymentStatus.REFUNDED;
        response.setPaid(paid);
        BigDecimal total = response.getTotalAmount() != null ? response.getTotalAmount() : BigDecimal.ZERO;
        BigDecimal effectiveRefund = refundedAmount != null ? refundedAmount : BigDecimal.ZERO;
        if (refunded && effectiveRefund.signum() == 0) {
            effectiveRefund = total;
        }
        response.setRefundedAmount(effectiveRefund);
        response.setPaymentStatus(
            paid ? "PAID"
                : refunded ? "REFUNDED"
                : response.getStatus() == OrderStatus.CANCELLED ? "CANCELLED" : "UNPAID");
        response.setPaidAmount(paid || refunded ? total : BigDecimal.ZERO);
        response.setRemainingAmount(paid || refunded || response.getStatus() == OrderStatus.CANCELLED ? BigDecimal.ZERO : total);
        if (branch != null) {
            response.setBranchCode(branch.getCode());
            response.setBranchName(branch.getName());
        }
        if (order != null && staffNames != null) {
            response.setConfirmedByName(order.getConfirmedBy() != null ? staffNames.get(order.getConfirmedBy()) : null);
            response.setPackedByName(order.getPackedBy() != null ? staffNames.get(order.getPackedBy()) : null);
            Integer handlerId = order.getClosedBy() != null ? order.getClosedBy()
                : order.getPackedBy() != null ? order.getPackedBy()
                : order.getConfirmedBy() != null ? order.getConfirmedBy()
                : order.getOpenedBy();
            response.setHandledByName(handlerId != null ? staffNames.get(handlerId) : null);
        }
        return response;
    }
}
