package com.savoris.controller;

import com.savoris.security.Can;
import com.savoris.dto.request.CreatePromotionRequest;
import com.savoris.dto.response.PromotionCheckResponse;
import com.savoris.dto.response.PromotionResponse;
import com.savoris.security.CurrentUser;
import com.savoris.service.PromotionService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;

@RestController
@RequestMapping("/promotions")
@RequiredArgsConstructor
@Tag(name = "Promotion", description = "Mã khuyến mãi")
public class PromotionController {

    private final com.savoris.service.AuditLogger auditLogger;

    private final PromotionService promotionService;

    @PostMapping
    @PreAuthorize(Can.MENU_MANAGE_CHAIN)
    @Operation(summary = "Tạo mã khuyến mãi", description = "PERCENT (có thể giới hạn maxDiscount) hoặc FIXED_AMOUNT; branchIds rỗng = cả chuỗi")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<PromotionResponse> create(@CurrentUser Integer staffId, @Valid @RequestBody CreatePromotionRequest request) {
        PromotionResponse created = promotionService.createPromotion(request);
        auditLogger.log(staffId, null, "PROMOTION_CREATED", "PROMOTION", created.getId(), null, auditLogger.json(created));
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PutMapping("/{promotionId}")
    @PreAuthorize(Can.MENU_MANAGE_CHAIN)
    @Operation(summary = "Sửa mã khuyến mãi")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<PromotionResponse> update(@CurrentUser Integer staffId, @PathVariable Integer promotionId,
                                                    @Valid @RequestBody CreatePromotionRequest request) {
        String beforeJson = snapshotPromotion(promotionId);
        PromotionResponse after = promotionService.updatePromotion(promotionId, request);
        auditLogger.log(staffId, null, "PROMOTION_UPDATED", "PROMOTION", promotionId, beforeJson, auditLogger.json(after));
        return ResponseEntity.ok(after);
    }

    @PutMapping("/{promotionId}/deactivate")
    @PreAuthorize(Can.MENU_MANAGE_CHAIN)
    @Operation(summary = "Ngừng mã khuyến mãi")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<PromotionResponse> deactivate(@CurrentUser Integer staffId, @PathVariable Integer promotionId) {
        String beforeJson = snapshotPromotion(promotionId);
        PromotionResponse after = promotionService.deactivatePromotion(promotionId);
        auditLogger.log(staffId, null, "PROMOTION_DEACTIVATED", "PROMOTION", promotionId, beforeJson, auditLogger.json(after));
        return ResponseEntity.ok(after);
    }

    @PutMapping("/{promotionId}/activate")
    @PreAuthorize(Can.MENU_MANAGE_CHAIN)
    @Operation(summary = "Kích hoạt lại mã khuyến mãi")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<PromotionResponse> activate(@CurrentUser Integer staffId, @PathVariable Integer promotionId) {
        String beforeJson = snapshotPromotion(promotionId);
        PromotionResponse after = promotionService.activatePromotion(promotionId);
        auditLogger.log(staffId, null, "PROMOTION_ACTIVATED", "PROMOTION", promotionId, beforeJson, auditLogger.json(after));
        return ResponseEntity.ok(after);
    }

    private String snapshotPromotion(Integer promotionId) {
        return promotionService.getPromotions().stream()
            .filter(p -> p.getId().equals(promotionId))
            .findFirst()
            .map(auditLogger::json)
            .orElse(null);
    }

    @GetMapping
    @PreAuthorize(Can.DISCOUNT_CODES)
    @Operation(summary = "Danh sách mã khuyến mãi")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<PromotionResponse>> list(@CurrentUser Integer staffId) {
        return ResponseEntity.ok(promotionService.getPromotions(staffId));
    }

    @GetMapping("/check")
    @PreAuthorize(Can.DISCOUNT_CODES)
    @Operation(summary = "Thử mã", description = "Xem mã có dùng được cho đơn này không và được giảm bao nhiêu (không trừ lượt dùng)")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<PromotionCheckResponse> check(@CurrentUser Integer staffId, @RequestParam String code,
                                                        @RequestParam Integer branchId, @RequestParam BigDecimal orderAmount) {
        return ResponseEntity.ok(promotionService.check(staffId, code, branchId, orderAmount));
    }
}
