package com.savoris.service.impl;

import com.savoris.constant.StockMovementType;
import com.savoris.dto.request.RecordWasteRequest;
import com.savoris.dto.request.StockImportRequest;
import com.savoris.dto.request.UpdateInventoryRequest;
import com.savoris.dto.response.InventoryBatchResponse;
import com.savoris.dto.response.InventoryResponse;
import com.savoris.dto.response.StockImportResponse;
import com.savoris.dto.response.StockMovementResponse;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.BranchInventoryEntity;
import com.savoris.entity.IngredientEntity;
import com.savoris.entity.InventoryBatchEntity;
import com.savoris.entity.OrderItemEntity;
import com.savoris.entity.RecipeEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.entity.StockMovementEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.BranchInventoryRepository;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.IngredientRepository;
import com.savoris.repository.InventoryBatchRepository;
import com.savoris.repository.RecipeRepository;
import com.savoris.repository.StaffRepository;
import com.savoris.repository.StockMovementRepository;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Permission;
import com.savoris.service.AuditLogger;
import com.savoris.service.InventoryService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class InventoryServiceImpl implements InventoryService {

    private final BranchInventoryRepository inventoryRepository;
    private final BranchRepository branchRepository;
    private final InventoryBatchRepository batchRepository;
    private final RecipeRepository recipeRepository;
    private final StockMovementRepository stockMovementRepository;
    private final BranchAccessGuard branchAccessGuard;
    private final IngredientRepository ingredientRepository;
    private final StaffRepository staffRepository;
    private final AuditLogger auditLogger;
    private final com.savoris.live.LiveChangePublisher liveChangePublisher;

    @Override
    @Transactional(readOnly = true)
    public InventoryResponse getInventory(Integer staffId, Integer branchId, Integer ingredientId) {
        branchAccessGuard.checkAny(staffId, branchId, Permission.STOCK_MANAGE, Permission.MENU_MANAGE);
        return InventoryResponse.from(findInventory(branchId, ingredientId));
    }

    @Override
    @Transactional
    public InventoryResponse updateInventory(Integer staffId, Integer branchId, Integer ingredientId, UpdateInventoryRequest request) {
        branchAccessGuard.check(staffId, branchId, Permission.STOCK_MANAGE);
        BranchInventoryEntity inventory = inventoryRepository.findByBranchIdAndIngredientIdForUpdate(branchId, ingredientId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND,
                "Ingredient " + ingredientId + " is not stocked at branch " + branchId));

        // Stock count correction: keep the difference in the stock history
        BigDecimal before = inventory.getQuantity();
        BigDecimal newQuantity = request.getQuantity();
        if (newQuantity.compareTo(before) == 0) {
            return InventoryResponse.from(inventory);
        }
        BigDecimal difference = newQuantity.subtract(before);
        if (difference.signum() < 0) {
            consumeFefo(branchId, ingredientId, difference.negate());
        }

        StockMovementEntity movement = new StockMovementEntity();
        movement.setBranchId(branchId);
        movement.setIngredientId(ingredientId);
        movement.setType(StockMovementType.ADJUSTMENT);
        movement.setQuantity(difference);
        movement.setUnitCost(scaleZero(inventory.getAvgUnitCost()));
        movement.setNote(request.getNotes() != null ? request.getNotes().trim() : null);
        movement.setCreatedBy(staffId);
        stockMovementRepository.save(movement);

        inventory.setQuantity(newQuantity);
        BranchInventoryEntity updated = inventoryRepository.save(inventory);
        // Manual count corrections can hide losses: who changed what, from how much to how much
        auditLogger.log(staffId, branchId, "STOCK_ADJUSTED", "INGREDIENT", ingredientId,
            auditLogger.json(Map.of("quantity", before)),
            auditLogger.json(Map.of("quantity", newQuantity, "note", request.getNotes() == null ? "" : request.getNotes())));
        liveChangePublisher.branchMenuChanged(branchId);
        log.info("Updated inventory for branch: {}, ingredient: {}", branchId, ingredientId);
        return InventoryResponse.from(updated);
    }

    @Override
    @Transactional(readOnly = true)
    public List<InventoryResponse> getInventoriesByBranch(Integer staffId, Integer branchId) {
        branchAccessGuard.checkAny(staffId, branchId, Permission.STOCK_MANAGE, Permission.MENU_MANAGE);
        return mapInventories(inventoryRepository.findByBranchId(branchId));
    }

    @Override
    @Transactional(readOnly = true)
    public List<InventoryResponse> getInventories(Integer staffId, Integer branchId) {
        Integer scope = branchAccessGuard.scopeAny(staffId, branchId, Permission.STOCK_MANAGE, Permission.MENU_MANAGE);
        List<BranchInventoryEntity> rows = scope != null
            ? inventoryRepository.findByBranchId(scope)
            : inventoryRepository.findAllByOrderByBranchIdAscIngredientIdAsc();
        return mapInventories(rows);
    }

    @Override
    @Transactional(readOnly = true)
    public List<InventoryResponse> getLowStockItems(Integer staffId, Integer branchId) {
        branchAccessGuard.checkAny(staffId, branchId, Permission.STOCK_MANAGE, Permission.MENU_MANAGE);
        return mapInventories(inventoryRepository.findLowStock(branchId));
    }

    @Override
    @Transactional(readOnly = true)
    public List<InventoryResponse> getLowStockItemsByScope(Integer staffId, Integer branchId) {
        Integer scope = branchAccessGuard.scopeAny(staffId, branchId, Permission.STOCK_MANAGE, Permission.MENU_MANAGE);
        List<BranchInventoryEntity> rows = scope != null
            ? inventoryRepository.findLowStock(scope)
            : inventoryRepository.findAllLowStock();
        return mapInventories(rows);
    }

    @Override
    @Transactional(readOnly = true)
    public List<InventoryBatchResponse> getBatches(Integer staffId, Integer branchId, Integer expiringDays) {
        branchAccessGuard.checkAny(staffId, branchId, Permission.STOCK_MANAGE, Permission.MENU_MANAGE);
        List<InventoryBatchEntity> batches = expiringDays != null
            ? batchRepository.findExpiringByBranch(branchId, LocalDate.now().plusDays(Math.max(0, expiringDays)))
            : batchRepository.findActiveByBranch(branchId);
        Map<Integer, IngredientEntity> ingredients = ingredientsById(
            batches.stream().map(InventoryBatchEntity::getIngredientId).distinct().toList());
        return batches.stream().map(b -> InventoryBatchResponse.from(b, ingredients.get(b.getIngredientId()))).toList();
    }

    @Override
    @Transactional
    public InventoryResponse recordWaste(Integer staffId, Integer branchId, RecordWasteRequest request) {
        branchAccessGuard.check(staffId, branchId, Permission.STOCK_MANAGE);
        BranchInventoryEntity inventory = inventoryRepository.findByBranchIdAndIngredientIdForUpdate(branchId, request.ingredientId())
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND,
                "Ingredient " + request.ingredientId() + " is not stocked at branch " + branchId));

        BigDecimal qty = request.quantity();
        if (inventory.getQuantity().compareTo(qty) < 0) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "Waste quantity exceeds current stock (" + inventory.getQuantity() + ")");
        }

        BigDecimal unitCost;
        if (request.batchId() != null) {
            InventoryBatchEntity batch = batchRepository.findByIdForUpdate(request.batchId())
                .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Batch not found: " + request.batchId()));
            if (!batch.getBranchId().equals(branchId) || !batch.getIngredientId().equals(request.ingredientId())) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Batch does not belong to this branch/ingredient");
            }
            if (batch.getRemainingQuantity().compareTo(qty) < 0) {
                throw new AppException(ErrorCode.INVALID_STATE, "Waste quantity exceeds batch remaining quantity");
            }
            batch.setRemainingQuantity(batch.getRemainingQuantity().subtract(qty));
            batchRepository.save(batch);
            unitCost = batch.getUnitCost() != null ? batch.getUnitCost() : inventory.getAvgUnitCost();
        } else {
            unitCost = consumeFefo(branchId, request.ingredientId(), qty).unitCost();
        }

        BigDecimal before = inventory.getQuantity();
        inventory.setQuantity(before.subtract(qty));
        BranchInventoryEntity updated = inventoryRepository.save(inventory);

        StockMovementEntity movement = new StockMovementEntity();
        movement.setBranchId(branchId);
        movement.setIngredientId(request.ingredientId());
        movement.setType(StockMovementType.WASTE);
        movement.setQuantity(qty.negate());
        movement.setUnitCost(scaleZero(unitCost));
        movement.setNote(request.reason().trim());
        movement.setCreatedBy(staffId);
        stockMovementRepository.save(movement);

        auditLogger.log(staffId, branchId, "STOCK_WASTE", "INGREDIENT", request.ingredientId(),
            auditLogger.json(Map.of("quantity", before)),
            auditLogger.json(Map.of("quantity", updated.getQuantity(), "wasted", qty, "unitCost", unitCost, "reason", request.reason().trim())));
        liveChangePublisher.branchMenuChanged(branchId);
        return InventoryResponse.from(updated);
    }

    @Override
    @Transactional(readOnly = true)
    public List<StockMovementResponse> getMovements(Integer staffId, Integer branchId, Integer ingredientId) {
        branchAccessGuard.checkAny(staffId, branchId, Permission.STOCK_MANAGE, Permission.MENU_MANAGE);
        List<StockMovementEntity> rows = ingredientId != null
            ? stockMovementRepository.findTop100ByBranchIdAndIngredientIdOrderByCreatedAtDescIdDesc(branchId, ingredientId)
            : stockMovementRepository.findTop100ByBranchIdOrderByCreatedAtDescIdDesc(branchId);
        return mapMovements(rows);
    }

    @Override
    @Transactional(readOnly = true)
    public List<StockMovementResponse> getMovementsByScope(Integer staffId, Integer branchId, Integer ingredientId) {
        Integer scope = branchAccessGuard.scopeAny(staffId, branchId, Permission.STOCK_MANAGE, Permission.MENU_MANAGE);
        List<StockMovementEntity> rows;
        if (scope != null) {
            rows = ingredientId != null
                ? stockMovementRepository.findTop100ByBranchIdAndIngredientIdOrderByCreatedAtDescIdDesc(scope, ingredientId)
                : stockMovementRepository.findTop100ByBranchIdOrderByCreatedAtDescIdDesc(scope);
        } else {
            rows = ingredientId != null
                ? stockMovementRepository.findTop100ByIngredientIdOrderByCreatedAtDescIdDesc(ingredientId)
                : stockMovementRepository.findTop100ByOrderByCreatedAtDescIdDesc();
        }
        return mapMovements(rows);
    }

    private List<InventoryResponse> mapInventories(List<BranchInventoryEntity> rows) {
        Map<Integer, String> branchNames = branchNamesFor(rows.stream().map(BranchInventoryEntity::getBranchId).toList());
        return rows.stream()
            .map(inv -> InventoryResponse.from(inv, branchNames.get(inv.getBranchId())))
            .toList();
    }

    private List<StockMovementResponse> mapMovements(List<StockMovementEntity> rows) {
        Map<Integer, IngredientEntity> ingredients = ingredientsById(
            rows.stream().map(StockMovementEntity::getIngredientId).distinct().toList());
        Map<Integer, String> branchNames = branchNamesFor(rows.stream().map(StockMovementEntity::getBranchId).toList());
        List<Integer> staffIds = rows.stream()
            .map(StockMovementEntity::getCreatedBy)
            .filter(id -> id != null)
            .distinct()
            .toList();
        Map<Integer, String> staffNames = staffIds.isEmpty()
            ? Map.of()
            : staffRepository.findAllById(staffIds).stream()
                .collect(Collectors.toMap(StaffEntity::getId, StaffEntity::getFullName));
        return rows.stream()
            .map(m -> StockMovementResponse.from(
                m, branchNames.get(m.getBranchId()), ingredients.get(m.getIngredientId()),
                m.getCreatedBy() != null ? staffNames.get(m.getCreatedBy()) : null))
            .toList();
    }

    private Map<Integer, String> branchNamesFor(Collection<Integer> branchIds) {
        List<Integer> distinct = branchIds.stream().filter(id -> id != null).distinct().toList();
        if (distinct.isEmpty()) {
            return Map.of();
        }
        return branchRepository.findAllById(distinct).stream()
            .collect(Collectors.toMap(BranchEntity::getId, BranchEntity::getName));
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public void addStockWithCost(Integer branchId, Integer ingredientId, BigDecimal quantity, BigDecimal unitCost, LocalDateTime now) {
        if (quantity == null || quantity.signum() <= 0) {
            return;
        }
        inventoryRepository.createIfAbsent(branchId, ingredientId, now);
        BranchInventoryEntity inv = inventoryRepository.findByBranchIdAndIngredientIdForUpdate(branchId, ingredientId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND,
                "Ingredient " + ingredientId + " is not stocked at branch " + branchId));
        BigDecimal currentQty = inv.getQuantity() != null ? inv.getQuantity() : BigDecimal.ZERO;
        BigDecimal currentAvg = inv.getAvgUnitCost() != null ? inv.getAvgUnitCost() : BigDecimal.ZERO;
        BigDecimal incomingCost = unitCost != null ? unitCost : BigDecimal.ZERO;

        BigDecimal newQty = currentQty.add(quantity);
        if (incomingCost.signum() > 0) {
            if (currentQty.signum() <= 0 || currentAvg.signum() <= 0) {
                inv.setAvgUnitCost(incomingCost.setScale(2, RoundingMode.HALF_UP));
            } else {
                BigDecimal totalValue = currentQty.multiply(currentAvg).add(quantity.multiply(incomingCost));
                inv.setAvgUnitCost(totalValue.divide(newQty, 2, RoundingMode.HALF_UP));
            }
        }
        inv.setQuantity(newQty);
        inv.setUpdatedAt(now);
        inventoryRepository.save(inv);
        liveChangePublisher.branchMenuChanged(branchId);
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public FefoConsumption consumeFefo(Integer branchId, Integer ingredientId, BigDecimal quantity) {
        if (quantity == null || quantity.signum() <= 0) {
            return new FefoConsumption(BigDecimal.ZERO, null);
        }
        List<InventoryBatchEntity> batches = batchRepository.findAvailableFefoForUpdate(branchId, ingredientId);
        BigDecimal remaining = quantity;
        BigDecimal totalCost = BigDecimal.ZERO;
        BigDecimal covered = BigDecimal.ZERO;
        LocalDate earliestExpiry = null;

        for (InventoryBatchEntity batch : batches) {
            if (remaining.signum() <= 0) {
                break;
            }
            BigDecimal take = batch.getRemainingQuantity().min(remaining);
            batch.setRemainingQuantity(batch.getRemainingQuantity().subtract(take));
            batchRepository.save(batch);
            BigDecimal bCost = batch.getUnitCost() != null ? batch.getUnitCost() : BigDecimal.ZERO;
            totalCost = totalCost.add(take.multiply(bCost));
            covered = covered.add(take);
            remaining = remaining.subtract(take);
            if (batch.getExpiryDate() != null && (earliestExpiry == null || batch.getExpiryDate().isBefore(earliestExpiry))) {
                earliestExpiry = batch.getExpiryDate();
            }
        }

        if (remaining.signum() > 0) {
            BigDecimal fallbackCost = inventoryRepository.findByBranchIdAndIngredientId(branchId, ingredientId)
                .map(BranchInventoryEntity::getAvgUnitCost)
                .orElse(BigDecimal.ZERO);
            totalCost = totalCost.add(remaining.multiply(fallbackCost));
            covered = covered.add(remaining);
        }

        BigDecimal weightedCost = covered.signum() > 0
            ? totalCost.divide(covered, 2, RoundingMode.HALF_UP)
            : BigDecimal.ZERO;
        return new FefoConsumption(weightedCost, earliestExpiry);
    }

    // Called when a cook starts a dish: ingredients leave the store according to the recipe (FEFO batches + average cost).
    // Stock may go below zero (the dish is already being cooked); low-stock reports surface that.
    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public void deductForDish(Integer branchId, OrderItemEntity item, Integer staffId) {
        LocalDateTime now = LocalDateTime.now();
        List<RecipeEntity> recipes = recipeRepository.findByMenuItemId(item.getMenuItemId());
        BigDecimal totalDishCost = BigDecimal.ZERO;
        boolean hasCostData = false;

        for (RecipeEntity recipe : recipes) {
            BigDecimal amount = recipe.getQuantity().multiply(BigDecimal.valueOf(item.getQuantity()));
            FefoConsumption fefo = consumeFefo(branchId, recipe.getIngredientId(), amount);
            if (inventoryRepository.deduct(branchId, recipe.getIngredientId(), amount, now) == 0) {
                log.warn("Branch {} does not stock ingredient {} used by {}", branchId, recipe.getIngredientId(), item.getItemName());
                continue;
            }
            if (fefo.unitCost().signum() > 0) {
                totalDishCost = totalDishCost.add(amount.multiply(fefo.unitCost()));
                hasCostData = true;
            }
            StockMovementEntity movement = new StockMovementEntity();
            movement.setBranchId(branchId);
            movement.setIngredientId(recipe.getIngredientId());
            movement.setType(StockMovementType.EXPORT_KITCHEN);
            movement.setQuantity(amount.negate());
            movement.setUnitCost(scaleZero(fefo.unitCost()));
            movement.setOrderId(item.getOrderId());
            movement.setNote(item.getQuantity() + " x " + item.getItemName());
            movement.setCreatedBy(staffId);
            stockMovementRepository.save(movement);
        }

        if (hasCostData && item.getQuantity() != null && item.getQuantity() > 0) {
            item.setUnitCostSnapshot(totalDishCost.divide(BigDecimal.valueOf(item.getQuantity()), 2, RoundingMode.HALF_UP));
        }
        liveChangePublisher.branchMenuChanged(branchId);
    }

    @Override
    public void restockForDish(Integer branchId, OrderItemEntity item, Integer staffId) {
        LocalDateTime now = LocalDateTime.now();
        for (RecipeEntity recipe : recipeRepository.findByMenuItemId(item.getMenuItemId())) {
            BigDecimal amount = recipe.getQuantity().multiply(BigDecimal.valueOf(item.getQuantity()));
            if (inventoryRepository.add(branchId, recipe.getIngredientId(), amount, now) == 0) {
                continue;
            }
            List<InventoryBatchEntity> batches = batchRepository.findLatestNonExpiredForUpdate(
                branchId, recipe.getIngredientId(), LocalDate.now());
            if (!batches.isEmpty()) {
                InventoryBatchEntity targetBatch = batches.get(0);
                targetBatch.setRemainingQuantity(targetBatch.getRemainingQuantity().add(amount));
                batchRepository.save(targetBatch);
            }
            StockMovementEntity movement = new StockMovementEntity();
            movement.setBranchId(branchId);
            movement.setIngredientId(recipe.getIngredientId());
            movement.setType(StockMovementType.ADJUSTMENT);
            movement.setQuantity(amount);
            movement.setOrderId(item.getOrderId());
            movement.setNote("Trả lại kho: huỷ " + item.getQuantity() + " x " + item.getItemName());
            movement.setCreatedBy(staffId);
            stockMovementRepository.save(movement);
        }
        liveChangePublisher.branchMenuChanged(branchId);
    }

    @Override
    @Transactional(readOnly = true)
    public boolean enoughFor(Integer branchId, Integer menuItemId, int portions) {
        List<RecipeEntity> recipe = recipeRepository.findByMenuItemId(menuItemId);
        if (recipe.isEmpty()) {
            return true;
        }
        Map<Integer, BigDecimal> stock = stockOf(branchId);
        BigDecimal times = BigDecimal.valueOf(portions);
        return recipe.stream().allMatch(r -> stock.getOrDefault(r.getIngredientId(), BigDecimal.ZERO)
            .compareTo(r.getQuantity().multiply(times)) >= 0);
    }

    @Override
    @Transactional(readOnly = true)
    public Set<Integer> outOfStock(Integer branchId, Collection<Integer> menuItemIds) {
        if (menuItemIds.isEmpty()) {
            return Set.of();
        }
        Map<Integer, BigDecimal> stock = stockOf(branchId);
        return recipeRepository.findByMenuItemIdIn(menuItemIds).stream()
            .filter(r -> stock.getOrDefault(r.getIngredientId(), BigDecimal.ZERO).compareTo(r.getQuantity()) < 0)
            .map(RecipeEntity::getMenuItemId)
            .collect(Collectors.toSet());
    }

    @Override
    @Transactional
    public StockImportResponse importStock(Integer staffId, Integer branchId, List<StockImportRequest.Row> rows) {
        branchAccessGuard.check(staffId, branchId, Permission.STOCK_MANAGE);
        boolean canEditSharedCatalog = branchAccessGuard.hasGlobal(staffId, Permission.MENU_MANAGE);
        // Ingredients are matched by name, ignoring case and spacing, so a re-import updates instead of duplicating
        Map<String, IngredientEntity> byName = new HashMap<>();
        for (IngredientEntity i : ingredientRepository.findAll()) {
            byName.put(key(i.getName()), i);
        }
        Set<String> seenKeys = new HashSet<>();
        int created = 0;
        int updated = 0;
        int changed = 0;
        LocalDateTime now = LocalDateTime.now();
        for (StockImportRequest.Row row : rows) {
            String rowKey = key(row.name());
            if (!seenKeys.add(rowKey)) {
                throw new AppException(ErrorCode.INVALID_REQUEST,
                    "Trùng tên nguyên liệu trong danh sách nhập: " + row.name().trim());
            }
            IngredientEntity ingredient = byName.get(rowKey);
            if (ingredient == null) {
                if (row.unit() == null || row.unit().isBlank()) {
                    throw new AppException(ErrorCode.INVALID_REQUEST, "Unit is required for the new ingredient " + row.name().trim());
                }
                ingredient = new IngredientEntity();
                ingredient.setCode(nextCode());
                ingredient.setName(row.name().trim());
                ingredient.setUnit(row.unit().trim());
                ingredient.setMinStock(row.minStock() != null ? row.minStock() : BigDecimal.ZERO);
                ingredient = ingredientRepository.save(ingredient);
                byName.put(key(ingredient.getName()), ingredient);
                created++;
            } else if (row.minStock() != null && canEditSharedCatalog) {
                ingredient.setMinStock(row.minStock());
                ingredientRepository.save(ingredient);
            }

            inventoryRepository.createIfAbsent(branchId, ingredient.getId(), now);
            BranchInventoryEntity inventory = inventoryRepository.findByBranchIdAndIngredientIdForUpdate(branchId, ingredient.getId())
                .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Inventory not found after createIfAbsent"));
            BigDecimal difference = row.quantity().subtract(inventory.getQuantity());
            if (difference.signum() < 0) {
                consumeFefo(branchId, ingredient.getId(), difference.negate());
            }
            if (difference.signum() != 0) {
                StockMovementEntity movement = new StockMovementEntity();
                movement.setBranchId(branchId);
                movement.setIngredientId(ingredient.getId());
                movement.setType(StockMovementType.ADJUSTMENT);
                movement.setQuantity(difference);
                movement.setUnitCost(scaleZero(inventory.getAvgUnitCost()));
                movement.setNote("Kiểm kho / nhập từ file");
                movement.setCreatedBy(staffId);
                stockMovementRepository.save(movement);
                changed++;
            }
            inventory.setQuantity(row.quantity());
            inventoryRepository.save(inventory);
            updated++;
        }
        // One summary line; the per-ingredient differences are in stock_movements (type ADJUSTMENT)
        auditLogger.log(staffId, branchId, "STOCK_IMPORTED", "BRANCH", branchId, null,
            auditLogger.json(Map.of("rows", rows.size(), "newIngredients", created, "quantitiesChanged", changed)));
        liveChangePublisher.branchMenuChanged(branchId);
        log.info("Branch {}: stock import by staff {}, {} rows, {} new ingredients", branchId, staffId, rows.size(), created);
        return new StockImportResponse(created, updated);
    }

    private Map<Integer, BigDecimal> stockOf(Integer branchId) {
        return inventoryRepository.findByBranchId(branchId).stream()
            .collect(Collectors.toMap(BranchInventoryEntity::getIngredientId, BranchInventoryEntity::getQuantity));
    }

    private Map<Integer, IngredientEntity> ingredientsById(Collection<Integer> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        return ingredientRepository.findAllById(ids).stream()
            .collect(Collectors.toMap(IngredientEntity::getId, Function.identity()));
    }

    private static BigDecimal scaleZero(BigDecimal value) {
        return value != null && value.signum() > 0 ? value.setScale(0, RoundingMode.HALF_UP) : null;
    }

    private static String key(String name) {
        return name.trim().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
    }

    // NL0001, NL0002…: the first free code
    private String nextCode() {
        long n = ingredientRepository.count() + 1;
        while (ingredientRepository.findByCode(String.format("NL%04d", n)).isPresent()) {
            n++;
        }
        return String.format("NL%04d", n);
    }

    private BranchInventoryEntity findInventory(Integer branchId, Integer ingredientId) {
        return inventoryRepository.findByBranchIdAndIngredientId(branchId, ingredientId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND,
                "Ingredient " + ingredientId + " is not stocked at branch " + branchId));
    }
}
