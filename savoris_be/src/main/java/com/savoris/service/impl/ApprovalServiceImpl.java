package com.savoris.service.impl;

import com.savoris.constant.ApprovalStatus;
import com.savoris.constant.ApprovalType;
import com.savoris.dto.response.ApprovalResponse;
import com.savoris.entity.ApprovalRequestEntity;
import com.savoris.entity.DiningTableEntity;
import com.savoris.entity.OrderEntity;
import com.savoris.entity.OrderItemEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.ApprovalRequestRepository;
import com.savoris.repository.DiningTableRepository;
import com.savoris.repository.OrderItemRepository;
import com.savoris.repository.OrderRepository;
import com.savoris.repository.StaffRepository;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Permission;
import com.savoris.service.ApprovalPolicy;
import com.savoris.service.ApprovalService;
import com.savoris.service.AuditLogger;
import com.savoris.service.OrderService;
import com.savoris.service.PaymentService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * The branch manager's approvals: voiding a dish the kitchen already has, a discount above the threshold, a refund.
 * A request is decided once, never by the person who asked, and every step is written to the activity log.
 *
 * <p>Life cycle: REQUESTED (stored PENDING) → APPROVED / REJECTED → EXECUTED / FAILED. The decision, the execution
 * and its outcome run in three transactions: a decision is never lost because carrying it out failed, and a
 * failed execution leaves nothing half done (the request reads FAILED with the reason, the dish goes back to what it
 * was doing, the refund amount is released).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ApprovalServiceImpl implements ApprovalService {

    private final ApprovalRequestRepository approvalRequestRepository;
    private final OrderRepository orderRepository;
    private final OrderItemRepository orderItemRepository;
    private final DiningTableRepository diningTableRepository;
    private final StaffRepository staffRepository;
    private final BranchAccessGuard branchAccessGuard;
    private final ApprovalPolicy approvalPolicy;
    private final OrderService orderService;
    private final PaymentService paymentService;
    private final AuditLogger auditLogger;
    private final org.springframework.transaction.PlatformTransactionManager transactionManager;

    @Override
    @Transactional(readOnly = true)
    public List<ApprovalResponse> list(Integer staffId, Integer branchId, ApprovalStatus status, int days) {
        Integer scope = branchAccessGuard.scope(staffId, branchId, Permission.APPROVAL_VIEW);
        List<ApprovalRequestEntity> rows;
        if (status == ApprovalStatus.PENDING) {
            rows = scope != null
                ? approvalRequestRepository.findByBranchIdAndStatusOrderByRequestedAtAsc(scope, ApprovalStatus.PENDING)
                : approvalRequestRepository.findByStatusOrderByRequestedAtAsc(ApprovalStatus.PENDING);
        } else {
            LocalDateTime since = LocalDateTime.now().minusDays(Math.max(1, days));
            rows = (scope != null
                ? approvalRequestRepository.findByBranchIdAndRequestedAtAfterOrderByRequestedAtDesc(scope, since)
                : approvalRequestRepository.findByRequestedAtAfterOrderByRequestedAtDesc(since))
                .stream().filter(r -> status == null || r.getStatus() == status).toList();
        }
        return views(rows);
    }

    @Override
    @Transactional(readOnly = true)
    public List<ApprovalResponse> mine(Integer staffId, int days) {
        return views(approvalRequestRepository.findByRequestedByAndRequestedAtAfterOrderByRequestedAtDesc(
            staffId, LocalDateTime.now().minusDays(Math.max(1, days))));
    }

    @Override
    public ApprovalResponse approve(Integer staffId, Integer requestId, String note) {
        inNewTransaction(() -> decide(staffId, requestId, true, note));
        String result;
        try {
            result = inNewTransaction(() -> execute(staffId, requestId));
        } catch (RuntimeException failure) {
            String reason = failure.getMessage() != null ? failure.getMessage() : failure.getClass().getSimpleName();
            log.warn("Approval {} approved but could not be carried out: {}", requestId, reason);
            return inNewTransaction(() -> outcome(staffId, requestId, false, reason));
        }
        return inNewTransaction(() -> outcome(staffId, requestId, true, result));
    }

    @Override
    public ApprovalResponse reject(Integer staffId, Integer requestId, String note) {
        if (note == null || note.isBlank()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Hãy ghi lý do từ chối");
        }
        return inNewTransaction(() -> decide(staffId, requestId, false, note));
    }

    /** Step 2: carry out what was approved. Returns what was done. */
    private String execute(Integer staffId, Integer requestId) {
        ApprovalRequestEntity request = approvalRequestRepository.findByIdForUpdate(requestId).orElseThrow();
        if (request.getStatus() != ApprovalStatus.APPROVED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Yêu cầu không ở trạng thái đã duyệt: " + request.getStatus());
        }
        return switch (request.getType()) {
            case VOID_ITEM -> {
                orderService.decideVoid(staffId, request, true);
                yield "Đã hủy món";
            }
            case DISCOUNT -> {
                orderService.applyApprovedDiscount(request);
                yield "Đã áp dụng giảm giá " + request.getDiscountPercent() + "%";
            }
            case REFUND -> paymentService.executeRefund(staffId, request);
        };
    }

    /** Step 3: EXECUTED with what was done, or FAILED with why (undoing what the request held) */
    private ApprovalResponse outcome(Integer staffId, Integer requestId, boolean executed, String result) {
        ApprovalRequestEntity request = approvalRequestRepository.findByIdForUpdate(requestId).orElseThrow();
        if (!executed) {
            try {
                switch (request.getType()) {
                    case VOID_ITEM -> orderService.decideVoid(staffId, request, false);
                    case REFUND -> paymentService.failApprovedRefund(request, result);
                    default -> { }
                }
            } catch (RuntimeException cleanup) {
                log.warn("Approval {}: nothing to undo ({})", requestId, cleanup.getMessage());
            }
        }
        request.setStatus(executed ? ApprovalStatus.EXECUTED : ApprovalStatus.FAILED);
        request.setExecutedAt(LocalDateTime.now());
        request.setExecutionResult(result != null && result.length() > 500 ? result.substring(0, 500) : result);
        approvalRequestRepository.save(request);
        auditLogger.log(staffId, request.getBranchId(), executed ? "APPROVAL_EXECUTED" : "APPROVAL_EXECUTION_FAILED",
            "APPROVAL", requestId, auditLogger.json(Map.of("status", "APPROVED")),
            auditLogger.json(Map.of("status", request.getStatus().name(), "result", request.getExecutionResult())));
        return view(request);
    }

    private <T> T inNewTransaction(java.util.function.Supplier<T> work) {
        org.springframework.transaction.support.TransactionTemplate tx =
            new org.springframework.transaction.support.TransactionTemplate(transactionManager);
        tx.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        return tx.execute(status -> work.get());
    }

    private ApprovalResponse decide(Integer staffId, Integer requestId, boolean approved, String note) {
        ApprovalRequestEntity request = approvalRequestRepository.findByIdForUpdate(requestId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Approval request not found: " + requestId));
        StaffEntity actor = branchAccessGuard.check(staffId, request.getBranchId(), Permission.APPROVAL_DECIDE);
        if (Objects.equals(actor.getId(), request.getRequestedBy())) {
            throw new AppException(ErrorCode.FORBIDDEN, "Không thể tự duyệt yêu cầu của chính mình");
        }
        if (!approvalPolicy.canDecide(actor, request)) {
            throw new AppException(ErrorCode.FORBIDDEN, "Chỉ quản lý của chi nhánh mới duyệt được yêu cầu này");
        }
        if (request.getStatus() != ApprovalStatus.PENDING) {
            throw new AppException(ErrorCode.INVALID_STATE, "Yêu cầu đã được xử lý: " + request.getStatus());
        }

        // A rejection takes effect at once; an approval is carried out in the next step
        if (!approved) {
            switch (request.getType()) {
                case VOID_ITEM -> orderService.decideVoid(staffId, request, false);
                case REFUND -> paymentService.rejectRefund(staffId, request);
                default -> { }
            }
        }

        request.setStatus(approved ? ApprovalStatus.APPROVED : ApprovalStatus.REJECTED);
        request.setDecidedBy(staffId);
        request.setDecidedAt(LocalDateTime.now());
        request.setDecisionNote(note != null && !note.isBlank() ? note.trim() : null);
        approvalRequestRepository.save(request);

        ApprovalResponse view = view(request);
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("type", request.getType().name());
        detail.put("order", view.orderCode());
        detail.put("requestedBy", view.requestedByName());
        detail.put("reason", request.getReason());
        if (request.getType() == ApprovalType.DISCOUNT) {
            detail.put("percent", request.getDiscountPercent());
        } else {
            detail.put("amount", request.getAmount());
        }
        if (request.getType() == ApprovalType.VOID_ITEM) {
            detail.put("dish", view.itemName());
        }
        auditLogger.log(staffId, request.getBranchId(), approved ? "APPROVAL_APPROVED" : "APPROVAL_REJECTED", "APPROVAL",
            request.getId(), auditLogger.json(Map.of("status", "PENDING")), auditLogger.json(detail), request.getDecisionNote());
        if (request.getType() == ApprovalType.REFUND) {
            Map<String, Object> refundBefore = new LinkedHashMap<>();
            refundBefore.put("status", "PENDING");
            refundBefore.put("order", view.orderCode());
            refundBefore.put("amount", request.getAmount());
            refundBefore.put("reason", request.getReason());

            Map<String, Object> refundAfter = new LinkedHashMap<>();
            refundAfter.put("status", approved ? "APPROVED" : "REJECTED");
            refundAfter.put("order", view.orderCode());
            refundAfter.put("amount", request.getAmount());
            refundAfter.put("reason", request.getReason());
            if (request.getDecisionNote() != null) {
                refundBefore.put("note", null);
                refundAfter.put("note", request.getDecisionNote());
            }
            auditLogger.log(staffId, request.getBranchId(), approved ? "REFUND_APPROVED" : "REFUND_REJECTED", "REFUND",
                request.getId(), auditLogger.json(refundBefore), auditLogger.json(refundAfter), request.getDecisionNote());
        }
        log.info("Approval {} ({}) {} by staff {}", request.getId(), request.getType(), request.getStatus(), staffId);
        return view;
    }

    @Override
    public ApprovalResponse view(ApprovalRequestEntity request) {
        return views(List.of(request)).get(0);
    }

    // One query per kind of related row, whatever the number of requests
    private List<ApprovalResponse> views(List<ApprovalRequestEntity> rows) {
        if (rows.isEmpty()) {
            return List.of();
        }
        Map<Integer, OrderEntity> orders = byId(orderRepository.findAllById(ids(rows, ApprovalRequestEntity::getOrderId)), OrderEntity::getId);
        Map<Integer, OrderItemEntity> items = byId(orderItemRepository.findAllById(ids(rows, ApprovalRequestEntity::getOrderItemId)), OrderItemEntity::getId);
        Map<Integer, DiningTableEntity> tables = byId(diningTableRepository.findAllById(orders.values().stream()
            .map(OrderEntity::getTableId).filter(Objects::nonNull).distinct().toList()), DiningTableEntity::getId);
        List<Integer> people = rows.stream().flatMap(r -> java.util.stream.Stream.of(r.getRequestedBy(), r.getDecidedBy()))
            .filter(Objects::nonNull).distinct().toList();
        Map<Integer, StaffEntity> staff = byId(staffRepository.findAllById(people), StaffEntity::getId);

        return rows.stream().map(r -> {
            OrderEntity order = r.getOrderId() != null ? orders.get(r.getOrderId()) : null;
            OrderItemEntity item = r.getOrderItemId() != null ? items.get(r.getOrderItemId()) : null;
            DiningTableEntity table = order != null && order.getTableId() != null ? tables.get(order.getTableId()) : null;
            StaffEntity asker = staff.get(r.getRequestedBy());
            StaffEntity decider = r.getDecidedBy() != null ? staff.get(r.getDecidedBy()) : null;
            return new ApprovalResponse(r.getId(), r.getBranchId(), r.getType(), r.getStatus(),
                r.getOrderId(), order != null ? order.getCode() : null, table != null ? table.getName() : null,
                r.getOrderItemId(), item != null ? item.getItemName() : null, item != null ? item.getQuantity() : null,
                r.getPaymentId(), r.getDiscountPercent(), r.getAmount(), r.getReason(),
                r.getRequestedBy(), asker != null ? asker.getFullName() : null, asker != null ? asker.getRole().name() : null,
                r.getRequestedAt(), r.getDecidedBy(), decider != null ? decider.getFullName() : null, r.getDecidedAt(),
                r.getDecisionNote(), r.getExecutedAt(), r.getExecutionResult(), r.getRefundId());
        }).toList();
    }

    private static List<Integer> ids(List<ApprovalRequestEntity> rows, Function<ApprovalRequestEntity, Integer> key) {
        return rows.stream().map(key).filter(Objects::nonNull).distinct().toList();
    }

    private static <T> Map<Integer, T> byId(Collection<T> rows, Function<T, Integer> key) {
        return rows.stream().collect(Collectors.toMap(key, Function.identity(), (a, b) -> a));
    }
}
