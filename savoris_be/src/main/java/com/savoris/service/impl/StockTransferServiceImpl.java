package com.savoris.service.impl;

import com.savoris.constant.StockMovementType;
import com.savoris.constant.StockTransferStatus;
import com.savoris.dto.request.CreateStockTransferRequest;
import com.savoris.dto.response.StockTransferResponse;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.BranchInventoryEntity;
import com.savoris.entity.IngredientEntity;
import com.savoris.entity.InventoryBatchEntity;
import com.savoris.entity.StockMovementEntity;
import com.savoris.entity.StockTransferEntity;
import com.savoris.entity.StockTransferItemEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.BranchInventoryRepository;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.IngredientRepository;
import com.savoris.repository.InventoryBatchRepository;
import com.savoris.repository.StockMovementRepository;
import com.savoris.repository.StockTransferItemRepository;
import com.savoris.repository.StockTransferRepository;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Permission;
import com.savoris.service.AuditLogger;
import com.savoris.service.InventoryService;
import com.savoris.service.OrderCodeGenerator;
import com.savoris.service.StockTransferService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class StockTransferServiceImpl implements StockTransferService {

    private final StockTransferRepository transferRepository;
    private final StockTransferItemRepository transferItemRepository;
    private final BranchRepository branchRepository;
    private final IngredientRepository ingredientRepository;
    private final BranchInventoryRepository inventoryRepository;
    private final InventoryBatchRepository batchRepository;
    private final StockMovementRepository stockMovementRepository;
    private final InventoryService inventoryService;
    private final BranchAccessGuard branchAccessGuard;
    private final OrderCodeGenerator codeGenerator;
    private final AuditLogger auditLogger;

    @Override
    @Transactional
    public StockTransferResponse create(Integer staffId, CreateStockTransferRequest request) {
        if (request.fromBranchId().equals(request.toBranchId())) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Source and destination branches must be different");
        }
        if (!branchAccessGuard.hasAtBranch(staffId, request.fromBranchId(), Permission.STOCK_MANAGE)
            && !branchAccessGuard.hasAtBranch(staffId, request.toBranchId(), Permission.STOCK_MANAGE)) {
            throw new AppException(ErrorCode.FORBIDDEN, "Missing STOCK_MANAGE permission on source or destination branch");
        }
        if (!branchRepository.existsById(request.fromBranchId()) || !branchRepository.existsById(request.toBranchId())) {
            throw new AppException(ErrorCode.BRANCH_NOT_FOUND);
        }
        List<Integer> ingredientIds = request.items().stream().map(CreateStockTransferRequest.Item::ingredientId).toList();
        if (ingredientIds.stream().distinct().count() != ingredientIds.size()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Each ingredient may appear only once in a transfer");
        }
        if (ingredientRepository.findAllById(ingredientIds).size() != ingredientIds.size()) {
            throw new AppException(ErrorCode.NOT_FOUND, "Unknown ingredient in transfer request");
        }

        StockTransferEntity transfer = new StockTransferEntity();
        transfer.setCode(codeGenerator.nextTransfer(request.fromBranchId()));
        transfer.setFromBranchId(request.fromBranchId());
        transfer.setToBranchId(request.toBranchId());
        transfer.setStatus(StockTransferStatus.REQUESTED);
        transfer.setNote(request.note());
        transfer.setRequestedBy(staffId);
        transfer.setRequestedAt(LocalDateTime.now());
        StockTransferEntity saved = transferRepository.save(transfer);

        List<StockTransferItemEntity> lines = new ArrayList<>();
        for (CreateStockTransferRequest.Item item : request.items()) {
            StockTransferItemEntity entity = new StockTransferItemEntity();
            entity.setStockTransferId(saved.getId());
            entity.setIngredientId(item.ingredientId());
            entity.setRequestedQuantity(item.quantity());
            lines.add(entity);
        }
        transferItemRepository.saveAll(lines);

        auditLogger.log(staffId, saved.getFromBranchId(), "STOCK_TRANSFER_REQUESTED", "STOCK_TRANSFER", saved.getId(), null,
            auditLogger.json(Map.of("code", saved.getCode(), "fromBranchId", saved.getFromBranchId(),
                "toBranchId", saved.getToBranchId(), "items", lines.size())));
        return toResponse(saved);
    }

    @Override
    @Transactional(readOnly = true)
    public List<StockTransferResponse> list(Integer staffId, Integer branchId) {
        Integer scope = branchAccessGuard.scope(staffId, branchId, Permission.STOCK_MANAGE);
        List<StockTransferEntity> rows = scope == null
            ? transferRepository.findAllByOrderByRequestedAtDescIdDesc()
            : transferRepository.findByBranchInvolved(scope);
        return rows.stream().map(this::toResponse).toList();
    }

    @Override
    @Transactional(readOnly = true)
    public StockTransferResponse get(Integer staffId, Integer transferId) {
        StockTransferEntity transfer = find(transferId);
        if (!branchAccessGuard.hasAtBranch(staffId, transfer.getFromBranchId(), Permission.STOCK_MANAGE)
            && !branchAccessGuard.hasAtBranch(staffId, transfer.getToBranchId(), Permission.STOCK_MANAGE)) {
            throw new AppException(ErrorCode.FORBIDDEN, "Missing STOCK_MANAGE permission for this transfer");
        }
        return toResponse(transfer);
    }

    @Override
    @Transactional
    public StockTransferResponse approve(Integer staffId, Integer transferId) {
        StockTransferEntity transfer = lock(transferId);
        branchAccessGuard.check(staffId, transfer.getFromBranchId(), Permission.STOCK_MANAGE);
        if (transfer.getStatus() != StockTransferStatus.REQUESTED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Transfer is " + transfer.getStatus() + ", expected REQUESTED");
        }
        transfer.setStatus(StockTransferStatus.APPROVED);
        transfer.setApprovedBy(staffId);
        transfer.setApprovedAt(LocalDateTime.now());
        transferRepository.save(transfer);
        auditLogger.log(staffId, transfer.getFromBranchId(), "STOCK_TRANSFER_APPROVED", "STOCK_TRANSFER", transfer.getId(),
            "REQUESTED", "APPROVED");
        return toResponse(transfer);
    }

    @Override
    @Transactional
    public StockTransferResponse dispatch(Integer staffId, Integer transferId) {
        StockTransferEntity transfer = lock(transferId);
        branchAccessGuard.check(staffId, transfer.getFromBranchId(), Permission.STOCK_MANAGE);
        if (transfer.getStatus() != StockTransferStatus.APPROVED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Transfer must be APPROVED before dispatch");
        }

        List<StockTransferItemEntity> items = transferItemRepository.findByStockTransferIdOrderByIdAsc(transfer.getId());
        LocalDateTime now = LocalDateTime.now();

        for (StockTransferItemEntity item : items) {
            BranchInventoryEntity inv = inventoryRepository.findByBranchIdAndIngredientIdForUpdate(
                    transfer.getFromBranchId(), item.getIngredientId())
                .orElseThrow(() -> new AppException(ErrorCode.INVALID_STATE,
                    "Source branch does not stock ingredient " + item.getIngredientId()));
            if (inv.getQuantity().compareTo(item.getRequestedQuantity()) < 0) {
                throw new AppException(ErrorCode.INVALID_STATE,
                    "Insufficient stock at source branch for ingredient " + item.getIngredientId());
            }

            InventoryService.FefoConsumption fefo = inventoryService.consumeFefo(
                transfer.getFromBranchId(), item.getIngredientId(), item.getRequestedQuantity());
            inv.setQuantity(inv.getQuantity().subtract(item.getRequestedQuantity()));
            inv.setUpdatedAt(now);
            inventoryRepository.save(inv);

            item.setDispatchedQuantity(item.getRequestedQuantity());
            item.setUnitCostSnapshot(fefo.unitCost());
            item.setExpiryDate(fefo.earliestExpiry());

            StockMovementEntity out = new StockMovementEntity();
            out.setBranchId(transfer.getFromBranchId());
            out.setIngredientId(item.getIngredientId());
            out.setType(StockMovementType.TRANSFER_OUT);
            out.setQuantity(item.getRequestedQuantity().negate());
            out.setUnitCost(fefo.unitCost().signum() > 0 ? fefo.unitCost().setScale(0, RoundingMode.HALF_UP) : null);
            out.setRelatedBranchId(transfer.getToBranchId());
            out.setNote("Transfer out " + transfer.getCode());
            out.setCreatedBy(staffId);
            stockMovementRepository.save(out);
        }

        transferItemRepository.saveAll(items);
        transfer.setStatus(StockTransferStatus.IN_TRANSIT);
        transfer.setDispatchedBy(staffId);
        transfer.setDispatchedAt(now);
        transferRepository.save(transfer);

        auditLogger.log(staffId, transfer.getFromBranchId(), "STOCK_TRANSFER_DISPATCHED", "STOCK_TRANSFER", transfer.getId(),
            "APPROVED", "IN_TRANSIT");
        return toResponse(transfer);
    }

    @Override
    @Transactional
    public StockTransferResponse receive(Integer staffId, Integer transferId) {
        StockTransferEntity transfer = lock(transferId);
        branchAccessGuard.check(staffId, transfer.getToBranchId(), Permission.STOCK_MANAGE);
        if (transfer.getStatus() != StockTransferStatus.IN_TRANSIT) {
            throw new AppException(ErrorCode.INVALID_STATE, "Transfer must be IN_TRANSIT before receiving");
        }

        List<StockTransferItemEntity> items = transferItemRepository.findByStockTransferIdOrderByIdAsc(transfer.getId());
        LocalDateTime now = LocalDateTime.now();

        for (StockTransferItemEntity item : items) {
            BigDecimal qty = item.getDispatchedQuantity() != null ? item.getDispatchedQuantity() : item.getRequestedQuantity();
            BigDecimal unitCost = item.getUnitCostSnapshot() != null ? item.getUnitCostSnapshot() : BigDecimal.ZERO;

            inventoryService.addStockWithCost(transfer.getToBranchId(), item.getIngredientId(), qty, unitCost, now);

            InventoryBatchEntity batch = new InventoryBatchEntity();
            batch.setBranchId(transfer.getToBranchId());
            batch.setIngredientId(item.getIngredientId());
            batch.setStockTransferId(transfer.getId());
            batch.setBatchCode(transfer.getCode() + "-" + item.getIngredientId());
            batch.setReceivedQuantity(qty);
            batch.setRemainingQuantity(qty);
            batch.setUnitCost(unitCost);
            batch.setExpiryDate(item.getExpiryDate());
            batch.setReceivedAt(now);
            batch.setCreatedBy(staffId);
            batchRepository.save(batch);

            StockMovementEntity in = new StockMovementEntity();
            in.setBranchId(transfer.getToBranchId());
            in.setIngredientId(item.getIngredientId());
            in.setType(StockMovementType.TRANSFER_IN);
            in.setQuantity(qty);
            in.setUnitCost(unitCost.signum() > 0 ? unitCost.setScale(0, RoundingMode.HALF_UP) : null);
            in.setRelatedBranchId(transfer.getFromBranchId());
            in.setNote("Transfer in " + transfer.getCode());
            in.setCreatedBy(staffId);
            stockMovementRepository.save(in);

            item.setReceivedQuantity(qty);
        }

        transferItemRepository.saveAll(items);
        transfer.setStatus(StockTransferStatus.RECEIVED);
        transfer.setReceivedBy(staffId);
        transfer.setReceivedAt(now);
        transferRepository.save(transfer);

        auditLogger.log(staffId, transfer.getToBranchId(), "STOCK_TRANSFER_RECEIVED", "STOCK_TRANSFER", transfer.getId(),
            "IN_TRANSIT", "RECEIVED");
        return toResponse(transfer);
    }

    @Override
    @Transactional
    public StockTransferResponse cancel(Integer staffId, Integer transferId) {
        StockTransferEntity transfer = lock(transferId);
        if (!branchAccessGuard.hasAtBranch(staffId, transfer.getFromBranchId(), Permission.STOCK_MANAGE)
            && !branchAccessGuard.hasAtBranch(staffId, transfer.getToBranchId(), Permission.STOCK_MANAGE)) {
            throw new AppException(ErrorCode.FORBIDDEN, "Missing STOCK_MANAGE permission to cancel transfer");
        }
        if (transfer.getStatus() != StockTransferStatus.REQUESTED && transfer.getStatus() != StockTransferStatus.APPROVED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Transfer in status " + transfer.getStatus() + " cannot be cancelled");
        }
        String before = transfer.getStatus().name();
        transfer.setStatus(StockTransferStatus.CANCELLED);
        transfer.setCancelledBy(staffId);
        transfer.setCancelledAt(LocalDateTime.now());
        transferRepository.save(transfer);

        auditLogger.log(staffId, transfer.getFromBranchId(), "STOCK_TRANSFER_CANCELLED", "STOCK_TRANSFER", transfer.getId(),
            before, "CANCELLED");
        return toResponse(transfer);
    }

    private StockTransferEntity find(Integer id) {
        return transferRepository.findById(id)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Stock transfer not found: " + id));
    }

    private StockTransferEntity lock(Integer id) {
        return transferRepository.findByIdForUpdate(id)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Stock transfer not found: " + id));
    }

    private StockTransferResponse toResponse(StockTransferEntity transfer) {
        List<StockTransferItemEntity> items = transferItemRepository.findByStockTransferIdOrderByIdAsc(transfer.getId());
        Map<Integer, BranchEntity> branches = branchRepository.findAllById(
            Set.of(transfer.getFromBranchId(), transfer.getToBranchId()))
            .stream().collect(Collectors.toMap(BranchEntity::getId, Function.identity()));
        Map<Integer, IngredientEntity> ingredients = ingredientRepository.findAllById(
            items.stream().map(StockTransferItemEntity::getIngredientId).distinct().toList())
            .stream().collect(Collectors.toMap(IngredientEntity::getId, Function.identity()));
        return StockTransferResponse.from(transfer, items, branches, ingredients);
    }
}
