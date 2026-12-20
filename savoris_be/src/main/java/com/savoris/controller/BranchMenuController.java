package com.savoris.controller;

import com.savoris.security.Can;
import com.savoris.dto.response.BranchMenuItemResponse;
import com.savoris.security.CurrentUser;
import com.savoris.service.BranchMenuService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;

@RestController
@RequestMapping("/branches/{branchId}/menu")
@RequiredArgsConstructor
@Tag(name = "Branch menu", description = "Menu của từng chi nhánh: báo hết món, giá riêng")
public class BranchMenuController {

    private final com.savoris.service.AuditLogger auditLogger;

    private final BranchMenuService branchMenuService;
    private final com.savoris.security.BranchAccessGuard branchAccessGuard;

    public record AvailabilityRequest(@NotNull(message = "available is required") Boolean available) {
    }

    // price null = back to the chain price
    public record PriceRequest(@DecimalMin(value = "0", message = "Price must not be negative") BigDecimal price) {
    }

    @GetMapping
    @PreAuthorize(Can.MENU_VIEW)
    @Operation(summary = "Menu chi nhánh", description = "Giá đang áp dụng tại chi nhánh và món nào còn bán")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<BranchMenuItemResponse>> getMenu(@CurrentUser Integer staffId, @PathVariable Integer branchId) {
        List<BranchMenuItemResponse> menu = branchMenuService.getMenu(staffId, branchId);
        // Kitchen and bar see the dishes and what is sold out, never the prices
        if (!branchAccessGuard.has(staffId, com.savoris.security.Permission.PRICE_VIEW)) {
            menu.forEach(BranchMenuController::stripPrices);
        }
        return ResponseEntity.ok(menu);
    }

    @PutMapping("/{menuItemId}/availability")
    @PreAuthorize(Can.MENU_AVAILABILITY)
    @Operation(summary = "Báo hết món / bán lại", description = "{\"available\": false} = hết món; đơn mới gọi món này bị từ chối")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<BranchMenuItemResponse> setAvailability(@CurrentUser Integer staffId, @PathVariable Integer branchId,
                                                                  @PathVariable Integer menuItemId,
                                                                  @Valid @RequestBody AvailabilityRequest request) {
        BranchMenuItemResponse before = findMenuItem(staffId, branchId, menuItemId);
        BranchMenuItemResponse after = branchMenuService.setAvailability(staffId, branchId, menuItemId, request.available());
        auditLogger.log(staffId, branchId, request.available() ? "MENU_ITEM_BACK" : "MENU_ITEM_SOLD_OUT", "MENU_ITEM", menuItemId,
            auditLogger.json(before), auditLogger.json(after), after.getName());
        if (!branchAccessGuard.has(staffId, com.savoris.security.Permission.PRICE_VIEW)) {
            stripPrices(after);
        }
        return ResponseEntity.ok(after);
    }

    private static void stripPrices(BranchMenuItemResponse item) {
        item.setBasePrice(null);
        item.setBranchPrice(null);
        item.setPrice(null);
    }

    @PutMapping("/{menuItemId}/price")
    @PreAuthorize(Can.MENU_MANAGE)
    @Operation(summary = "Giá riêng của chi nhánh", description = "{\"price\": 60000}; {\"price\": null} = quay về giá chung của chuỗi")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<BranchMenuItemResponse> setPrice(@CurrentUser Integer staffId, @PathVariable Integer branchId,
                                                           @PathVariable Integer menuItemId,
                                                           @Valid @RequestBody PriceRequest request) {
        BranchMenuItemResponse before = findMenuItem(staffId, branchId, menuItemId);
        BranchMenuItemResponse after = branchMenuService.setPrice(staffId, branchId, menuItemId, request.price());
        auditLogger.log(staffId, branchId, "PRICE_CHANGED", "MENU_ITEM", menuItemId,
            auditLogger.json(before), auditLogger.json(after), after.getName());
        return ResponseEntity.ok(after);
    }

    private BranchMenuItemResponse findMenuItem(Integer staffId, Integer branchId, Integer menuItemId) {
        return branchMenuService.getMenu(staffId, branchId).stream()
            .filter(item -> java.util.Objects.equals(item.getMenuItemId(), menuItemId))
            .findFirst()
            .orElse(null);
    }
}
