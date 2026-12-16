package com.savoris.service;

import com.savoris.dto.request.RecordWasteRequest;
import com.savoris.dto.request.StockImportRequest;
import com.savoris.dto.request.UpdateInventoryRequest;
import com.savoris.dto.response.InventoryBatchResponse;
import com.savoris.dto.response.InventoryResponse;
import com.savoris.dto.response.StockImportResponse;
import com.savoris.dto.response.StockMovementResponse;
import com.savoris.entity.OrderItemEntity;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Set;

public interface InventoryService {
    InventoryResponse getInventory(Integer staffId, Integer branchId, Integer ingredientId);
    InventoryResponse updateInventory(Integer staffId, Integer branchId, Integer ingredientId, UpdateInventoryRequest request);
    List<InventoryResponse> getInventoriesByBranch(Integer staffId, Integer branchId);
    List<InventoryResponse> getInventories(Integer staffId, Integer branchId);
    List<InventoryResponse> getLowStockItems(Integer staffId, Integer branchId);
    List<InventoryResponse> getLowStockItemsByScope(Integer staffId, Integer branchId);
    void deductForDish(Integer branchId, OrderItemEntity item, Integer staffId);
    // Puts back what deductForDish took, e.g. for a ready-made dish of an order cancelled before it was paid
    void restockForDish(Integer branchId, OrderItemEntity item, Integer staffId);
    // true when the branch holds every ingredient of the dish's recipe for that many portions (no recipe = true)
    boolean enoughFor(Integer branchId, Integer menuItemId, int portions);
    // Dishes among these that cannot make even one portion from the branch's stock
    Set<Integer> outOfStock(Integer branchId, Collection<Integer> menuItemIds);
    // Stock taken by hand or from a spreadsheet: creates missing ingredients and sets each quantity
    StockImportResponse importStock(Integer staffId, Integer branchId, List<StockImportRequest.Row> rows);

    // Phase 4: Batches (FEFO), waste recording, movement ledger, weighted average cost
    List<InventoryBatchResponse> getBatches(Integer staffId, Integer branchId, Integer expiringDays);
    InventoryResponse recordWaste(Integer staffId, Integer branchId, RecordWasteRequest request);
    List<StockMovementResponse> getMovements(Integer staffId, Integer branchId, Integer ingredientId);
    List<StockMovementResponse> getMovementsByScope(Integer staffId, Integer branchId, Integer ingredientId);

    /** Adds stock inside an existing transaction and updates weighted average unit cost. */
    void addStockWithCost(Integer branchId, Integer ingredientId, BigDecimal quantity, BigDecimal unitCost, LocalDateTime now);

    /** Consumes FEFO batches inside an existing transaction and returns weighted unit cost & earliest expiry consumed. */
    FefoConsumption consumeFefo(Integer branchId, Integer ingredientId, BigDecimal quantity);

    record FefoConsumption(BigDecimal unitCost, LocalDate earliestExpiry) {}
}
