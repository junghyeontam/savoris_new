package com.savoris.service.impl;

import com.savoris.constant.KitchenStation;

import com.savoris.constant.KitchenLoadStatus;
import com.savoris.constant.OrderItemStatus;
import com.savoris.constant.OrderStatus;
import com.savoris.dto.response.BranchLoadResponse;
import com.savoris.dto.response.KitchenTicketResponse;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.OrderEntity;
import com.savoris.entity.OrderItemEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.OrderItemRepository;
import com.savoris.repository.OrderRepository;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Permission;
import com.savoris.notification.TakeawayNotifier;
import com.savoris.service.InventoryService;
import com.savoris.service.KitchenService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class KitchenServiceImpl implements KitchenService {

    private static final List<OrderItemStatus> QUEUE_STATUSES =
        List.of(OrderItemStatus.PENDING, OrderItemStatus.COOKING, OrderItemStatus.VOID_REQUESTED, OrderItemStatus.READY);
    private static final List<OrderItemStatus> ACTIVE_STATUSES =
        List.of(OrderItemStatus.PENDING, OrderItemStatus.COOKING);
    private static final int THROUGHPUT_WINDOW_MINUTES = 30;
    // Too few finished dishes say nothing about kitchen speed; better no estimate than a wild one
    private static final int MIN_SAMPLE_PORTIONS = 5;
    private static final int MIN_SAMPLE_MINUTES = 5;
    private static final int BUSY_PERCENT = 70;

    private final OrderItemRepository orderItemRepository;
    private final OrderRepository orderRepository;
    private final BranchRepository branchRepository;
    private final BranchAccessGuard branchAccessGuard;
    private final InventoryService inventoryService;
    private final TakeawayNotifier takeawayNotifier;
    private final com.savoris.repository.DiningTableRepository diningTableRepository;
    private final com.savoris.service.BranchMenuService branchMenuService;
    private final com.savoris.service.AuditLogger auditLogger;

    /** A dish waiting longer than this shows as LATE on the kitchen screen */
    @Value("${savoris.kitchen.late-minutes:20}")
    private int lateMinutes;

    @Value("${savoris.kitchen.default-capacity:40}")
    private int defaultCapacity;

    @Override
    @Transactional(readOnly = true)
    public List<KitchenTicketResponse> getQueue(Integer staffId, Integer branchId, KitchenStation station, boolean includeCancelled) {
        branchAccessGuard.check(staffId, branchId, Permission.KITCHEN_VIEW);

        LocalDateTime now = LocalDateTime.now();
        List<OrderItemEntity> items = new java.util.ArrayList<>(station == null
            ? orderItemRepository.findKitchenQueue(branchId, QUEUE_STATUSES)
            : orderItemRepository.findStationQueue(branchId, QUEUE_STATUSES, station));
        if (includeCancelled) {
            LocalDateTime cutoff = now.minusMinutes(30);
            items.addAll(station == null
                ? orderItemRepository.findRecentCancelledKitchenItems(branchId, cutoff)
                : orderItemRepository.findRecentCancelledStationItems(branchId, station, cutoff));
        }
        Map<Integer, OrderEntity> orders = orderRepository
            .findAllById(items.stream().map(OrderItemEntity::getOrderId).distinct().toList())
            .stream()
            .collect(Collectors.toMap(OrderEntity::getId, Function.identity()));

        Map<Integer, String> tableNames = diningTableRepository.findByBranchId(branchId).stream()
            .collect(Collectors.toMap(com.savoris.entity.DiningTableEntity::getId, com.savoris.entity.DiningTableEntity::getName, (a, b) -> a));
        return items.stream()
            .map(item -> {
                KitchenTicketResponse ticket = KitchenTicketResponse.from(item, orders.get(item.getOrderId()), now);
                ticket.setTableName(ticket.getTableId() != null ? tableNames.get(ticket.getTableId()) : null);
                return withPriority(ticket);
            })
            .toList();
    }

    @Override
    @Transactional
    public KitchenTicketResponse reportIssue(Integer staffId, Integer itemId, com.savoris.constant.KitchenIssueType type, String note) {
        OrderItemEntity item = orderItemRepository.findById(itemId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Order item not found: " + itemId));
        OrderEntity order = orderRepository.findByIdForUpdate(item.getOrderId())
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Order not found: " + item.getOrderId()));
        branchAccessGuard.check(staffId, order.getBranchId(), Permission.KITCHEN_WORK);
        if (order.getStatus() == OrderStatus.AWAITING_PAYMENT) {
            throw new AppException(ErrorCode.INVALID_STATE, "Order " + order.getCode() + " has not been paid yet");
        }
        if (order.getStatus() != OrderStatus.OPEN) {
            throw new AppException(ErrorCode.INVALID_STATE, "Order " + order.getCode() + " is already " + order.getStatus());
        }
        if (!Boolean.TRUE.equals(item.getNeedsKitchen())) {
            throw new AppException(ErrorCode.INVALID_STATE, "Món làm sẵn không thuộc màn hình bếp");
        }
        if (item.getStatus() != OrderItemStatus.PENDING && item.getStatus() != OrderItemStatus.COOKING) {
            throw new AppException(ErrorCode.INVALID_STATE, item.getItemName() + " is already " + item.getStatus());
        }
        if (type == null) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Chọn loại sự cố");
        }
        if ((type == com.savoris.constant.KitchenIssueType.CANNOT_PREPARE || type == com.savoris.constant.KitchenIssueType.OTHER)
            && (note == null || note.isBlank())) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Ghi rõ vấn đề để phục vụ báo khách");
        }
        LocalDateTime now = LocalDateTime.now();
        item.setIssueType(type);
        item.setIssueNote(note == null || note.isBlank() ? null : note.trim());
        item.setIssueReportedBy(staffId);
        item.setIssueReportedAt(now);
        item.setIssueResolvedAt(null);
        orderItemRepository.save(item);
        if (type == com.savoris.constant.KitchenIssueType.OUT_OF_STOCK) {
            // Nobody orders it again until the kitchen has the ingredient back
            branchMenuService.setAvailability(staffId, order.getBranchId(), item.getMenuItemId(), false);
            auditLogger.log(staffId, order.getBranchId(), "MENU_ITEM_SOLD_OUT", "MENU_ITEM", item.getMenuItemId(),
                null, auditLogger.json(java.util.Map.of("available", false, "source", "KITCHEN_ISSUE")), item.getItemName());
        }
        auditLogger.log(staffId, order.getBranchId(), "KITCHEN_ISSUE_REPORTED", "ORDER_ITEM", itemId, null,
            auditLogger.json(java.util.Map.of("type", type.name(), "dish", item.getItemName(), "order", order.getCode())), item.getIssueNote());
        log.info("Kitchen issue {} on {} (order {}) by staff {}", type, item.getItemName(), order.getCode(), staffId);
        return withPriority(withTableName(KitchenTicketResponse.from(item, order, now), order));
    }

    @Override
    @Transactional
    public KitchenTicketResponse resolveIssue(Integer staffId, Integer itemId) {
        OrderItemEntity item = orderItemRepository.findById(itemId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Order item not found: " + itemId));
        OrderEntity order = orderRepository.findByIdForUpdate(item.getOrderId())
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Order not found: " + item.getOrderId()));
        branchAccessGuard.checkAny(staffId, order.getBranchId(), Permission.KITCHEN_WORK, Permission.SERVE);
        if (order.getStatus() == OrderStatus.AWAITING_PAYMENT) {
            throw new AppException(ErrorCode.INVALID_STATE, "Order " + order.getCode() + " has not been paid yet");
        }
        if (order.getStatus() != OrderStatus.OPEN) {
            throw new AppException(ErrorCode.INVALID_STATE, "Order " + order.getCode() + " is already " + order.getStatus());
        }
        if (item.getIssueType() == null || item.getIssueResolvedAt() != null) {
            throw new AppException(ErrorCode.INVALID_STATE, "Món này không có sự cố đang mở");
        }
        LocalDateTime now = LocalDateTime.now();
        item.setIssueResolvedAt(now);
        orderItemRepository.save(item);
        auditLogger.log(staffId, order.getBranchId(), "KITCHEN_ISSUE_RESOLVED", "ORDER_ITEM", itemId, null,
            auditLogger.json(java.util.Map.of("type", item.getIssueType().name())));
        return withPriority(withTableName(KitchenTicketResponse.from(item, order, now), order));
    }

    private KitchenTicketResponse withTableName(KitchenTicketResponse ticket, OrderEntity order) {
        if (order.getTableId() != null) {
            diningTableRepository.findById(order.getTableId())
                .ifPresent(t -> ticket.setTableName(t.getName()));
        }
        return ticket;
    }

    /** LATE once a dish waits past the limit, unless a reported problem already marks it */
    private KitchenTicketResponse withPriority(KitchenTicketResponse ticket) {
        if (!"ISSUE".equals(ticket.getPriority()) && ticket.getWaitingMinutes() >= lateMinutes
            && (ticket.getStatus() == OrderItemStatus.PENDING || ticket.getStatus() == OrderItemStatus.COOKING)) {
            ticket.setPriority("LATE");
        }
        return ticket;
    }

    @Override
    @Transactional
    public KitchenTicketResponse startCooking(Integer staffId, Integer itemId) {
        return move(staffId, itemId, OrderItemStatus.PENDING, OrderItemStatus.COOKING);
    }

    @Override
    @Transactional
    public KitchenTicketResponse markReady(Integer staffId, Integer itemId) {
        return markReadyDirect(staffId, itemId);
    }

    private KitchenTicketResponse markReadyDirect(Integer staffId, Integer itemId) {
        OrderItemEntity item = orderItemRepository.findById(itemId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Order item not found: " + itemId));
        OrderEntity order = orderRepository.findByIdForUpdate(item.getOrderId())
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Order not found: " + item.getOrderId()));
        branchAccessGuard.check(staffId, order.getBranchId(), Permission.KITCHEN_WORK);
        if (order.getStatus() == OrderStatus.AWAITING_PAYMENT) {
            throw new AppException(ErrorCode.INVALID_STATE, "Order " + order.getCode() + " has not been paid yet");
        }
        if (order.getStatus() != OrderStatus.OPEN) {
            throw new AppException(ErrorCode.INVALID_STATE, "Order " + order.getCode() + " is already " + order.getStatus());
        }
        if (!Boolean.TRUE.equals(item.getNeedsKitchen())) {
            throw new AppException(ErrorCode.INVALID_STATE, "Món làm sẵn không qua quy trình nấu của bếp");
        }
        OrderItemStatus from = item.getStatus();
        if (from != OrderItemStatus.PENDING && from != OrderItemStatus.COOKING) {
            throw new AppException(ErrorCode.INVALID_STATE, "Item " + itemId + " is not PENDING or COOKING anymore");
        }

        // Atomic check-and-update: when two cooks tap the same dish, exactly one wins
        LocalDateTime now = LocalDateTime.now();
        if (orderItemRepository.transition(itemId, from, OrderItemStatus.READY, now) == 0) {
            throw new AppException(ErrorCode.INVALID_STATE, "Item " + itemId + " is not " + from + " anymore");
        }

        OrderItemEntity updated = orderItemRepository.findById(itemId).orElseThrow();
        if (from == OrderItemStatus.PENDING) {
            updated.setCookedBy(staffId);
            inventoryService.deductForDish(order.getBranchId(), updated, staffId);
        }
        updated.setReadyAt(now);
        if (updated.getIssueType() != null && updated.getIssueResolvedAt() == null) {
            updated.setIssueResolvedAt(now);
        }
        orderItemRepository.save(updated);
        syncTakeawayStageAfterDishReady(order, staffId, now);
        takeawayNotifier.notifyIfReady(order);

        log.info("Order item {} of order {}: {} -> READY by staff {}", itemId, order.getCode(), from, staffId);
        return withPriority(withTableName(KitchenTicketResponse.from(updated, order, now), order));
    }

    private void syncTakeawayStageAfterDishReady(OrderEntity order, Integer staffId, LocalDateTime now) {
        if (order.getType() != com.savoris.constant.OrderType.TAKEAWAY
            || order.getStatus() != com.savoris.constant.OrderStatus.OPEN) {
            return;
        }
        String prevStage = order.getTakeawayStage() != null ? order.getTakeawayStage().name() : "";
        List<OrderItemEntity> active = orderItemRepository.findByOrderId(order.getId()).stream()
            .filter(i -> i.getStatus() != OrderItemStatus.CANCELLED)
            .toList();
        boolean allReady = !active.isEmpty() && active.stream()
            .allMatch(i -> i.getStatus() == OrderItemStatus.READY || i.getStatus() == OrderItemStatus.SERVED);
        if (allReady) {
            if (order.getTakeawayStage() != com.savoris.constant.TakeawayStage.READY_FOR_PICKUP
                && order.getTakeawayStage() != com.savoris.constant.TakeawayStage.COMPLETED) {
                order.setTakeawayStage(com.savoris.constant.TakeawayStage.READY_FOR_PICKUP);
                if (order.getReadyForPickupAt() == null) {
                    order.setReadyForPickupAt(now);
                }
                orderRepository.save(order);
                auditLogger.log(staffId, order.getBranchId(), "TAKEAWAY_READY_FOR_PICKUP", "ORDER", order.getId(),
                    auditLogger.json(Map.of("stage", prevStage)),
                    auditLogger.json(Map.of("code", order.getCode(), "stage", com.savoris.constant.TakeawayStage.READY_FOR_PICKUP.name())));
            }
        } else if (order.getTakeawayStage() == null
            || order.getTakeawayStage() == com.savoris.constant.TakeawayStage.PENDING
            || order.getTakeawayStage() == com.savoris.constant.TakeawayStage.CONFIRMED) {
            order.setTakeawayStage(com.savoris.constant.TakeawayStage.PREPARING);
            orderRepository.save(order);
            auditLogger.log(staffId, order.getBranchId(), "TAKEAWAY_PREPARING", "ORDER", order.getId(),
                auditLogger.json(Map.of("stage", prevStage)),
                auditLogger.json(Map.of("code", order.getCode(), "stage", com.savoris.constant.TakeawayStage.PREPARING.name())));
        }
    }

    @Override
    @Transactional
    public KitchenTicketResponse markServed(Integer staffId, Integer itemId) {
        return move(staffId, itemId, OrderItemStatus.READY, OrderItemStatus.SERVED);
    }

    private KitchenTicketResponse move(Integer staffId, Integer itemId, OrderItemStatus from, OrderItemStatus to) {
        OrderItemEntity item = orderItemRepository.findById(itemId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Order item not found: " + itemId));
        OrderEntity order = orderRepository.findByIdForUpdate(item.getOrderId())
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Order not found: " + item.getOrderId()));
        if (to == OrderItemStatus.SERVED) {
            if (order.getType() == com.savoris.constant.OrderType.DINE_IN) {
                branchAccessGuard.check(staffId, order.getBranchId(), Permission.SERVE);
            } else {
                branchAccessGuard.checkAny(staffId, order.getBranchId(), Permission.SERVE, Permission.PAYMENT_TAKE);
            }
        } else {
            branchAccessGuard.check(staffId, order.getBranchId(), Permission.KITCHEN_WORK);
        }
        if (order.getStatus() == OrderStatus.AWAITING_PAYMENT) {
            throw new AppException(ErrorCode.INVALID_STATE, "Order " + order.getCode() + " has not been paid yet");
        }
        if (order.getStatus() != OrderStatus.OPEN) {
            throw new AppException(ErrorCode.INVALID_STATE, "Order " + order.getCode() + " is already " + order.getStatus());
        }
        if (to != OrderItemStatus.SERVED && !Boolean.TRUE.equals(item.getNeedsKitchen())) {
            throw new AppException(ErrorCode.INVALID_STATE, "Món làm sẵn không qua quy trình nấu của bếp");
        }

        // Atomic check-and-update: when two cooks tap the same dish, exactly one wins
        LocalDateTime now = LocalDateTime.now();
        if (orderItemRepository.transition(itemId, from, to, now) == 0) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "Item " + itemId + " is not " + from + " anymore");
        }

        OrderItemEntity updated = orderItemRepository.findById(itemId).orElseThrow();
        switch (to) {
            case COOKING -> {
                updated.setCookedBy(staffId);
                inventoryService.deductForDish(order.getBranchId(), updated, staffId);
                if (order.getType() == com.savoris.constant.OrderType.TAKEAWAY
                    && (order.getTakeawayStage() == null
                        || order.getTakeawayStage() == com.savoris.constant.TakeawayStage.PENDING
                        || order.getTakeawayStage() == com.savoris.constant.TakeawayStage.CONFIRMED)) {
                    String prevStage = order.getTakeawayStage() != null ? order.getTakeawayStage().name() : "";
                    order.setTakeawayStage(com.savoris.constant.TakeawayStage.PREPARING);
                    orderRepository.save(order);
                    auditLogger.log(staffId, order.getBranchId(), "TAKEAWAY_PREPARING", "ORDER", order.getId(),
                        auditLogger.json(Map.of("stage", prevStage)),
                        auditLogger.json(Map.of("code", order.getCode(), "stage", com.savoris.constant.TakeawayStage.PREPARING.name(), "dish", updated.getItemName())));
                }
            }
            case READY -> {
                updated.setReadyAt(now);
                if (updated.getIssueType() != null && updated.getIssueResolvedAt() == null) {
                    updated.setIssueResolvedAt(now);
                }
            }
            case SERVED -> {
                updated.setServedBy(staffId);
                if (updated.getIssueType() != null && updated.getIssueResolvedAt() == null) {
                    updated.setIssueResolvedAt(now);
                }
            }
            default -> { }
        }
        orderItemRepository.save(updated);
        if (to == OrderItemStatus.READY) {
            syncTakeawayStageAfterDishReady(order, staffId, now);
            takeawayNotifier.notifyIfReady(order);
        }

        log.info("Order item {} of order {}: {} -> {} by staff {}", itemId, order.getCode(), from, to, staffId);
        return withPriority(withTableName(KitchenTicketResponse.from(updated, order, now), order));
    }

    @Override
    @Transactional(readOnly = true)
    public BranchLoadResponse getLoad(Integer staffId, Integer branchId) {
        branchAccessGuard.checkAny(staffId, branchId,
            Permission.KITCHEN_VIEW, Permission.ORDER_TAKE, Permission.TAKEAWAY_MANAGE, Permission.PAYMENT_TAKE);
        BranchEntity branch = branchRepository.findById(branchId)
            .orElseThrow(() -> new AppException(ErrorCode.BRANCH_NOT_FOUND));
        return computeLoad(branch);
    }

    @Override
    @Transactional(readOnly = true)
    public BranchLoadResponse computeLoad(BranchEntity branch) {
        long pending = orderItemRepository.sumQuantityByBranchAndStatus(branch.getId(), List.of(OrderItemStatus.PENDING));
        long cooking = orderItemRepository.sumQuantityByBranchAndStatus(branch.getId(), List.of(OrderItemStatus.COOKING));
        Object[] ready = orderItemRepository.readyStatsSince(branch.getId(), throughputWindowStart()).get(0);
        return buildLoad(branch, pending, cooking, ((Number) ready[0]).longValue(), (LocalDateTime) ready[1]);
    }

    @Override
    @Transactional(readOnly = true)
    public Map<Integer, BranchLoadResponse> computeLoadOfBranches(List<BranchEntity> branches) {
        Map<Integer, Long> pending = new HashMap<>();
        Map<Integer, Long> cooking = new HashMap<>();
        for (Object[] row : orderItemRepository.sumQuantityByStatusGroupByBranch(ACTIVE_STATUSES)) {
            Map<Integer, Long> target = row[1] == OrderItemStatus.PENDING ? pending : cooking;
            target.put((Integer) row[0], ((Number) row[2]).longValue());
        }
        Map<Integer, Object[]> readyRecently = new HashMap<>();
        for (Object[] row : orderItemRepository.readyStatsSinceGroupByBranch(throughputWindowStart())) {
            readyRecently.put((Integer) row[0], row);
        }

        Map<Integer, BranchLoadResponse> result = new HashMap<>();
        for (BranchEntity branch : branches) {
            Integer id = branch.getId();
            Object[] ready = readyRecently.get(id);
            result.put(id, buildLoad(branch, pending.getOrDefault(id, 0L), cooking.getOrDefault(id, 0L),
                ready != null ? ((Number) ready[1]).longValue() : 0L, ready != null ? (LocalDateTime) ready[2] : null));
        }
        return result;
    }

    private LocalDateTime throughputWindowStart() {
        return LocalDateTime.now().minusMinutes(THROUGHPUT_WINDOW_MINUTES);
    }

    private BranchLoadResponse buildLoad(BranchEntity branch, long pending, long cooking,
                                         long readyRecently, LocalDateTime firstReadyAt) {
        int capacity = Math.max(1, branch.getKitchenCapacity() != null ? branch.getKitchenCapacity() : defaultCapacity);
        long active = pending + cooking;
        int loadPercent = (int) (active * 100 / capacity);

        // Wait = portions ahead in the queue / kitchen speed, where speed = portions finished per minute
        // over the time the kitchen has actually been finishing dishes (5 to 30 minutes)
        Integer waitMinutes;
        if (active == 0) {
            waitMinutes = 0;
        } else if (readyRecently < MIN_SAMPLE_PORTIONS || firstReadyAt == null) {
            waitMinutes = null;
        } else {
            long workedMinutes = Duration.between(firstReadyAt, LocalDateTime.now()).toMinutes();
            long sampleMinutes = Math.max(MIN_SAMPLE_MINUTES, Math.min(THROUGHPUT_WINDOW_MINUTES, workedMinutes));
            waitMinutes = (int) Math.ceil(active * (double) sampleMinutes / readyRecently);
        }

        KitchenLoadStatus status = loadPercent >= 100 ? KitchenLoadStatus.OVERLOADED
            : loadPercent >= BUSY_PERCENT ? KitchenLoadStatus.BUSY
            : KitchenLoadStatus.NORMAL;

        return new BranchLoadResponse(branch.getId(), pending, cooking, capacity, loadPercent, readyRecently,
            waitMinutes, status, status != KitchenLoadStatus.OVERLOADED);
    }
}
