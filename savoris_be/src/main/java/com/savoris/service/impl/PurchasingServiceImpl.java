package com.savoris.service.impl;

import com.savoris.constant.PayableStatus;
import com.savoris.constant.PhoneNumbers;
import com.savoris.constant.PurchaseOrderStatus;
import com.savoris.constant.StockMovementType;
import com.savoris.dto.request.CreateIngredientRequest;
import com.savoris.dto.request.CreatePurchaseOrderRequest;
import com.savoris.dto.request.CreateSupplierRequest;
import com.savoris.dto.request.DirectReceiveRequest;
import com.savoris.dto.request.ReceivePurchaseOrderRequest;
import com.savoris.dto.request.RecordSupplierPaymentRequest;
import com.savoris.dto.response.IngredientResponse;
import com.savoris.dto.response.PurchaseOrderResponse;
import com.savoris.dto.response.SupplierPaymentResponse;
import com.savoris.dto.response.SupplierResponse;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.IngredientEntity;
import com.savoris.entity.InventoryBatchEntity;
import com.savoris.entity.PurchaseOrderEntity;
import com.savoris.entity.PurchaseOrderItemEntity;
import com.savoris.entity.StockMovementEntity;
import com.savoris.entity.SupplierEntity;
import com.savoris.entity.SupplierPaymentEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.IngredientRepository;
import com.savoris.repository.InventoryBatchRepository;
import com.savoris.repository.PurchaseOrderItemRepository;
import com.savoris.repository.PurchaseOrderRepository;
import com.savoris.repository.StockMovementRepository;
import com.savoris.repository.SupplierPaymentRepository;
import com.savoris.repository.SupplierRepository;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Permission;
import com.savoris.service.AuditLogger;
import com.savoris.service.InventoryService;
import com.savoris.service.OrderCodeGenerator;
import com.savoris.service.PurchasingService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Buying ingredients: a purchase order is drafted (DRAFT), approved and sent to the supplier (ORDERED),
 * received in one or multiple deliveries (PARTIALLY_RECEIVED -> RECEIVED) creating FEFO batches and updating
 * branch weighted average cost, and paid against supplier accounts payable (UNPAID -> PARTIAL -> PAID).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PurchasingServiceImpl implements PurchasingService {

    private static final String WALK_IN_SUPPLIER_NAME = "Mua lẻ trực tiếp";
    private static final Set<String> PAYMENT_METHODS = Set.of("CASH", "BANK_TRANSFER", "CARD", "OTHER");

    private final SupplierRepository supplierRepository;
    private final IngredientRepository ingredientRepository;
    private final PurchaseOrderRepository purchaseOrderRepository;
    private final PurchaseOrderItemRepository purchaseOrderItemRepository;
    private final SupplierPaymentRepository supplierPaymentRepository;
    private final InventoryBatchRepository batchRepository;
    private final BranchRepository branchRepository;
    private final StockMovementRepository stockMovementRepository;
    private final InventoryService inventoryService;
    private final BranchAccessGuard branchAccessGuard;
    private final OrderCodeGenerator codeGenerator;
    private final AuditLogger auditLogger;

    // ---------------------------------------------------------------- suppliers

    @Override
    @Transactional
    public SupplierResponse createSupplier(Integer actorId, CreateSupplierRequest request) {
        SupplierEntity supplier = new SupplierEntity();
        supplier.setIsActive(true);
        SupplierResponse saved = saveSupplier(supplier, request);
        auditLogger.log(actorId, null, "SUPPLIER_CREATED", "SUPPLIER", saved.getId(), null, auditLogger.json(saved));
        return saved;
    }

    @Override
    @Transactional
    public SupplierResponse updateSupplier(Integer actorId, Integer supplierId, CreateSupplierRequest request) {
        SupplierEntity supplier = findSupplier(supplierId);
        String before = auditLogger.json(SupplierResponse.from(supplier));
        SupplierResponse saved = saveSupplier(supplier, request);
        auditLogger.log(actorId, null, "SUPPLIER_UPDATED", "SUPPLIER", supplierId, before, auditLogger.json(saved));
        return saved;
    }

    private SupplierResponse saveSupplier(SupplierEntity supplier, CreateSupplierRequest request) {
        supplier.setName(request.getName().trim());
        supplier.setPhone(PhoneNumbers.normalizeOptional(request.getPhone()));
        String email = request.getEmail() != null && !request.getEmail().isBlank()
            ? request.getEmail().trim().toLowerCase(Locale.ROOT)
            : null;
        supplier.setEmail(email);
        supplier.setAddress(request.getAddress());
        supplier.setTaxCode(request.getTaxCode());
        return SupplierResponse.from(supplierRepository.save(supplier));
    }

    @Override
    @Transactional
    public SupplierResponse deactivateSupplier(Integer actorId, Integer supplierId) {
        SupplierEntity supplier = findSupplier(supplierId);
        String before = auditLogger.json(SupplierResponse.from(supplier));
        supplier.setIsActive(false);
        SupplierResponse saved = SupplierResponse.from(supplierRepository.save(supplier));
        auditLogger.log(actorId, null, "SUPPLIER_DEACTIVATED", "SUPPLIER", supplierId, before, auditLogger.json(saved));
        return saved;
    }

    @Override
    @Transactional(readOnly = true)
    public List<SupplierResponse> getSuppliers() {
        return supplierRepository.findByIsActiveTrueOrderByName().stream().map(SupplierResponse::from).toList();
    }

    // ---------------------------------------------------------------- ingredients

    @Override
    @Transactional
    public IngredientResponse createIngredient(Integer actorId, CreateIngredientRequest request) {
        if (ingredientRepository.findByCode(request.getCode()).isPresent()) {
            throw new AppException(ErrorCode.DUPLICATE_CODE, "Ingredient code already exists: " + request.getCode());
        }
        IngredientEntity ingredient = new IngredientEntity();
        ingredient.setCode(request.getCode());
        ingredient.setName(request.getName());
        ingredient.setUnit(request.getUnit());
        ingredient.setMinStock(request.getMinStock() != null ? request.getMinStock() : BigDecimal.ZERO);
        IngredientResponse saved = IngredientResponse.from(ingredientRepository.save(ingredient));
        auditLogger.log(actorId, null, "INGREDIENT_CREATED", "INGREDIENT", saved.getId(), null, auditLogger.json(saved));
        return saved;
    }

    @Override
    @Transactional(readOnly = true)
    public List<IngredientResponse> getIngredients() {
        return ingredientRepository.findAll().stream().map(IngredientResponse::from).toList();
    }

    // ---------------------------------------------------------------- purchase orders

    @Override
    @Transactional
    public PurchaseOrderResponse createPurchaseOrder(Integer staffId, CreatePurchaseOrderRequest request) {
        branchAccessGuard.check(staffId, request.getBranchId(), Permission.STOCK_MANAGE);
        if (!branchRepository.existsById(request.getBranchId())) {
            throw new AppException(ErrorCode.BRANCH_NOT_FOUND);
        }
        SupplierEntity supplier = findSupplier(request.getSupplierId());
        if (!Boolean.TRUE.equals(supplier.getIsActive())) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Supplier " + supplier.getName() + " is no longer active");
        }
        List<Integer> ingredientIds = request.getItems().stream().map(CreatePurchaseOrderRequest.Item::getIngredientId).toList();
        validateOrderItems(request.getItems());

        PurchaseOrderEntity order = new PurchaseOrderEntity();
        order.setCode(codeGenerator.nextPurchase(request.getBranchId()));
        order.setBranchId(request.getBranchId());
        order.setSupplierId(supplier.getId());
        order.setStatus(PurchaseOrderStatus.DRAFT);
        order.setNote(request.getNote());
        order.setCreatedBy(staffId);
        order.setTotalAmount(computeOrderTotal(request.getItems()));
        order.setReceivedAmount(BigDecimal.ZERO);
        order.setPaidAmount(BigDecimal.ZERO);
        order.setPaymentStatus(PayableStatus.UNPAID);
        PurchaseOrderEntity saved = purchaseOrderRepository.save(order);

        saveOrderItems(saved.getId(), request.getItems(), false);
        auditLogger.log(staffId, saved.getBranchId(), "PURCHASE_ORDER_CREATED", "PURCHASE_ORDER", saved.getId(), null,
            auditLogger.json(Map.of("code", saved.getCode(), "supplierId", supplier.getId(),
                "totalAmount", saved.getTotalAmount(), "status", saved.getStatus().name())));
        log.info("Drafted purchase order {} for branch {} from {}", saved.getCode(), saved.getBranchId(), supplier.getName());
        return toResponse(saved, supplier.getName());
    }

    @Override
    @Transactional
    public PurchaseOrderResponse directReceive(Integer staffId, DirectReceiveRequest request) {
        branchAccessGuard.check(staffId, request.getBranchId(), Permission.STOCK_MANAGE);
        if (!branchRepository.existsById(request.getBranchId())) {
            throw new AppException(ErrorCode.BRANCH_NOT_FOUND);
        }
        SupplierEntity supplier = resolveDirectReceiveSupplier(staffId, request.getSupplierId());
        validateOrderItems(request.getItems());

        BigDecimal total = computeOrderTotal(request.getItems());
        boolean markPaid = request.getPaid() == null || Boolean.TRUE.equals(request.getPaid());
        String method = null;
        if (markPaid && total.signum() > 0) {
            method = request.getPaymentMethod() == null || request.getPaymentMethod().isBlank()
                ? "CASH" : request.getPaymentMethod().trim().toUpperCase(Locale.ROOT);
            if (!PAYMENT_METHODS.contains(method)) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Unsupported payment method: " + method);
            }
        }

        LocalDateTime now = LocalDateTime.now();
        String cleanNote = request.getNote() != null && !request.getNote().isBlank() ? request.getNote().trim() : null;

        PurchaseOrderEntity order = new PurchaseOrderEntity();
        order.setCode(codeGenerator.nextPurchase(request.getBranchId()));
        order.setBranchId(request.getBranchId());
        order.setSupplierId(supplier.getId());
        order.setStatus(PurchaseOrderStatus.RECEIVED);
        order.setOrderedAt(now);
        order.setReceivedAt(now);
        order.setNote(cleanNote);
        order.setCreatedBy(staffId);
        order.setTotalAmount(total);
        order.setReceivedAmount(total);
        order.setPaidAmount(BigDecimal.ZERO);
        order.setPaymentStatus(markPaid && total.signum() == 0 ? PayableStatus.PAID : PayableStatus.UNPAID);
        PurchaseOrderEntity saved = purchaseOrderRepository.save(order);

        saveOrderItems(saved.getId(), request.getItems(), true);

        String rawMovementNote = cleanNote != null
            ? "Nhập hàng " + saved.getCode() + " · " + cleanNote
            : "Nhập hàng " + saved.getCode();
        String movementNote = rawMovementNote.length() > 255 ? rawMovementNote.substring(0, 255) : rawMovementNote;
        for (CreatePurchaseOrderRequest.Item line : request.getItems()) {
            recordStockIn(saved, line.getIngredientId(), line.getQuantity(), line.getUnitPrice(),
                saved.getCode() + "-" + line.getIngredientId(), null, movementNote, staffId, now);
        }

        if (markPaid && total.signum() > 0) {
            saveSupplierPayment(saved, total, method, null, "Thanh toán khi nhập hàng", staffId, now);
        }

        auditLogger.log(staffId, saved.getBranchId(), "PURCHASE_ORDER_DIRECT_RECEIVED", "PURCHASE_ORDER", saved.getId(), null,
            auditLogger.json(Map.of("code", saved.getCode(), "supplierId", supplier.getId(),
                "totalAmount", total, "paymentStatus", saved.getPaymentStatus().name())));
        log.info("Direct-received purchase order {} at branch {} from {} (total={}, status={})",
            saved.getCode(), saved.getBranchId(), supplier.getName(), total, saved.getPaymentStatus());
        return toResponse(saved, branchName(saved.getBranchId()), supplier.getName());
    }

    @Override
    @Transactional(readOnly = true)
    public PurchaseOrderResponse getPurchaseOrder(Integer staffId, Integer purchaseOrderId) {
        PurchaseOrderEntity order = purchaseOrderRepository.findById(purchaseOrderId)
            .orElseThrow(() -> notFound(purchaseOrderId));
        branchAccessGuard.checkAny(staffId, order.getBranchId(), Permission.STOCK_MANAGE, Permission.MENU_MANAGE);
        return toResponse(order);
    }

    @Override
    @Transactional(readOnly = true)
    public List<PurchaseOrderResponse> getPurchaseOrders(Integer staffId, Integer branchId) {
        branchAccessGuard.checkAny(staffId, branchId, Permission.STOCK_MANAGE, Permission.MENU_MANAGE);
        return mapPurchaseOrders(purchaseOrderRepository.findByBranchIdOrderByCreatedAtDesc(branchId));
    }

    @Override
    @Transactional(readOnly = true)
    public List<PurchaseOrderResponse> getPurchaseOrdersByScope(Integer staffId, Integer branchId) {
        Integer scope = branchAccessGuard.scopeAny(staffId, branchId, Permission.STOCK_MANAGE, Permission.MENU_MANAGE);
        List<PurchaseOrderEntity> orders = scope != null
            ? purchaseOrderRepository.findByBranchIdOrderByCreatedAtDesc(scope)
            : purchaseOrderRepository.findTop200ByOrderByCreatedAtDesc();
        return mapPurchaseOrders(orders);
    }

    private List<PurchaseOrderResponse> mapPurchaseOrders(List<PurchaseOrderEntity> orders) {
        if (orders.isEmpty()) {
            return List.of();
        }
        Map<Integer, String> supplierNames = supplierRepository.findAllById(
            orders.stream().map(PurchaseOrderEntity::getSupplierId).distinct().toList()
        ).stream().collect(Collectors.toMap(SupplierEntity::getId, SupplierEntity::getName));
        Map<Integer, String> branchNames = branchRepository.findAllById(
            orders.stream().map(PurchaseOrderEntity::getBranchId).distinct().toList()
        ).stream().collect(Collectors.toMap(BranchEntity::getId, BranchEntity::getName));
        return orders.stream()
            .map(o -> toResponse(o, branchNames.get(o.getBranchId()), supplierNames.get(o.getSupplierId())))
            .toList();
    }

    @Override
    @Transactional
    public PurchaseOrderResponse placeOrder(Integer staffId, Integer purchaseOrderId) {
        PurchaseOrderEntity order = lockForChange(staffId, purchaseOrderId, PurchaseOrderStatus.DRAFT);
        order.setStatus(PurchaseOrderStatus.ORDERED);
        order.setOrderedAt(LocalDateTime.now());
        purchaseOrderRepository.save(order);
        auditLogger.log(staffId, order.getBranchId(), "PURCHASE_ORDER_ORDERED", "PURCHASE_ORDER", order.getId(),
            auditLogger.json(Map.of("status", PurchaseOrderStatus.DRAFT.name())),
            auditLogger.json(Map.of("code", order.getCode(), "status", PurchaseOrderStatus.ORDERED.name())));
        return toResponse(order);
    }

    @Override
    @Transactional
    public PurchaseOrderResponse receive(Integer staffId, Integer purchaseOrderId, ReceivePurchaseOrderRequest request) {
        PurchaseOrderEntity order = purchaseOrderRepository.findByIdForUpdate(purchaseOrderId)
            .orElseThrow(() -> notFound(purchaseOrderId));
        branchAccessGuard.check(staffId, order.getBranchId(), Permission.STOCK_MANAGE);
        if (order.getStatus() != PurchaseOrderStatus.ORDERED && order.getStatus() != PurchaseOrderStatus.PARTIALLY_RECEIVED) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "Purchase order " + order.getCode() + " is " + order.getStatus() + ", expected ORDERED or PARTIALLY_RECEIVED");
        }

        List<PurchaseOrderItemEntity> items = purchaseOrderItemRepository.findByPurchaseOrderId(order.getId());
        boolean partial = request != null && Boolean.TRUE.equals(request.getPartial());

        Map<Integer, ReceivePurchaseOrderRequest.Item> byItemId = new HashMap<>();
        if (request != null && request.getItems() != null) {
            for (ReceivePurchaseOrderRequest.Item reqItem : request.getItems()) {
                if (byItemId.put(reqItem.getItemId(), reqItem) != null) {
                    throw new AppException(ErrorCode.INVALID_REQUEST,
                        "Trùng dòng nguyên liệu trong phiếu nhập: " + reqItem.getItemId());
                }
            }
        }

        List<Integer> itemIds = items.stream().map(PurchaseOrderItemEntity::getId).toList();
        if (!itemIds.containsAll(byItemId.keySet())) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Item ids must belong to purchase order " + order.getCode());
        }
        if (partial && byItemId.isEmpty()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Partial receive requires at least one item line");
        }

        LocalDateTime now = LocalDateTime.now();
        BigDecimal deliveryAmount = BigDecimal.ZERO;
        BigDecimal cumulativeAmount = BigDecimal.ZERO;
        int linesWithDelivery = 0;

        for (PurchaseOrderItemEntity item : items) {
            BigDecimal already = item.getReceivedQuantity() != null ? item.getReceivedQuantity() : BigDecimal.ZERO;
            BigDecimal remaining = item.getQuantity().subtract(already).max(BigDecimal.ZERO);
            ReceivePurchaseOrderRequest.Item lineReq = byItemId.get(item.getId());

            BigDecimal delta;
            if (partial) {
                delta = lineReq != null ? lineReq.getReceivedQuantity() : BigDecimal.ZERO;
            } else {
                // Default final receive: specified line quantity is what arrived in this final delivery;
                // omitted items are assumed delivered in full for their remaining quantity.
                delta = lineReq != null ? lineReq.getReceivedQuantity() : remaining;
            }
            if (already.add(delta).compareTo(item.getQuantity()) > 0) {
                throw new AppException(ErrorCode.INVALID_REQUEST,
                    "Received quantity exceeds ordered quantity for item " + item.getId());
            }

            BigDecimal newCumulative = already.add(delta);
            item.setReceivedQuantity(newCumulative);
            cumulativeAmount = cumulativeAmount.add(newCumulative.multiply(item.getUnitPrice()));

            if (delta.signum() > 0) {
                linesWithDelivery++;
                deliveryAmount = deliveryAmount.add(delta.multiply(item.getUnitPrice()));
                String batchCode = (lineReq != null && lineReq.getBatchCode() != null && !lineReq.getBatchCode().isBlank())
                    ? lineReq.getBatchCode().trim()
                    : order.getCode() + "-" + item.getIngredientId();
                recordStockIn(order, item.getIngredientId(), delta, item.getUnitPrice(),
                    batchCode, lineReq != null ? lineReq.getExpiryDate() : null,
                    "Received " + order.getCode() + (partial ? " (partial)" : ""), staffId, now);
            }
        }

        if (partial && linesWithDelivery == 0) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Partial receive must deliver positive quantity on at least one item");
        }
        boolean anyCumulativeReceived = items.stream()
            .anyMatch(i -> i.getReceivedQuantity() != null && i.getReceivedQuantity().signum() > 0);
        if (!partial && !anyCumulativeReceived) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Phiếu nhập phải nhận ít nhất một nguyên liệu");
        }

        purchaseOrderItemRepository.saveAll(items);

        BigDecimal deliveryTotal = deliveryAmount.setScale(0, RoundingMode.HALF_UP);
        BigDecimal roundedCumulative = cumulativeAmount.setScale(0, RoundingMode.HALF_UP);
        order.setReceivedAmount(roundedCumulative);

        boolean allComplete = items.stream().allMatch(i ->
            (i.getReceivedQuantity() != null ? i.getReceivedQuantity() : BigDecimal.ZERO)
                .compareTo(i.getQuantity()) >= 0);

        if (!partial || allComplete) {
            order.setTotalAmount(roundedCumulative);
            order.setStatus(PurchaseOrderStatus.RECEIVED);
            order.setReceivedAt(now);
        } else {
            order.setStatus(PurchaseOrderStatus.PARTIALLY_RECEIVED);
        }
        refreshPayableStatus(order);
        purchaseOrderRepository.save(order);

        auditLogger.log(staffId, order.getBranchId(), "PURCHASE_ORDER_RECEIVED", "PURCHASE_ORDER", order.getId(), null,
            auditLogger.json(Map.of("code", order.getCode(), "status", order.getStatus().name(),
                "deliveryAmount", deliveryTotal, "receivedAmount", roundedCumulative)));
        log.info("Received purchase order {} ({}) at branch {}", order.getCode(), order.getStatus(), order.getBranchId());
        return toResponse(order);
    }

    @Override
    @Transactional
    public PurchaseOrderResponse cancel(Integer staffId, Integer purchaseOrderId) {
        PurchaseOrderEntity order = purchaseOrderRepository.findByIdForUpdate(purchaseOrderId)
            .orElseThrow(() -> notFound(purchaseOrderId));
        branchAccessGuard.check(staffId, order.getBranchId(), Permission.STOCK_MANAGE);
        if (order.getStatus() != PurchaseOrderStatus.DRAFT && order.getStatus() != PurchaseOrderStatus.ORDERED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Purchase order " + order.getCode() + " is already " + order.getStatus());
        }
        PurchaseOrderStatus beforeStatus = order.getStatus();
        order.setStatus(PurchaseOrderStatus.CANCELLED);
        purchaseOrderRepository.save(order);
        auditLogger.log(staffId, order.getBranchId(), "PURCHASE_ORDER_CANCELLED", "PURCHASE_ORDER", order.getId(),
            auditLogger.json(Map.of("status", beforeStatus.name())),
            auditLogger.json(Map.of("code", order.getCode(), "status", PurchaseOrderStatus.CANCELLED.name())));
        return toResponse(order);
    }

    @Override
    @Transactional
    public SupplierPaymentResponse recordPayment(Integer staffId, Integer purchaseOrderId, RecordSupplierPaymentRequest request) {
        PurchaseOrderEntity order = purchaseOrderRepository.findByIdForUpdate(purchaseOrderId)
            .orElseThrow(() -> notFound(purchaseOrderId));
        branchAccessGuard.check(staffId, order.getBranchId(), Permission.STOCK_MANAGE);
        if (order.getStatus() != PurchaseOrderStatus.PARTIALLY_RECEIVED && order.getStatus() != PurchaseOrderStatus.RECEIVED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Only received purchase orders can be paid");
        }
        BigDecimal receivedAmt = order.getReceivedAmount() != null ? order.getReceivedAmount() : BigDecimal.ZERO;
        BigDecimal paidAmt = order.getPaidAmount() != null ? order.getPaidAmount() : BigDecimal.ZERO;
        BigDecimal amount = request.amount().setScale(0, RoundingMode.HALF_UP);
        if (paidAmt.add(amount).compareTo(receivedAmt) > 0) {
            throw new AppException(ErrorCode.INVALID_REQUEST,
                "Payment exceeds remaining payable amount (" + receivedAmt.subtract(paidAmt) + ")");
        }
        String method = request.method() == null || request.method().isBlank()
            ? "BANK_TRANSFER" : request.method().trim().toUpperCase(Locale.ROOT);
        if (!PAYMENT_METHODS.contains(method)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Unsupported payment method: " + method);
        }

        SupplierPaymentEntity saved = saveSupplierPayment(
            order, amount, method, request.reference(), request.note(), staffId, LocalDateTime.now());

        auditLogger.log(staffId, order.getBranchId(), "SUPPLIER_PAYMENT_RECORDED", "PURCHASE_ORDER", order.getId(), null,
            auditLogger.json(Map.of("paymentId", saved.getId(), "amount", amount, "method", method,
                "paymentStatus", order.getPaymentStatus().name())));
        return SupplierPaymentResponse.from(saved);
    }

    private SupplierPaymentEntity saveSupplierPayment(PurchaseOrderEntity order, BigDecimal amount, String method,
                                                      String reference, String note, Integer staffId, LocalDateTime now) {
        BigDecimal paidAmt = order.getPaidAmount() != null ? order.getPaidAmount() : BigDecimal.ZERO;
        SupplierPaymentEntity payment = new SupplierPaymentEntity();
        payment.setPurchaseOrderId(order.getId());
        payment.setSupplierId(order.getSupplierId());
        payment.setBranchId(order.getBranchId());
        payment.setAmount(amount);
        payment.setMethod(method);
        payment.setReference(reference);
        payment.setNote(note);
        payment.setPaidBy(staffId);
        payment.setPaidAt(now);
        SupplierPaymentEntity saved = supplierPaymentRepository.save(payment);

        order.setPaidAmount(paidAmt.add(amount));
        refreshPayableStatus(order);
        purchaseOrderRepository.save(order);
        return saved;
    }

    private SupplierEntity resolveDirectReceiveSupplier(Integer staffId, Integer supplierId) {
        if (supplierId != null) {
            SupplierEntity supplier = findSupplier(supplierId);
            if (!Boolean.TRUE.equals(supplier.getIsActive())) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Supplier " + supplier.getName() + " is no longer active");
            }
            return supplier;
        }
        return supplierRepository.findFirstByNameIgnoreCase(WALK_IN_SUPPLIER_NAME)
            .map(existing -> {
                if (!Boolean.TRUE.equals(existing.getIsActive())) {
                    existing.setIsActive(true);
                    return supplierRepository.save(existing);
                }
                return existing;
            })
            .orElseGet(() -> {
                SupplierEntity walkIn = new SupplierEntity();
                walkIn.setName(WALK_IN_SUPPLIER_NAME);
                walkIn.setIsActive(true);
                SupplierEntity saved = supplierRepository.save(walkIn);
                auditLogger.log(staffId, null, "SUPPLIER_CREATED", "SUPPLIER", saved.getId(), null,
                    auditLogger.json(SupplierResponse.from(saved)));
                return saved;
            });
    }

    private void validateOrderItems(List<CreatePurchaseOrderRequest.Item> items) {
        List<Integer> ingredientIds = items.stream().map(CreatePurchaseOrderRequest.Item::getIngredientId).toList();
        if (ingredientIds.stream().distinct().count() != ingredientIds.size()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Each ingredient may appear only once in a purchase order");
        }
        if (ingredientsById(ingredientIds).size() != ingredientIds.size()) {
            throw new AppException(ErrorCode.NOT_FOUND, "Unknown ingredient in " + ingredientIds);
        }
    }

    private static BigDecimal computeOrderTotal(List<CreatePurchaseOrderRequest.Item> items) {
        return items.stream()
            .map(i -> i.getQuantity().multiply(i.getUnitPrice()))
            .reduce(BigDecimal.ZERO, BigDecimal::add)
            .setScale(0, RoundingMode.HALF_UP);
    }

    private void saveOrderItems(Integer orderId, List<CreatePurchaseOrderRequest.Item> lines, boolean receivedImmediately) {
        List<PurchaseOrderItemEntity> items = new ArrayList<>();
        for (CreatePurchaseOrderRequest.Item line : lines) {
            PurchaseOrderItemEntity item = new PurchaseOrderItemEntity();
            item.setPurchaseOrderId(orderId);
            item.setIngredientId(line.getIngredientId());
            item.setQuantity(line.getQuantity());
            if (receivedImmediately) {
                item.setReceivedQuantity(line.getQuantity());
            }
            item.setUnitPrice(line.getUnitPrice());
            items.add(item);
        }
        purchaseOrderItemRepository.saveAll(items);
    }

    private void recordStockIn(PurchaseOrderEntity order, Integer ingredientId, BigDecimal qty, BigDecimal unitPrice,
                               String batchCode, java.time.LocalDate expiryDate, String movementNote,
                               Integer staffId, LocalDateTime now) {
        inventoryService.addStockWithCost(order.getBranchId(), ingredientId, qty, unitPrice, now);

        InventoryBatchEntity batch = new InventoryBatchEntity();
        batch.setBranchId(order.getBranchId());
        batch.setIngredientId(ingredientId);
        batch.setPurchaseOrderId(order.getId());
        batch.setBatchCode(batchCode);
        batch.setReceivedQuantity(qty);
        batch.setRemainingQuantity(qty);
        batch.setUnitCost(unitPrice);
        batch.setExpiryDate(expiryDate);
        batch.setReceivedAt(now);
        batch.setCreatedBy(staffId);
        batchRepository.save(batch);

        StockMovementEntity movement = new StockMovementEntity();
        movement.setBranchId(order.getBranchId());
        movement.setIngredientId(ingredientId);
        movement.setType(StockMovementType.IMPORT);
        movement.setQuantity(qty);
        movement.setUnitCost(unitPrice);
        movement.setPurchaseOrderId(order.getId());
        movement.setNote(movementNote);
        movement.setCreatedBy(staffId);
        stockMovementRepository.save(movement);
    }

    @Override
    @Transactional(readOnly = true)
    public List<SupplierPaymentResponse> getPayments(Integer staffId, Integer purchaseOrderId) {
        PurchaseOrderEntity order = purchaseOrderRepository.findById(purchaseOrderId)
            .orElseThrow(() -> notFound(purchaseOrderId));
        branchAccessGuard.checkAny(staffId, order.getBranchId(), Permission.STOCK_MANAGE, Permission.MENU_MANAGE);
        return supplierPaymentRepository.findByPurchaseOrderIdOrderByPaidAtDescIdDesc(purchaseOrderId)
            .stream().map(SupplierPaymentResponse::from).toList();
    }

    private static void refreshPayableStatus(PurchaseOrderEntity order) {
        BigDecimal rec = order.getReceivedAmount() != null ? order.getReceivedAmount() : BigDecimal.ZERO;
        BigDecimal paid = order.getPaidAmount() != null ? order.getPaidAmount() : BigDecimal.ZERO;
        if (paid.signum() <= 0) {
            order.setPaymentStatus(PayableStatus.UNPAID);
        } else if (rec.signum() > 0 && paid.compareTo(rec) >= 0) {
            order.setPaymentStatus(PayableStatus.PAID);
        } else {
            order.setPaymentStatus(PayableStatus.PARTIAL);
        }
    }

    private PurchaseOrderEntity lockForChange(Integer staffId, Integer purchaseOrderId, PurchaseOrderStatus expected) {
        PurchaseOrderEntity order = purchaseOrderRepository.findByIdForUpdate(purchaseOrderId)
            .orElseThrow(() -> notFound(purchaseOrderId));
        branchAccessGuard.check(staffId, order.getBranchId(), Permission.STOCK_MANAGE);
        if (order.getStatus() != expected) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "Purchase order " + order.getCode() + " is " + order.getStatus() + ", expected " + expected);
        }
        return order;
    }

    private PurchaseOrderResponse toResponse(PurchaseOrderEntity order) {
        String supplierName = supplierRepository.findById(order.getSupplierId())
            .map(SupplierEntity::getName)
            .orElse(null);
        return toResponse(order, branchName(order.getBranchId()), supplierName);
    }

    private PurchaseOrderResponse toResponse(PurchaseOrderEntity order, String supplierName) {
        return toResponse(order, branchName(order.getBranchId()), supplierName);
    }

    private PurchaseOrderResponse toResponse(PurchaseOrderEntity order, String branchName, String supplierName) {
        List<PurchaseOrderItemEntity> items = purchaseOrderItemRepository.findByPurchaseOrderId(order.getId());
        return PurchaseOrderResponse.from(order, branchName, supplierName, items,
            ingredientsById(items.stream().map(PurchaseOrderItemEntity::getIngredientId).toList()));
    }

    private String branchName(Integer branchId) {
        return branchId != null ? branchRepository.findById(branchId).map(BranchEntity::getName).orElse(null) : null;
    }

    private Map<Integer, IngredientEntity> ingredientsById(Collection<Integer> ids) {
        return ingredientRepository.findAllById(ids).stream()
            .collect(Collectors.toMap(IngredientEntity::getId, Function.identity()));
    }

    private SupplierEntity findSupplier(Integer supplierId) {
        return supplierRepository.findById(supplierId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Supplier not found: " + supplierId));
    }

    private static AppException notFound(Integer purchaseOrderId) {
        return new AppException(ErrorCode.NOT_FOUND, "Purchase order not found: " + purchaseOrderId);
    }
}
