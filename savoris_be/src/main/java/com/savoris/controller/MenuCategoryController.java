package com.savoris.controller;

import com.savoris.security.Can;
import com.savoris.dto.request.CreateMenuCategoryRequest;
import com.savoris.dto.request.UpdateMenuCategoryRequest;
import com.savoris.dto.response.MenuCategoryResponse;
import com.savoris.service.MenuCategoryService;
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
@RequestMapping("/menu-categories")
@RequiredArgsConstructor
@Tag(name = "Menu Category", description = "Menu category management endpoints")
public class MenuCategoryController {

    private final com.savoris.service.AuditLogger auditLogger;

    private final MenuCategoryService categoryService;

    @PostMapping
    @PreAuthorize(Can.MENU_MANAGE_CHAIN)
    @Operation(summary = "Tạo danh mục menu")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<MenuCategoryResponse> create(@com.savoris.security.CurrentUser Integer staffId, @Valid @RequestBody CreateMenuCategoryRequest request) {
        MenuCategoryResponse created = categoryService.createCategory(request);
        auditLogger.log(staffId, null, "MENU_CATEGORY_CREATED", "MENU_CATEGORY", created.getId(), null, auditLogger.json(created));
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @GetMapping("/{categoryId}")
    @PreAuthorize(Can.MENU_VIEW)
    @Operation(summary = "Lấy danh mục menu")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<MenuCategoryResponse> get(@PathVariable Integer categoryId) {
        return ResponseEntity.ok(categoryService.getCategory(categoryId));
    }

    @PutMapping("/{categoryId}")
    @PreAuthorize(Can.MENU_MANAGE_CHAIN)
    @Operation(summary = "Cập nhật danh mục menu")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<MenuCategoryResponse> update(@com.savoris.security.CurrentUser Integer staffId, @PathVariable Integer categoryId,
                                                       @Valid @RequestBody UpdateMenuCategoryRequest request) {
        MenuCategoryResponse before = categoryService.getCategory(categoryId);
        MenuCategoryResponse after = categoryService.updateCategory(categoryId, request);
        auditLogger.log(staffId, null, "MENU_CATEGORY_UPDATED", "MENU_CATEGORY", categoryId, auditLogger.json(before), auditLogger.json(after));
        return ResponseEntity.ok(after);
    }

    @DeleteMapping("/{categoryId}")
    @PreAuthorize(Can.MENU_MANAGE_CHAIN)
    @Operation(summary = "Xoá danh mục menu")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<Void> delete(@com.savoris.security.CurrentUser Integer staffId, @PathVariable Integer categoryId) {
        MenuCategoryResponse before = categoryService.getCategory(categoryId);
        categoryService.deleteCategory(categoryId);
        auditLogger.log(staffId, null, "MENU_CATEGORY_REMOVED", "MENU_CATEGORY", categoryId, auditLogger.json(before), null);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/search")
    @PreAuthorize(Can.MENU_VIEW)
    @Operation(summary = "Tìm kiếm danh mục")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<MenuCategoryResponse>> search(@RequestParam String q) {
        return ResponseEntity.ok(categoryService.searchCategories(q));
    }
}
