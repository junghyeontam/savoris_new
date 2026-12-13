package com.savoris.controller;

import com.savoris.security.Can;
import com.savoris.security.CurrentUser;
import com.savoris.service.WaitlistService;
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
@RequiredArgsConstructor
@Tag(name = "Waitlist", description = "Danh sách chờ bàn khi chi nhánh kín chỗ")
public class WaitlistController {

    private final WaitlistService waitlistService;

    @PostMapping("/branches/{branchId}/waitlist")
    @PreAuthorize(Can.RESERVATION_MANAGE)
    @Operation(summary = "Thêm khách vào danh sách chờ bàn")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<WaitlistService.WaitlistEntryResponse> add(@CurrentUser Integer staffId,
                                                                     @PathVariable Integer branchId,
                                                                     @Valid @RequestBody WaitlistService.CreateWaitlistRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(waitlistService.add(staffId, branchId, request));
    }

    @GetMapping("/branches/{branchId}/waitlist")
    @PreAuthorize(Can.RESERVATION_VIEW)
    @Operation(summary = "Danh sách khách đang chờ bàn tại chi nhánh")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<WaitlistService.WaitlistEntryResponse>> list(@CurrentUser Integer staffId,
                                                                            @PathVariable Integer branchId,
                                                                            @RequestParam(defaultValue = "true") boolean activeOnly) {
        return ResponseEntity.ok(waitlistService.list(staffId, branchId, activeOnly));
    }

    @PatchMapping("/waitlist/{waitlistId}/status")
    @PreAuthorize(Can.RESERVATION_MANAGE)
    @Operation(summary = "Cập nhật trạng thái khách chờ (NOTIFIED / SEATED / CANCELLED / EXPIRED)")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<WaitlistService.WaitlistEntryResponse> updateStatus(@CurrentUser Integer staffId,
                                                                              @PathVariable Integer waitlistId,
                                                                              @Valid @RequestBody WaitlistService.UpdateStatusRequest request) {
        return ResponseEntity.ok(waitlistService.updateStatus(staffId, waitlistId, request != null ? request.status() : null));
    }
}
