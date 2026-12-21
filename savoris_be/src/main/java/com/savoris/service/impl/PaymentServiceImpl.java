package com.savoris.service.impl;

import com.savoris.constant.ApprovalStatus;
import com.savoris.constant.ApprovalType;
import com.savoris.constant.OrderStatus;
import com.savoris.constant.PaymentMethod;
import com.savoris.constant.PaymentStatus;
import com.savoris.dto.request.CreatePaymentRequest;
import com.savoris.dto.response.CashSessionResponse;
import com.savoris.dto.response.InvoiceResponse;
import com.savoris.dto.response.OrderVietQrResponse;
import com.savoris.dto.response.PaymentResponse;
import com.savoris.entity.ApprovalRequestEntity;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.CashSessionEntity;
import com.savoris.entity.DiningTableEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.entity.OrderEntity;
import com.savoris.entity.PaymentEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.notification.TakeawayNotifier;
import com.savoris.payment.Sepay;
import com.savoris.repository.ApprovalRequestRepository;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.CashSessionRepository;
import com.savoris.repository.DiningTableRepository;
import com.savoris.repository.OrderItemRepository;
import com.savoris.repository.StaffRepository;
import com.savoris.service.AuditLogger;
import com.savoris.repository.OrderRepository;
import com.savoris.repository.PaymentRepository;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Permission;
import com.savoris.service.SettingService;
import com.savoris.service.LoyaltyService;
import com.savoris.service.PaymentService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Cash: the cashier enters the money the customer handed over and the server works out the change.
 * Bank transfer (VietQR): available for both counter/POS bills (dine-in, takeaway, delivery) and web takeaway;
 * the branch's dynamic VietQR carries the amount and order code, and either SePay confirms the transfer
 * automatically (confirmBankTransfer) or the cashier confirms it by hand.
 * Paying an AWAITING_PAYMENT web takeaway order releases it to the kitchen; paying an already OPEN order
 * records the payment without re-queueing dishes.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PaymentServiceImpl implements PaymentService {

    private final PaymentRepository paymentRepository;
    private final OrderRepository orderRepository;
    private final BranchAccessGuard branchAccessGuard;
    private final LoyaltyService loyaltyService;
    private final OrderItemRepository orderItemRepository;
    private final TakeawayNotifier takeawayNotifier;
    private final SettingService settingService;
    private final Sepay sepay;
    private final ApprovalRequestRepository approvalRequestRepository;
    private final CashSessionRepository cashSessionRepository;
    private final StaffRepository staffRepository;
    private final BranchRepository branchRepository;
    private final DiningTableRepository diningTableRepository;
    private final AuditLogger auditLogger;
    private final com.savoris.repository.RefundRepository refundRepository;
    private final com.savoris.repository.PaymentTenderRepository paymentTenderRepository;
    private final com.savoris.service.IdempotencyService idempotencyService;
    private final com.savoris.repository.SepayWebhookEventRepository sepayWebhookEventRepository;

    @Override
    @Transactional
    public PaymentResponse processPayment(Integer staffId, CreatePaymentRequest request) {
        return processPayment(staffId, request, null);
    }

    @Override
    @Transactional
    public PaymentResponse processPayment(Integer staffId, CreatePaymentRequest request, String idempotencyKey) {
        return idempotencyService.run("PAYMENT", staffId, idempotencyKey, request, PaymentResponse.class,
            () -> pay(staffId, request, idempotencyKey));
    }

    private PaymentResponse pay(Integer staffId, CreatePaymentRequest request, String idempotencyKey) {
        // Lock the order: two cashiers paying the same bill at once are handled one after the other
        OrderEntity order = orderRepository.findByIdForUpdate(request.getOrderId())
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Order not found: " + request.getOrderId()));
        branchAccessGuard.check(staffId, order.getBranchId(), Permission.PAYMENT_TAKE);
        boolean hasOpenSession = cashSessionRepository
            .findFirstByCashierIdAndClosedAtIsNullOrderByOpenedAtDesc(staffId)
            .filter(s -> java.util.Objects.equals(s.getBranchId(), order.getBranchId()))
            .isPresent();
        if (!hasOpenSession) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "Vui lòng mở ca thu ngân trước khi thu tiền");
        }

        PaymentEntity existingPayment = paymentRepository.findByOrderId(order.getId()).orElse(null);
        if (existingPayment != null) {
            if (existingPayment.getStatus() == PaymentStatus.REFUNDED) {
                throw new AppException(ErrorCode.INVALID_STATE, "Hóa đơn " + order.getCode() + " đã được hoàn tiền, vui lòng hủy đơn hoặc tạo đơn mới");
            }
            // A retry that waited on the order lock while the first attempt committed: answer it like the first
            if (idempotencyKey != null && !idempotencyKey.isBlank()) {
                var first = idempotencyService.replay("PAYMENT", staffId, idempotencyKey.trim(),
                    idempotencyService.hash(request), PaymentResponse.class);
                if (first.isPresent()) {
                    return first.get();
                }
            }
            throw new AppException(ErrorCode.ALREADY_PAID, "Order " + order.getCode() + " has already been paid");
        }
        if (order.getStatus() != OrderStatus.OPEN && order.getStatus() != OrderStatus.AWAITING_PAYMENT) {
            throw new AppException(ErrorCode.INVALID_STATE, "Order " + order.getCode() + " is " + order.getStatus());
        }

        if (approvalRequestRepository.existsByOrderIdAndTypeAndStatus(order.getId(), ApprovalType.DISCOUNT, ApprovalStatus.PENDING)) {
            throw new AppException(ErrorCode.APPROVAL_REQUIRED, "Giảm giá của đơn " + order.getCode() + " đang chờ quản lý duyệt");
        }
        if (approvalRequestRepository.existsByOrderIdAndTypeAndStatus(order.getId(), ApprovalType.VOID_ITEM, ApprovalStatus.PENDING)
            || orderItemRepository.countByOrderIdAndStatusIn(order.getId(), List.of(com.savoris.constant.OrderItemStatus.VOID_REQUESTED)) > 0) {
            throw new AppException(ErrorCode.APPROVAL_REQUIRED, "Đơn " + order.getCode() + " đang có món chờ bếp xác nhận hủy — vui lòng đợi bếp phản hồi trước khi thu tiền");
        }
        BigDecimal total = order.getTotalAmount();
        List<CreatePaymentRequest.Tender> splitTenders = request.getTenders();
        if (splitTenders != null && !splitTenders.isEmpty()) {
            return paySplit(staffId, order, total, splitTenders);
        }

        PaymentMethod method = request.getPaymentMethod() != null ? request.getPaymentMethod() : PaymentMethod.CASH;
        PaymentEntity payment = new PaymentEntity();
        payment.setOrderId(order.getId());
        payment.setMethod(method);
        payment.setAmount(total);
        payment.setStatus(PaymentStatus.PAID);
        payment.setReceivedBy(staffId);
        if (method == PaymentMethod.CASH) {
            BigDecimal cash = request.getCashReceived();
            if (cash == null) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Cash received is required");
            }
            if (cash.compareTo(total) < 0) {
                throw new AppException(ErrorCode.INSUFFICIENT_CASH,
                    "Order total is " + total.toPlainString() + " but only " + cash.toPlainString() + " was received");
            }
            payment.setCashReceived(cash);
            payment.setChangeAmount(cash.subtract(total));
        } else if (method != PaymentMethod.CARD && method != PaymentMethod.BANK_TRANSFER) {
            // Card on the terminal and bank transfer (VietQR on the bill) are the other ways to pay at the counter
            throw new AppException(ErrorCode.PAYMENT_METHOD_NOT_SUPPORTED);
        } else if (request.getCashReceived() != null) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Không nhập tiền khách đưa cho phương thức " + method);
        }
        if (request.getReferenceCode() != null && !request.getReferenceCode().isBlank()) {
            payment.setReferenceCode(request.getReferenceCode().trim());
        }
        PaymentEntity saved = paymentRepository.save(payment);

        if (order.getStatus() == OrderStatus.AWAITING_PAYMENT
            || (order.getType() == com.savoris.constant.OrderType.TAKEAWAY
                && order.getTakeawayStage() == com.savoris.constant.TakeawayStage.PENDING)) {
            sendToKitchen(order, staffId);
        }
        auditLogger.log(staffId, order.getBranchId(), "PAYMENT_RECEIVED", "PAYMENT", saved.getId(), null,
            auditLogger.json(Map.of("order", order.getCode(), "method", method.name(), "amount", total)));
        log.info("Order {} paid by {}: total {}", order.getCode(), method, total);
        return PaymentResponse.from(saved);
    }

    private PaymentResponse paySplit(Integer staffId, OrderEntity order, BigDecimal total,
                                     List<CreatePaymentRequest.Tender> tenders) {
        BigDecimal sum = BigDecimal.ZERO;
        BigDecimal cashReceivedTotal = BigDecimal.ZERO;
        BigDecimal cashChangeTotal = BigDecimal.ZERO;
        boolean hasCash = false;
        PaymentMethod primaryMethod = tenders.get(0).getMethod();
        BigDecimal maxTenderAmt = BigDecimal.ZERO;
        java.util.Set<PaymentMethod> seenMethods = new java.util.HashSet<>();
        List<com.savoris.entity.PaymentTenderEntity> entities = new java.util.ArrayList<>();

        for (CreatePaymentRequest.Tender t : tenders) {
            PaymentMethod m = t.getMethod();
            if (m != PaymentMethod.CASH && m != PaymentMethod.CARD && m != PaymentMethod.BANK_TRANSFER) {
                throw new AppException(ErrorCode.PAYMENT_METHOD_NOT_SUPPORTED);
            }
            if (!seenMethods.add(m)) {
                throw new AppException(ErrorCode.INVALID_REQUEST,
                    "Mỗi phương thức thanh toán chỉ xuất hiện một lần khi thanh toán kết hợp");
            }
            BigDecimal amt = t.getAmount().setScale(0, java.math.RoundingMode.HALF_UP);
            if (amt.signum() <= 0) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Tender amount must be positive");
            }
            sum = sum.add(amt);
            if (amt.compareTo(maxTenderAmt) > 0) {
                maxTenderAmt = amt;
                primaryMethod = m;
            }
            com.savoris.entity.PaymentTenderEntity te = new com.savoris.entity.PaymentTenderEntity();
            te.setMethod(m);
            te.setAmount(amt);
            if (m == PaymentMethod.CASH) {
                hasCash = true;
                BigDecimal given = t.getCashReceived();
                if (given == null) {
                    throw new AppException(ErrorCode.INVALID_REQUEST, "Cash received is required");
                }
                if (given.compareTo(amt) < 0) {
                    throw new AppException(ErrorCode.INSUFFICIENT_CASH,
                        "Cash tender is " + amt.toPlainString() + " but only " + given.toPlainString() + " was received");
                }
                BigDecimal chg = given.subtract(amt);
                te.setCashReceived(given);
                te.setChangeAmount(chg);
                cashReceivedTotal = cashReceivedTotal.add(given);
                cashChangeTotal = cashChangeTotal.add(chg);
            } else if (t.getCashReceived() != null) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Không nhập tiền khách đưa cho phương thức " + m);
            }
            if (t.getReferenceCode() != null && !t.getReferenceCode().isBlank()) {
                te.setReferenceCode(t.getReferenceCode().trim());
            }
            entities.add(te);
        }

        if (sum.compareTo(total) != 0) {
            throw new AppException(ErrorCode.INVALID_REQUEST,
                "Split tenders total (" + sum.toPlainString() + ") must equal order total (" + total.toPlainString() + ")");
        }

        PaymentEntity payment = new PaymentEntity();
        payment.setOrderId(order.getId());
        payment.setMethod(primaryMethod);
        payment.setAmount(total);
        payment.setStatus(PaymentStatus.PAID);
        payment.setReceivedBy(staffId);
        if (hasCash) {
            payment.setCashReceived(cashReceivedTotal);
            payment.setChangeAmount(cashChangeTotal);
        }
        PaymentEntity saved = paymentRepository.save(payment);
        for (com.savoris.entity.PaymentTenderEntity te : entities) {
            te.setPaymentId(saved.getId());
        }
        List<com.savoris.entity.PaymentTenderEntity> savedTenders = paymentTenderRepository.saveAll(entities);

        if (order.getStatus() == OrderStatus.AWAITING_PAYMENT
            || (order.getType() == com.savoris.constant.OrderType.TAKEAWAY
                && order.getTakeawayStage() == com.savoris.constant.TakeawayStage.PENDING)) {
            sendToKitchen(order, staffId);
        }
        auditLogger.log(staffId, order.getBranchId(), "PAYMENT_SPLIT_TENDER", "PAYMENT", saved.getId(), null,
            auditLogger.json(Map.of("order", order.getCode(), "total", total, "tenders", savedTenders.size())));
        log.info("Order {} paid by split tender ({} parts): total {}", order.getCode(), savedTenders.size(), total);
        return PaymentResponse.from(saved, savedTenders);
    }

    @Override
    @Transactional
    public String confirmBankTransfer(Long sepayTxId, String content, BigDecimal amount, String reference,
                                      String accountNumber, String subAccount) {
        if (sepayTxId != null && sepayWebhookEventRepository.existsBySepayTxId(sepayTxId)) {
            log.info("SePay webhook tx {} already processed: skipping replay", sepayTxId);
            return null;
        }
        String cleanRef = (reference != null && !reference.isBlank()) ? reference.trim() : null;
        if (cleanRef != null && paymentRepository.existsByReferenceCode(cleanRef)) {
            log.info("SePay webhook {} already processed: skipping duplicate delivery", cleanRef);
            return null;
        }
        for (String code : Sepay.orderCodesIn(content)) {
            Integer id = orderRepository.findByCode(code).map(OrderEntity::getId).orElse(null);
            if (id == null) {
                continue;
            }
            // Same lock as the cashier and the expiry job: whoever comes second sees the order already settled
            OrderEntity order = orderRepository.findByIdForUpdate(id).orElseThrow();
            if (!settingService.accountBelongsToBranch(order.getBranchId(), accountNumber, subAccount)) {
                log.warn("Transfer {} referenced order {} but arrived on another branch account", reference, code);
                continue;
            }
            if (order.getStatus() == OrderStatus.CANCELLED) {
                // Money for an order that already expired or was cancelled: the counter has to pay it back
                if (order.getRefundDueAt() == null) {
                    order.setRefundDueAt(LocalDateTime.now());
                    order.setRefundSettledAt(null);
                    order.setRefundSettledBy(null);
                    orderRepository.save(order);
                } else if (order.getRefundSettledAt() != null && sepayTxId != null) {
                    order.setRefundDueAt(LocalDateTime.now());
                    order.setRefundSettledAt(null);
                    order.setRefundSettledBy(null);
                    orderRepository.save(order);
                    auditLogger.log(null, order.getBranchId(), "SEPAY_LATE_TRANSFER_AFTER_SETTLE", "ORDER", order.getId(), null,
                        auditLogger.json(Map.of("order", code, "amount", nz(amount), "reference", cleanRef != null ? cleanRef : "")));
                }
                recordSepayEvent(sepayTxId, cleanRef, code, nz(amount), "LATE_CANCELLED");
                log.warn("Transfer {} of {} for cancelled order {}: refund due", reference, amount, code);
                continue;
            }
            if ((order.getStatus() != OrderStatus.AWAITING_PAYMENT && order.getStatus() != OrderStatus.OPEN)
                || paymentRepository.findByOrderId(id).isPresent()) {
                // Already paid (cashier confirmed or prior transfer) or completed
                if (paymentRepository.findByOrderId(id).isPresent() && sepayTxId != null && amount != null && amount.signum() > 0) {
                    recordSepayEvent(sepayTxId, cleanRef, code, amount, "DUPLICATE_TRANSFER_PAID");
                    auditLogger.log(null, order.getBranchId(), "SEPAY_DUPLICATE_TRANSFER", "ORDER", order.getId(), null,
                        auditLogger.json(Map.of("order", code, "amount", amount, "reference", cleanRef != null ? cleanRef : "")));
                }
                log.info("Transfer {} of {} for order {} which is {}: already settled", reference, amount, code, order.getStatus());
                continue;
            }
            if (approvalRequestRepository.existsByOrderIdAndTypeAndStatus(id, ApprovalType.DISCOUNT, ApprovalStatus.PENDING)
                || approvalRequestRepository.existsByOrderIdAndTypeAndStatus(id, ApprovalType.VOID_ITEM, ApprovalStatus.PENDING)) {
                log.warn("Transfer {} of {} for order {} arrived while an approval is pending: left for the cashier", reference, amount, code);
                continue;
            }
            if (order.getTotalAmount() == null || order.getTotalAmount().signum() <= 0
                || amount == null || amount.compareTo(order.getTotalAmount()) < 0) {
                log.warn("Transfer {} of {} for order {} is short of {}: left for the cashier", reference, amount, code, order.getTotalAmount());
                continue;
            }
            PaymentEntity payment = new PaymentEntity();
            payment.setOrderId(id);
            payment.setMethod(PaymentMethod.BANK_TRANSFER);
            payment.setAmount(order.getTotalAmount());
            payment.setStatus(PaymentStatus.PAID);
            payment.setReferenceCode(cleanRef);
            paymentRepository.save(payment);
            recordSepayEvent(sepayTxId, cleanRef, code, amount, "PAID");
            if (order.getStatus() == OrderStatus.AWAITING_PAYMENT) {
                sendToKitchen(order, null);
            }
            BigDecimal overpayment = amount.compareTo(order.getTotalAmount()) > 0
                ? amount.subtract(order.getTotalAmount())
                : BigDecimal.ZERO;
            java.util.Map<String, Object> auditPayload = new java.util.LinkedHashMap<>();
            auditPayload.put("order", code);
            auditPayload.put("orderType", order.getType().name());
            auditPayload.put("amount", order.getTotalAmount());
            auditPayload.put("paidAmount", amount);
            if (overpayment.signum() > 0) {
                auditPayload.put("overpayment", overpayment);
                log.warn("Transfer {} overpaid order {} by {} (transferred {}, order total {})",
                    cleanRef, code, overpayment, amount, order.getTotalAmount());
            }
            auditPayload.put("reference", cleanRef != null ? cleanRef : "");
            auditLogger.log(null, order.getBranchId(), "PAYMENT_CONFIRMED_SEPAY", "PAYMENT", payment.getId(), null,
                auditLogger.json(auditPayload));
            log.info("Order {} ({}) paid by bank transfer {} ({}), confirmed by SePay", code, order.getType(), cleanRef, amount);
            return code;
        }
        return null;
    }

    private void sendToKitchen(OrderEntity order, Integer staffId) {
        LocalDateTime now = LocalDateTime.now();
        order.setStatus(OrderStatus.OPEN);
        if (order.getType() == com.savoris.constant.OrderType.TAKEAWAY
            && (order.getTakeawayStage() == null || order.getTakeawayStage() == com.savoris.constant.TakeawayStage.PENDING)) {
            if (staffId != null && order.getConfirmedBy() == null) {
                order.setConfirmedBy(staffId);
            }
            if (order.getConfirmedAt() == null) {
                order.setConfirmedAt(now);
            }
            List<com.savoris.entity.OrderItemEntity> activeItems = orderItemRepository.findByOrderId(order.getId()).stream()
                .filter(i -> i.getStatus() != com.savoris.constant.OrderItemStatus.CANCELLED)
                .toList();
            boolean allReady = !activeItems.isEmpty() && activeItems.stream().allMatch(i ->
                i.getStatus() == com.savoris.constant.OrderItemStatus.READY
                    || i.getStatus() == com.savoris.constant.OrderItemStatus.SERVED);
            if (allReady) {
                order.setTakeawayStage(com.savoris.constant.TakeawayStage.READY_FOR_PICKUP);
                if (order.getReadyForPickupAt() == null) {
                    order.setReadyForPickupAt(now);
                }
            } else {
                order.setTakeawayStage(com.savoris.constant.TakeawayStage.PREPARING);
            }
        }
        orderRepository.save(order);
        orderItemRepository.requeue(order.getId(), now);
        log.info("Web takeaway {} paid: sent to the kitchen", order.getCode());
        // Only ready-made dishes: nothing to cook, the guest can come now
        takeawayNotifier.notifyIfReady(order);
    }

    private void recordSepayEvent(Long sepayTxId, String reference, String orderCode, BigDecimal amount, String outcome) {
        if (sepayTxId == null) {
            return;
        }
        try {
            com.savoris.entity.SepayWebhookEventEntity ev = new com.savoris.entity.SepayWebhookEventEntity();
            ev.setSepayTxId(sepayTxId);
            ev.setReferenceCode(reference);
            ev.setOrderCode(orderCode);
            ev.setTransferAmount(amount != null ? amount : BigDecimal.ZERO);
            ev.setOutcome(outcome);
            ev.setReceivedAt(LocalDateTime.now());
            sepayWebhookEventRepository.saveAndFlush(ev);
        } catch (org.springframework.dao.DataIntegrityViolationException ignored) {
            // Concurrent delivery already recorded this transaction id
        }
    }

    @Override
    @Transactional(readOnly = true)
    public PaymentResponse getPayment(Integer staffId, Integer paymentId) {
        PaymentEntity payment = findPayment(paymentId);
        checkAccess(staffId, payment.getOrderId());
        return PaymentResponse.from(payment, paymentTenderRepository.findByPaymentIdOrderByIdAsc(paymentId));
    }

    @Override
    @Transactional(readOnly = true)
    public PaymentResponse getPaymentByOrder(Integer staffId, Integer orderId) {
        checkAccess(staffId, orderId);
        PaymentEntity payment = paymentRepository.findByOrderId(orderId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Payment not found for order " + orderId));
        return PaymentResponse.from(payment, paymentTenderRepository.findByPaymentIdOrderByIdAsc(payment.getId()));
    }

    @Override
    @Transactional(readOnly = true)
    public OrderVietQrResponse getOrderVietQr(Integer staffId, Integer orderId, BigDecimal requestedAmount) {
        OrderEntity order = orderRepository.findById(orderId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Order not found: " + orderId));
        branchAccessGuard.check(staffId, order.getBranchId(), Permission.PAYMENT_TAKE);
        if (order.getStatus() != OrderStatus.OPEN && order.getStatus() != OrderStatus.AWAITING_PAYMENT) {
            throw new AppException(ErrorCode.INVALID_STATE, "Order " + order.getCode() + " is " + order.getStatus());
        }
        BigDecimal orderTotal = nz(order.getTotalAmount());
        if (orderTotal.signum() <= 0) {
            throw new AppException(ErrorCode.INVALID_STATE, "Hóa đơn " + order.getCode() + " có tổng tiền bằng 0, không cần tạo mã VietQR");
        }
        BigDecimal targetAmount = requestedAmount == null
            ? orderTotal
            : requestedAmount.setScale(0, java.math.RoundingMode.HALF_UP);
        if (targetAmount.signum() <= 0 || targetAmount.compareTo(orderTotal) > 0) {
            throw new AppException(ErrorCode.INVALID_REQUEST,
                "Số tiền VietQR phải từ 1 đến " + orderTotal.toPlainString());
        }
        boolean paid = paymentRepository.existsByOrderIdAndStatus(order.getId(), PaymentStatus.PAID);
        boolean partial = targetAmount.compareTo(orderTotal) < 0;
        SettingService.BankAccount account = settingService.getBankAccount(order.getBranchId());
        String staticQrUrl = account == null ? settingService.getTransferQrUrl(order.getBranchId()) : null;
        boolean dynamicQr = account != null;
        boolean configured = dynamicQr || staticQrUrl != null;
        String qrUrl = dynamicQr ? Sepay.qrUrl(account, targetAmount, order.getCode()) : staticQrUrl;
        boolean autoConfirm = dynamicQr && sepay.enabled() && !partial;
        return new OrderVietQrResponse(
            order.getId(),
            order.getCode(),
            orderTotal,
            targetAmount,
            order.getCode(),
            configured,
            dynamicQr,
            qrUrl,
            account != null ? account.bank() : null,
            account != null ? account.accountNumber() : null,
            account != null ? account.accountName() : null,
            autoConfirm,
            partial,
            paid,
            order.getTransferClaimedAt()
        );
    }

    @Override
    @Transactional
    public ApprovalRequestEntity requestRefund(Integer staffId, Integer paymentId, BigDecimal amount, String reason,
                                               PaymentMethod method) {
        PaymentEntity payment = findPayment(paymentId);
        // The order lock serialises refund requests on one bill: two requests cannot both take the last amount
        OrderEntity order = orderRepository.findByIdForUpdate(payment.getOrderId())
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Order not found: " + payment.getOrderId()));
        branchAccessGuard.check(staffId, order.getBranchId(), Permission.REFUND_REQUEST);
        if (payment.getStatus() != PaymentStatus.PAID) {
            throw new AppException(ErrorCode.INVALID_STATE, "Payment " + paymentId + " is " + payment.getStatus());
        }
        BigDecimal refundable = payment.getAmount().subtract(refundRepository.heldAmount(paymentId));
        if (refundable.signum() <= 0) {
            throw new AppException(ErrorCode.INVALID_STATE, "Hóa đơn đã được hoàn hết hoặc đang chờ duyệt hoàn tiền");
        }
        BigDecimal value = amount != null ? amount : refundable;
        if (value.signum() <= 0 || value.compareTo(refundable) > 0) {
            throw new AppException(ErrorCode.INVALID_REQUEST,
                "Số tiền hoàn phải từ 1 đến " + refundable.toPlainString() + " (phần còn có thể hoàn)");
        }
        PaymentMethod refundMethod = resolveRefundMethod(payment, value, method);
        LocalDateTime now = LocalDateTime.now();
        com.savoris.entity.RefundEntity refund = new com.savoris.entity.RefundEntity();
        refund.setPaymentId(paymentId);
        refund.setOrderId(order.getId());
        refund.setBranchId(order.getBranchId());
        refund.setAmount(value);
        refund.setMethod(refundMethod);
        refund.setStatus(com.savoris.constant.RefundStatus.REQUESTED);
        refund.setReason(reason.trim());
        refund.setRequestedBy(staffId);
        refund.setRequestedAt(now);
        refund = refundRepository.save(refund);
        ApprovalRequestEntity request = approvalRequestRepository.save(ApprovalRequestEntity.builder()
            .branchId(order.getBranchId())
            .type(ApprovalType.REFUND)
            .orderId(order.getId())
            .paymentId(paymentId)
            .refundId(refund.getId())
            .amount(value)
            .reason(reason.trim())
            .requestedBy(staffId)
            .requestedAt(now)
            .build());
        refund.setApprovalRequestId(request.getId());
        refundRepository.save(refund);
        auditLogger.log(staffId, order.getBranchId(), "APPROVAL_REQUESTED", "APPROVAL", request.getId(), null,
            auditLogger.json(java.util.Map.of("type", "REFUND", "order", order.getCode(), "amount", value,
                "refundable", refundable)), reason.trim());
        return request;
    }

    // Runs once the branch manager approved the refund request (its own transaction, see ApprovalServiceImpl)
    @Override
    @Transactional
    public String executeRefund(Integer deciderId, ApprovalRequestEntity approval) {
        com.savoris.entity.RefundEntity refund = lockRefund(approval);
        if (refund.getStatus() != com.savoris.constant.RefundStatus.REQUESTED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Refund " + refund.getId() + " is " + refund.getStatus());
        }
        PaymentEntity payment = findPayment(refund.getPaymentId());
        orderRepository.findByIdForUpdate(refund.getOrderId()).orElseThrow();
        if (payment.getStatus() != PaymentStatus.PAID) {
            throw new AppException(ErrorCode.INVALID_STATE, "Payment " + payment.getId() + " is " + payment.getStatus());
        }
        LocalDateTime now = LocalDateTime.now();
        refund.setStatus(com.savoris.constant.RefundStatus.APPROVED);
        refund.setDecidedBy(deciderId);
        refund.setDecidedAt(now);
        if (refund.getMethod() == PaymentMethod.CASH) {
            // Attach to the requesting cashier's open session if still open, otherwise the branch's active till
            Integer cashSessionId = (refund.getRequestedBy() != null
                ? cashSessionRepository.findFirstByCashierIdAndClosedAtIsNullOrderByOpenedAtDesc(refund.getRequestedBy())
                    .filter(s -> java.util.Objects.equals(s.getBranchId(), refund.getBranchId()))
                : java.util.Optional.<CashSessionEntity>empty())
                .or(() -> cashSessionRepository.findFirstByBranchIdAndClosedAtIsNullOrderByOpenedAtDesc(refund.getBranchId()))
                .map(CashSessionEntity::getId)
                .orElse(null);
            refund.setCashSessionId(cashSessionId);
            markRefunded(refund, deciderId, null, now);
            return "Đã hoàn " + refund.getAmount().toPlainString() + "đ tiền mặt";
        }
        refund.setStatus(com.savoris.constant.RefundStatus.PROCESSING);
        refundRepository.save(refund);
        return "Chờ chuyển hoàn " + refund.getAmount().toPlainString() + "đ qua " + refund.getMethod()
            + ": thu ngân xác nhận khi ngân hàng báo đã chuyển";
    }

    @Override
    @Transactional
    public void failApprovedRefund(ApprovalRequestEntity approval, String reason) {
        com.savoris.entity.RefundEntity refund = lockRefund(approval);
        if (refund.getStatus() == com.savoris.constant.RefundStatus.REQUESTED || refund.getStatus() == com.savoris.constant.RefundStatus.APPROVED) {
            refund.setStatus(com.savoris.constant.RefundStatus.FAILED);
            refund.setFailureReason(reason != null && reason.length() > 500 ? reason.substring(0, 500) : reason);
            refundRepository.save(refund);
        }
    }

    @Override
    @Transactional
    public void rejectRefund(Integer deciderId, ApprovalRequestEntity approval) {
        com.savoris.entity.RefundEntity refund = lockRefund(approval);
        if (refund.getStatus() == com.savoris.constant.RefundStatus.REQUESTED) {
            refund.setStatus(com.savoris.constant.RefundStatus.REJECTED);
            refund.setDecidedBy(deciderId);
            refund.setDecidedAt(LocalDateTime.now());
            refundRepository.save(refund);
        }
    }

    @Override
    @Transactional
    public com.savoris.dto.response.RefundResponse completeRefund(Integer staffId, Integer refundId, String externalReference) {
        com.savoris.entity.RefundEntity refund = processingRefund(staffId, refundId);
        if (externalReference == null || externalReference.isBlank()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Nhập mã giao dịch hoàn tiền của ngân hàng / máy POS");
        }
        markRefunded(refund, staffId, externalReference.trim(), LocalDateTime.now());
        auditLogger.log(staffId, refund.getBranchId(), "REFUND_COMPLETED", "REFUND", refundId, null,
            auditLogger.json(java.util.Map.of("amount", refund.getAmount(), "reference", refund.getExternalReference())));
        return com.savoris.dto.response.RefundResponse.from(refund);
    }

    @Override
    @Transactional
    public com.savoris.dto.response.RefundResponse failRefund(Integer staffId, Integer refundId, String reason) {
        com.savoris.entity.RefundEntity refund = processingRefund(staffId, refundId);
        if (reason == null || reason.isBlank()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Ghi lý do hoàn tiền không thành công");
        }
        refund.setStatus(com.savoris.constant.RefundStatus.FAILED);
        refund.setFailureReason(reason.trim());
        refundRepository.save(refund);
        auditLogger.log(staffId, refund.getBranchId(), "REFUND_FAILED", "REFUND", refundId, null,
            auditLogger.json(java.util.Map.of("amount", refund.getAmount())), reason.trim());
        return com.savoris.dto.response.RefundResponse.from(refund);
    }

    @Override
    @Transactional(readOnly = true)
    public List<com.savoris.dto.response.RefundResponse> refunds(Integer staffId, Integer paymentId) {
        PaymentEntity payment = findPayment(paymentId);
        checkAccess(staffId, payment.getOrderId());
        return refundRepository.findByPaymentIdOrderByIdAsc(paymentId).stream()
            .map(com.savoris.dto.response.RefundResponse::from).toList();
    }

    private com.savoris.entity.RefundEntity lockRefund(ApprovalRequestEntity approval) {
        if (approval.getRefundId() == null) {
            throw new AppException(ErrorCode.INVALID_STATE, "Approval " + approval.getId() + " has no refund attached");
        }
        return refundRepository.findByIdForUpdate(approval.getRefundId())
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Refund not found: " + approval.getRefundId()));
    }

    private com.savoris.entity.RefundEntity processingRefund(Integer staffId, Integer refundId) {
        com.savoris.entity.RefundEntity refund = refundRepository.findByIdForUpdate(refundId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Refund not found: " + refundId));
        branchAccessGuard.check(staffId, refund.getBranchId(), Permission.PAYMENT_TAKE);
        if (refund.getStatus() != com.savoris.constant.RefundStatus.PROCESSING) {
            throw new AppException(ErrorCode.INVALID_STATE, "Refund " + refundId + " is " + refund.getStatus());
        }
        return refund;
    }

    /**
     * The money is back with the guest. The payment keeps its amount, method and time; only once everything paid has
     * been refunded does it read REFUNDED (and the points earned on the bill are taken back).
     */
    private PaymentMethod resolveRefundMethod(PaymentEntity payment, BigDecimal value, PaymentMethod requestedMethod) {
        List<com.savoris.entity.PaymentTenderEntity> tenders = paymentTenderRepository.findByPaymentIdOrderByIdAsc(payment.getId());
        if (tenders.isEmpty()) {
            if (requestedMethod != null && requestedMethod != payment.getMethod()) {
                throw new AppException(ErrorCode.INVALID_REQUEST,
                    "Hóa đơn thanh toán bằng " + payment.getMethod() + ", không thể hoàn bằng " + requestedMethod);
            }
            return payment.getMethod();
        }
        Map<PaymentMethod, BigDecimal> remainingByMethod = new java.util.LinkedHashMap<>();
        for (com.savoris.entity.PaymentTenderEntity t : tenders) {
            BigDecimal held = nz(refundRepository.sumHeldByPaymentIdAndMethod(payment.getId(), t.getMethod()));
            BigDecimal left = nz(t.getAmount()).subtract(held);
            remainingByMethod.put(t.getMethod(), left.signum() > 0 ? left : BigDecimal.ZERO);
        }
        if (requestedMethod != null) {
            if (!remainingByMethod.containsKey(requestedMethod)) {
                throw new AppException(ErrorCode.INVALID_REQUEST,
                    "Hóa đơn không có phần thanh toán bằng " + requestedMethod);
            }
            BigDecimal remaining = remainingByMethod.get(requestedMethod);
            if (value.compareTo(remaining) > 0) {
                throw new AppException(ErrorCode.INVALID_REQUEST,
                    "Phần hoàn bằng " + requestedMethod + " tối đa còn lại là " + remaining.toPlainString() + "đ");
            }
            return requestedMethod;
        }
        BigDecimal primaryRemaining = remainingByMethod.getOrDefault(payment.getMethod(), BigDecimal.ZERO);
        if (primaryRemaining.compareTo(value) >= 0) {
            return payment.getMethod();
        }
        for (var entry : remainingByMethod.entrySet()) {
            if (entry.getValue().compareTo(value) >= 0) {
                return entry.getKey();
            }
        }
        PaymentMethod suggested = primaryRemaining.signum() > 0 ? payment.getMethod()
            : remainingByMethod.entrySet().stream()
                .filter(e -> e.getValue().signum() > 0)
                .map(Map.Entry::getKey)
                .findFirst()
                .orElse(payment.getMethod());
        BigDecimal suggestedRemaining = remainingByMethod.getOrDefault(suggested, BigDecimal.ZERO);
        throw new AppException(ErrorCode.INVALID_REQUEST,
            "Hóa đơn thanh toán nhiều phương thức: phần " + suggested + " còn lại là " + suggestedRemaining.toPlainString()
                + "đ, vui lòng chọn đúng phương thức và số tiền không vượt phần còn lại");
    }

    private void markRefunded(com.savoris.entity.RefundEntity refund, Integer staffId, String reference, LocalDateTime at) {
        OrderEntity order = orderRepository.findByIdForUpdate(refund.getOrderId()).orElseThrow();
        refund.setStatus(com.savoris.constant.RefundStatus.REFUNDED);
        refund.setRefundedBy(staffId);
        refund.setRefundedAt(at);
        refund.setExternalReference(reference);
        refundRepository.saveAndFlush(refund);
        PaymentEntity payment = findPayment(refund.getPaymentId());
        if (payment.getStatus() != PaymentStatus.REFUNDED
            && refundRepository.refundedAmount(payment.getId()).compareTo(payment.getAmount()) >= 0) {
            if (order.getStatus() == OrderStatus.COMPLETED) {
                loyaltyService.takeBackEarned(order);
            }
            payment.setStatus(PaymentStatus.REFUNDED);
            payment.setRefundedBy(staffId);
            payment.setRefundedAt(at);
            paymentRepository.save(payment);
        }
        log.info("Refund {} of {} on payment {} done by staff {}", refund.getId(), refund.getAmount(), refund.getPaymentId(), staffId);
    }

    private PaymentEntity findPayment(Integer paymentId) {
        return paymentRepository.findById(paymentId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Payment not found: " + paymentId));
    }

    private void checkAccess(Integer staffId, Integer orderId) {
        OrderEntity order = orderRepository.findById(orderId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Order not found: " + orderId));
        branchAccessGuard.check(staffId, order.getBranchId(), Permission.PAYMENT_VIEW);
    }

    // ── Invoices ─────────────────────────────────────────────────────────────────────────────────────────

    @Override
    @Transactional(readOnly = true)
    public List<InvoiceResponse> invoices(Integer staffId, Integer branchId, LocalDate from, LocalDate to) {
        Integer scope = branchAccessGuard.scope(staffId, branchId, Permission.PAYMENT_VIEW);
        LocalDate start = from != null ? from : LocalDate.now();
        LocalDate end = to != null ? to : start;
        List<Object[]> rows = paymentRepository.findWithOrdersPaidBetween(scope, start.atStartOfDay(), end.plusDays(1).atStartOfDay());
        List<PaymentEntity> payments = rows.stream().map(r -> (PaymentEntity) r[0]).toList();
        Map<Integer, String> staffNames = staffRepository.findAllById(payments.stream()
                .flatMap(p -> java.util.stream.Stream.of(p.getReceivedBy(), p.getRefundedBy()))
                .filter(java.util.Objects::nonNull).distinct().toList())
            .stream().collect(Collectors.toMap(StaffEntity::getId, StaffEntity::getFullName, (a, b) -> a));
        Map<Integer, String> branchCodes = branchRepository.findAll().stream()
            .collect(Collectors.toMap(BranchEntity::getId, BranchEntity::getCode, (a, b) -> a));
        Map<Integer, String> tableNames = diningTableRepository.findAllById(rows.stream()
                .map(r -> ((OrderEntity) r[1]).getTableId()).filter(java.util.Objects::nonNull).distinct().toList())
            .stream().collect(Collectors.toMap(DiningTableEntity::getId, DiningTableEntity::getName, (a, b) -> a));
        BigDecimal pointValue = loyaltyService.pointValue();
        List<Integer> paymentIds = payments.stream().map(PaymentEntity::getId).toList();
        Map<Integer, List<com.savoris.entity.RefundEntity>> refundsByPayment = paymentIds.isEmpty() ? Map.of()
            : refundRepository.findByPaymentIdIn(paymentIds).stream()
                .collect(Collectors.groupingBy(com.savoris.entity.RefundEntity::getPaymentId));
        Map<Integer, List<PaymentResponse.TenderLine>> tendersByPayment = paymentIds.isEmpty() ? Map.of()
            : paymentTenderRepository.findByPaymentIdIn(paymentIds).stream()
                .collect(Collectors.groupingBy(com.savoris.entity.PaymentTenderEntity::getPaymentId,
                    Collectors.mapping(PaymentResponse.TenderLine::from, Collectors.toList())));
        return rows.stream().map(r -> {
            PaymentEntity p = (PaymentEntity) r[0];
            OrderEntity o = (OrderEntity) r[1];
            BigDecimal discount = nz(o.getDiscountAmount()).add(nz(o.getManualDiscountAmount()))
                .add(pointValue.multiply(BigDecimal.valueOf(o.getPointsUsed() != null ? o.getPointsUsed() : 0)));
            return new InvoiceResponse(p.getId(), o.getId(), o.getCode(), o.getBranchId(), branchCodes.get(o.getBranchId()),
                o.getType(), o.getTableId() != null ? tableNames.get(o.getTableId()) : null,
                o.getSubtotal(), discount, o.getVatAmount(), p.getAmount(),
                p.getMethod(), p.getStatus(), p.getReferenceCode(),
                p.getReceivedBy(), staffNames.get(p.getReceivedBy()), p.getPaidAt(),
                p.getRefundedAt(), staffNames.get(p.getRefundedBy()),
                refundedOf(p, refundsByPayment.getOrDefault(p.getId(), List.of())),
                refundsByPayment.getOrDefault(p.getId(), List.of()).stream()
                    .filter(x -> x.getStatus() == com.savoris.constant.RefundStatus.REQUESTED
                        || x.getStatus() == com.savoris.constant.RefundStatus.APPROVED
                        || x.getStatus() == com.savoris.constant.RefundStatus.PROCESSING)
                    .map(com.savoris.entity.RefundEntity::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add),
                tendersByPayment.getOrDefault(p.getId(), List.of()));
        }).toList();
    }

    // Legacy payments refunded before refund records existed count in full
    private static BigDecimal refundedOf(PaymentEntity p, List<com.savoris.entity.RefundEntity> refunds) {
        if (refunds.isEmpty()) {
            return p.getStatus() == PaymentStatus.REFUNDED ? p.getAmount() : BigDecimal.ZERO;
        }
        return refunds.stream().filter(x -> x.getStatus() == com.savoris.constant.RefundStatus.REFUNDED)
            .map(com.savoris.entity.RefundEntity::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    // ── Till sessions ────────────────────────────────────────────────────────────────────────────────────

    @Override
    @Transactional
    public CashSessionResponse openCashSession(Integer staffId, BigDecimal openingCash) {
        StaffEntity cashier = branchAccessGuard.staff(staffId);
        Integer cashierBranchId = branchAccessGuard.singleBranch(staffId, Permission.CASH_SESSION);
        if (cashSessionRepository.findFirstByCashierIdAndClosedAtIsNullOrderByOpenedAtDesc(staffId).isPresent()) {
            throw new AppException(ErrorCode.INVALID_STATE, "Ca thu ngân đang mở: chốt ca trước khi mở ca mới");
        }
        CashSessionEntity session;
        try {
            session = cashSessionRepository.saveAndFlush(CashSessionEntity.builder()
                .branchId(cashierBranchId)
                .cashierId(staffId)
                .openedAt(LocalDateTime.now())
                .openingCash(openingCash != null ? openingCash : BigDecimal.ZERO)
                .build());
        } catch (org.springframework.dao.DataIntegrityViolationException ex) {
            throw new AppException(ErrorCode.INVALID_STATE, "Ca thu ngân đang mở: chốt ca trước khi mở ca mới");
        }
        auditLogger.log(staffId, cashierBranchId, "CASH_SESSION_OPENED", "CASH_SESSION", session.getId(), null,
            auditLogger.json(Map.of("openingCash", session.getOpeningCash())));
        return toSession(session, cashier.getFullName());
    }

    @Override
    @Transactional(readOnly = true)
    public CashSessionResponse currentCashSession(Integer staffId) {
        return cashSessionRepository.findFirstByCashierIdAndClosedAtIsNullOrderByOpenedAtDesc(staffId)
            .map(s -> {
                branchAccessGuard.check(staffId, s.getBranchId(), Permission.CASH_SESSION);
                return toSession(s, branchAccessGuard.staff(staffId).getFullName());
            })
            .orElse(null);
    }

    @Override
    @Transactional
    public CashSessionResponse closeCashSession(Integer staffId, BigDecimal countedCash, String note) {
        CashSessionEntity session = cashSessionRepository.findFirstByCashierIdAndClosedAtIsNullOrderByOpenedAtDesc(staffId)
            .orElseThrow(() -> new AppException(ErrorCode.INVALID_STATE, "Chưa mở ca thu ngân"));
        branchAccessGuard.check(staffId, session.getBranchId(), Permission.CASH_SESSION);
        Totals totals = totals(session);
        session.setClosedAt(LocalDateTime.now());
        session.setInvoiceCount(totals.count());
        session.setTotalCash(totals.cash());
        session.setTotalCard(totals.card());
        session.setTotalTransfer(totals.transfer());
        session.setTotalOther(totals.other());
        session.setTotalRefundedCash(totals.refundedCash());
        // Cash in the till: opening float + cash taken − cash handed back for refunds
        session.setExpectedCash(session.getOpeningCash().add(totals.cash()).subtract(totals.refundedCash()));
        session.setCountedCash(countedCash);
        session.setNote(note);
        cashSessionRepository.save(session);
        Map<String, Object> summary = new java.util.LinkedHashMap<>();
        summary.put("invoices", totals.count());
        summary.put("cash", totals.cash());
        summary.put("card", totals.card());
        summary.put("transfer", totals.transfer());
        summary.put("expectedCash", session.getExpectedCash());
        summary.put("countedCash", countedCash);
        auditLogger.log(staffId, session.getBranchId(), "CASH_SESSION_CLOSED", "CASH_SESSION", session.getId(), null,
            auditLogger.json(summary), note);
        return toSession(session, branchAccessGuard.staff(staffId).getFullName());
    }

    @Override
    @Transactional(readOnly = true)
    public List<CashSessionResponse> cashSessions(Integer staffId, Integer branchId, LocalDate from) {
        Integer scope = branchAccessGuard.scope(staffId, branchId, Permission.PAYMENT_VIEW);
        LocalDateTime since = (from != null ? from : LocalDate.now().minusDays(7)).atStartOfDay();
        List<CashSessionEntity> sessions = scope != null
            ? cashSessionRepository.findByBranchIdAndOpenedAtAfterOrderByOpenedAtDesc(scope, since)
            : cashSessionRepository.findByOpenedAtAfterOrderByOpenedAtDesc(since);
        Map<Integer, String> names = staffRepository.findAllById(sessions.stream().map(CashSessionEntity::getCashierId).distinct().toList())
            .stream().collect(Collectors.toMap(StaffEntity::getId, StaffEntity::getFullName, (a, b) -> a));
        return sessions.stream().map(s -> toSession(s, names.get(s.getCashierId()))).toList();
    }

    private record Totals(int count, BigDecimal cash, BigDecimal card, BigDecimal transfer, BigDecimal other, BigDecimal refundedCash) {
    }

    private Totals totals(CashSessionEntity session) {
        List<PaymentEntity> taken = paymentRepository
            .findByReceivedByAndBranchIdAndPaidAtGreaterThanEqual(session.getCashierId(), session.getBranchId(), session.getOpenedAt())
            .stream().filter(p -> session.getClosedAt() == null || p.getPaidAt().isBefore(session.getClosedAt()))
            .filter(p -> p.getStatus() == PaymentStatus.PAID || p.getStatus() == PaymentStatus.REFUNDED)
            .toList();
        BigDecimal cash = BigDecimal.ZERO;
        BigDecimal card = BigDecimal.ZERO;
        BigDecimal transfer = BigDecimal.ZERO;
        BigDecimal other = BigDecimal.ZERO;
        Map<Integer, List<com.savoris.entity.PaymentTenderEntity>> tendersByPayment = taken.isEmpty() ? Map.of()
            : paymentTenderRepository.findByPaymentIdIn(taken.stream().map(PaymentEntity::getId).toList())
                .stream().collect(Collectors.groupingBy(com.savoris.entity.PaymentTenderEntity::getPaymentId));
        for (PaymentEntity p : taken) {
            List<com.savoris.entity.PaymentTenderEntity> splits = tendersByPayment.get(p.getId());
            if (splits != null && !splits.isEmpty()) {
                for (com.savoris.entity.PaymentTenderEntity t : splits) {
                    switch (t.getMethod()) {
                        case CASH -> cash = cash.add(t.getAmount());
                        case CARD -> card = card.add(t.getAmount());
                        case BANK_TRANSFER -> transfer = transfer.add(t.getAmount());
                        default -> other = other.add(t.getAmount());
                    }
                }
            } else {
                switch (p.getMethod()) {
                    case CASH -> cash = cash.add(p.getAmount());
                    case CARD -> card = card.add(p.getAmount());
                    case BANK_TRANSFER -> transfer = transfer.add(p.getAmount());
                    default -> other = other.add(p.getAmount());
                }
            }
        }
        LocalDateTime until = session.getClosedAt() != null ? session.getClosedAt() : LocalDateTime.now().plusSeconds(1);
        BigDecimal sessionRefundedCash = nz(refundRepository.cashRefundedForSession(session.getId()));
        BigDecimal legacyRefundedCash = nz(refundRepository.cashRefundedFromTill(
            session.getCashierId(), session.getBranchId(), session.getOpenedAt(), until));
        BigDecimal refundedCash = sessionRefundedCash.add(legacyRefundedCash);
        return new Totals(taken.size(), cash, card, transfer, other, refundedCash);
    }

    private CashSessionResponse toSession(CashSessionEntity s, String cashierName) {
        boolean open = s.getClosedAt() == null;
        Totals live = open ? totals(s) : new Totals(nzInt(s.getInvoiceCount()), nz(s.getTotalCash()), nz(s.getTotalCard()),
            nz(s.getTotalTransfer()), nz(s.getTotalOther()), nz(s.getTotalRefundedCash()));
        BigDecimal expected = open ? s.getOpeningCash().add(live.cash()).subtract(live.refundedCash()) : nz(s.getExpectedCash());
        BigDecimal difference = s.getCountedCash() != null ? s.getCountedCash().subtract(expected) : null;
        BranchEntity branch = s.getBranchId() != null ? branchRepository.findById(s.getBranchId()).orElse(null) : null;
        return new CashSessionResponse(s.getId(), s.getBranchId(),
            branch != null ? branch.getCode() : null, branch != null ? branch.getName() : null,
            s.getCashierId(), cashierName, s.getOpenedAt(),
            s.getOpeningCash(), s.getClosedAt(), live.count(), live.cash(), live.card(), live.transfer(), live.other(),
            expected, s.getCountedCash(), difference, s.getNote(), live.refundedCash());
    }

    private static BigDecimal nz(BigDecimal value) {
        return value != null ? value : BigDecimal.ZERO;
    }

    private static int nzInt(Integer value) {
        return value != null ? value : 0;
    }
}
