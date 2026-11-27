package com.savoris.controller;

import com.savoris.dto.request.BranchScheduleRequests;
import com.savoris.dto.response.BranchScheduleResponses;
import com.savoris.security.Can;
import com.savoris.security.CurrentUser;
import com.savoris.service.BranchScheduleService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/branches/{branchId}")
@RequiredArgsConstructor
@Tag(name = "Branch schedule", description = "Giờ mở cửa, ngày nghỉ và chính sách đặt bàn của chi nhánh")
public class BranchScheduleController {

    private final BranchScheduleService scheduleService;

    @GetMapping("/opening-hours")
    @Operation(summary = "Giờ mở cửa theo thứ trong tuần", description = "usingDefault = chi nhánh đang dùng giờ mặc định của chuỗi")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<BranchScheduleResponses.OpeningHours> hours(@CurrentUser Integer staffId, @PathVariable Integer branchId) {
        return ResponseEntity.ok(scheduleService.getHours(staffId, branchId));
    }

    @PutMapping("/opening-hours")
    @PreAuthorize(Can.BRANCH_SETTINGS)
    @Operation(summary = "Đặt giờ mở cửa cả tuần", description = "Danh sách rỗng = quay về giờ mặc định của chuỗi; có audit")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<BranchScheduleResponses.OpeningHours> setHours(@CurrentUser Integer staffId, @PathVariable Integer branchId,
                                                                         @Valid @RequestBody BranchScheduleRequests.OpeningHours request) {
        return ResponseEntity.ok(scheduleService.setHours(staffId, branchId, request));
    }

    @GetMapping("/closures")
    @Operation(summary = "Ngày nghỉ sắp tới")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<BranchScheduleResponses.Closure>> closures(@CurrentUser Integer staffId, @PathVariable Integer branchId) {
        return ResponseEntity.ok(scheduleService.getClosures(staffId, branchId));
    }

    @PostMapping("/closures")
    @PreAuthorize(Can.BRANCH_SETTINGS)
    @Operation(summary = "Thêm ngày nghỉ", description = "Lịch đặt đã có trong ngày được giữ nguyên và báo số lượng để liên hệ khách")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<BranchScheduleResponses.Closure> addClosure(@CurrentUser Integer staffId, @PathVariable Integer branchId,
                                                                      @Valid @RequestBody BranchScheduleRequests.Closure request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(scheduleService.addClosure(staffId, branchId, request));
    }

    @DeleteMapping("/closures/{closureId}")
    @PreAuthorize(Can.BRANCH_SETTINGS)
    @Operation(summary = "Bỏ ngày nghỉ")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<Void> removeClosure(@CurrentUser Integer staffId, @PathVariable Integer branchId, @PathVariable Integer closureId) {
        scheduleService.removeClosure(staffId, branchId, closureId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/reservation-policy")
    @Operation(summary = "Chính sách đặt bàn của chi nhánh")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<BranchScheduleResponses.ReservationPolicy> policy(@CurrentUser Integer staffId, @PathVariable Integer branchId) {
        return ResponseEntity.ok(scheduleService.getPolicy(staffId, branchId));
    }

    @PutMapping("/reservation-policy")
    @PreAuthorize(Can.BRANCH_SETTINGS)
    @Operation(summary = "Đổi chính sách đặt bàn", description = "Bước khung giờ, thời lượng giữ bàn, sức chứa, thời hạn giữ chỗ, thời gian chờ khách; có audit")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<BranchScheduleResponses.ReservationPolicy> setPolicy(@CurrentUser Integer staffId, @PathVariable Integer branchId,
                                                                               @Valid @RequestBody BranchScheduleRequests.ReservationPolicy request) {
        return ResponseEntity.ok(scheduleService.setPolicy(staffId, branchId, request));
    }
}
