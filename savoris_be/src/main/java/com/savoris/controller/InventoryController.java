package com.savoris.controller;

import com.savoris.security.Can;
import com.savoris.dto.request.RecordWasteRequest;
import com.savoris.dto.request.StockImportRequest;
import com.savoris.dto.request.UpdateInventoryRequest;
import com.savoris.dto.response.InventoryBatchResponse;
import com.savoris.dto.response.StockImportResponse;
import com.savoris.dto.response.InventoryResponse;
import com.savoris.dto.response.StockMovementResponse;
import com.savoris.service.InventoryService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import com.savoris.security.CurrentUser;
import org.springframework.security.access.prepost.PreAuthorize;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/inventory")
@RequiredArgsConstructor
@Tag(name = "Inventory", description = "Inventory management endpoints")
public class InventoryController {

    private final InventoryService inventoryService;

    @GetMapping("/branch/{branchId}/ingredient/{ingredientId}")
    @PreAuthorize(Can.STOCK_READ)
    @Operation(summary = "Lấy kho nguyên liệu")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<InventoryResponse> getInventory(@CurrentUser Integer staffId, @PathVariable Integer branchId, @PathVariable Integer ingredientId) {
        return ResponseEntity.ok(inventoryService.getInventory(staffId, branchId, ingredientId));
    }

    @PutMapping("/branch/{branchId}/ingredient/{ingredientId}")
    @PreAuthorize(Can.STOCK_MANAGE)
    @Operation(summary = "Cập nhật kho nguyên liệu")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<InventoryResponse> updateInventory(@CurrentUser Integer staffId, @PathVariable Integer branchId, @PathVariable Integer ingredientId, @Valid @RequestBody UpdateInventoryRequest request) {
        return ResponseEntity.ok(inventoryService.updateInventory(staffId, branchId, ingredientId, request));
    }

    @PostMapping("/branch/{branchId}/import")
    @PreAuthorize(Can.STOCK_MANAGE)
    @Operation(summary = "Nhập tồn kho (tay hoặc từ file Excel/CSV)",
        description = "rows: [{name, unit, quantity, minStock}]. Nguyên liệu chưa có sẽ được tạo (cần unit); số lượng là tồn thực tế hiện tại")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<StockImportResponse> importStock(@CurrentUser Integer staffId, @PathVariable Integer branchId,
                                                           @Valid @RequestBody StockImportRequest request) {
        return ResponseEntity.ok(inventoryService.importStock(staffId, branchId, request.rows()));
    }

    @GetMapping
    @PreAuthorize(Can.STOCK_READ)
    @Operation(summary = "Danh sách kho theo phạm vi (chi nhánh hoặc toàn chuỗi cho chủ chuỗi)")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<InventoryResponse>> getAll(@CurrentUser Integer staffId,
                                                          @RequestParam(required = false) Integer branchId) {
        return ResponseEntity.ok(inventoryService.getInventories(staffId, branchId));
    }

    @GetMapping("/low-stock")
    @PreAuthorize(Can.STOCK_READ)
    @Operation(summary = "Danh sách hàng hết/thiếu theo phạm vi")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<InventoryResponse>> getLowStockAll(@CurrentUser Integer staffId,
                                                                  @RequestParam(required = false) Integer branchId) {
        return ResponseEntity.ok(inventoryService.getLowStockItemsByScope(staffId, branchId));
    }

    @GetMapping("/movements")
    @PreAuthorize(Can.STOCK_READ)
    @Operation(summary = "Lịch sử xuất/nhập/hủy kho theo phạm vi")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<StockMovementResponse>> getMovementsAll(@CurrentUser Integer staffId,
                                                                       @RequestParam(required = false) Integer branchId,
                                                                       @RequestParam(required = false) Integer ingredientId) {
        return ResponseEntity.ok(inventoryService.getMovementsByScope(staffId, branchId, ingredientId));
    }

    @GetMapping("/branch/{branchId}")
    @PreAuthorize(Can.STOCK_READ)
    @Operation(summary = "Danh sách kho theo chi nhánh")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<InventoryResponse>> getByBranch(@CurrentUser Integer staffId, @PathVariable Integer branchId) {
        return ResponseEntity.ok(inventoryService.getInventoriesByBranch(staffId, branchId));
    }

    @GetMapping("/branch/{branchId}/low-stock")
    @PreAuthorize(Can.STOCK_READ)
    @Operation(summary = "Danh sách hàng hết/thiếu")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<InventoryResponse>> getLowStock(@CurrentUser Integer staffId, @PathVariable Integer branchId) {
        return ResponseEntity.ok(inventoryService.getLowStockItems(staffId, branchId));
    }

    @GetMapping("/branch/{branchId}/batches")
    @PreAuthorize(Can.STOCK_READ)
    @Operation(summary = "Danh sách lô hàng theo FEFO / sắp hết hạn")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<InventoryBatchResponse>> getBatches(@CurrentUser Integer staffId,
                                                                   @PathVariable Integer branchId,
                                                                   @RequestParam(required = false) Integer expiringDays) {
        return ResponseEntity.ok(inventoryService.getBatches(staffId, branchId, expiringDays));
    }

    @PostMapping("/branch/{branchId}/waste")
    @PreAuthorize(Can.STOCK_MANAGE)
    @Operation(summary = "Ghi nhận hao hụt / hủy hàng (trừ kho & lô FEFO, ghi audit)")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<InventoryResponse> recordWaste(@CurrentUser Integer staffId,
                                                         @PathVariable Integer branchId,
                                                         @Valid @RequestBody RecordWasteRequest request) {
        return ResponseEntity.ok(inventoryService.recordWaste(staffId, branchId, request));
    }

    @GetMapping("/branch/{branchId}/movements")
    @PreAuthorize(Can.STOCK_READ)
    @Operation(summary = "Lịch sử xuất/nhập/điều chuyển/hủy kho")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<StockMovementResponse>> getMovements(@CurrentUser Integer staffId,
                                                                    @PathVariable Integer branchId,
                                                                    @RequestParam(required = false) Integer ingredientId) {
        return ResponseEntity.ok(inventoryService.getMovements(staffId, branchId, ingredientId));
    }
}
