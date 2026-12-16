package com.savoris.controller;

import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Can;
import com.savoris.security.CurrentUser;
import com.savoris.security.Permission;
import com.savoris.dto.request.CreateMenuItemRequest;
import com.savoris.dto.request.UpdateMenuItemRequest;
import com.savoris.dto.response.MenuItemResponse;
import com.savoris.service.MenuItemService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/menu-items")
@RequiredArgsConstructor
@Tag(name = "Menu Item", description = "Menu item management endpoints")
public class MenuItemController {

    private final com.savoris.service.AuditLogger auditLogger;

    private final MenuItemService itemService;
    private final BranchAccessGuard branchAccessGuard;

    @PostMapping
    @PreAuthorize(Can.MENU_MANAGE_CHAIN)
    @Operation(summary = "Tạo mục menu")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<MenuItemResponse> create(@com.savoris.security.CurrentUser Integer staffId, @Valid @RequestBody CreateMenuItemRequest request) {
        MenuItemResponse created = itemService.createItem(request);
        auditLogger.log(staffId, null, "MENU_ITEM_CREATED", "MENU_ITEM", created.getId(), null, auditLogger.json(created));
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @GetMapping("/{itemId}")
    @PreAuthorize(Can.MENU_VIEW)
    @Operation(summary = "Lấy mục menu")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<MenuItemResponse> get(@CurrentUser Integer staffId, @PathVariable Integer itemId) {
        return ResponseEntity.ok(maskPriceIfHidden(staffId, itemService.getItem(itemId)));
    }

    @PutMapping("/{itemId}")
    @PreAuthorize(Can.MENU_MANAGE_CHAIN)
    @Operation(summary = "Cập nhật mục menu")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<MenuItemResponse> update(@com.savoris.security.CurrentUser Integer staffId, @PathVariable Integer itemId,
                                                   @Valid @RequestBody UpdateMenuItemRequest request) {
        MenuItemResponse before = itemService.getItem(itemId);
        MenuItemResponse after = itemService.updateItem(itemId, request);
        // A new price applies to new orders only: lines already ordered keep the price they were sold at
        boolean priceChanged = before.getBasePrice() != null && after.getBasePrice() != null
            && before.getBasePrice().compareTo(after.getBasePrice()) != 0;
        auditLogger.log(staffId, null, priceChanged ? "PRICE_CHANGED" : "MENU_ITEM_UPDATED", "MENU_ITEM", itemId,
            auditLogger.json(before), auditLogger.json(after), priceChanged ? after.getName() : null);
        return ResponseEntity.ok(after);
    }

    @DeleteMapping("/{itemId}")
    @PreAuthorize(Can.MENU_MANAGE_CHAIN)
    @Operation(summary = "Xoá mục menu")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<Void> delete(@com.savoris.security.CurrentUser Integer staffId, @PathVariable Integer itemId) {
        MenuItemResponse before = itemService.getItem(itemId);
        itemService.deleteItem(itemId);
        auditLogger.log(staffId, null, "MENU_ITEM_REMOVED", "MENU_ITEM", itemId, auditLogger.json(before), null);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/search")
    @PreAuthorize(Can.MENU_VIEW)
    @Operation(summary = "Tìm kiếm mục menu")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<MenuItemResponse>> search(@CurrentUser Integer staffId, @RequestParam String q) {
        List<MenuItemResponse> items = itemService.searchItems(q);
        if (!branchAccessGuard.has(staffId, Permission.PRICE_VIEW)) {
            items.forEach(i -> i.setBasePrice(null));
        }
        return ResponseEntity.ok(items);
    }

    private MenuItemResponse maskPriceIfHidden(Integer staffId, MenuItemResponse item) {
        if (!branchAccessGuard.has(staffId, Permission.PRICE_VIEW)) {
            item.setBasePrice(null);
        }
        return item;
    }
}
