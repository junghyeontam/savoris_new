package com.savoris.controller;

import com.savoris.security.Can;
import com.savoris.dto.request.CreateStaffRequest;
import com.savoris.dto.request.ResetPasswordRequest;
import com.savoris.dto.request.UpdateStaffRequest;
import com.savoris.dto.response.StaffDetailResponse;
import com.savoris.dto.response.ErrorResponse;
import com.savoris.service.StaffService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import com.savoris.security.CurrentUser;
import org.springframework.security.access.prepost.PreAuthorize;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/staff")
@RequiredArgsConstructor
@Tag(name = "Staff", description = "Staff management endpoints")
public class StaffController {

    private final StaffService staffService;

    @PostMapping
    @PreAuthorize(Can.STAFF_MANAGE)
    @Operation(summary = "Tạo nhân viên mới")
    @SecurityRequirement(name = "bearerAuth")
    @ApiResponses({
        @ApiResponse(responseCode = "201", description = "Nhân viên đã được tạo"),
        @ApiResponse(responseCode = "400", description = "Dữ liệu không hợp lệ", content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    public ResponseEntity<StaffDetailResponse> createStaff(@CurrentUser Integer actorId, @Valid @RequestBody CreateStaffRequest request) {
        StaffDetailResponse created = staffService.createStaff(actorId, request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @GetMapping("/{staffId}")
    @Operation(summary = "Lấy thông tin nhân viên")
    @SecurityRequirement(name = "bearerAuth")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Thông tin nhân viên"),
        @ApiResponse(responseCode = "404", description = "Không tìm thấy nhân viên", content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    public ResponseEntity<StaffDetailResponse> getStaff(@CurrentUser Integer actorId, @PathVariable Integer staffId) {
        return ResponseEntity.ok(staffService.getStaff(actorId, staffId));
    }

    @PutMapping("/{staffId}")
    @PreAuthorize(Can.STAFF_MANAGE)
    @Operation(summary = "Cập nhật nhân viên")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<StaffDetailResponse> updateStaff(@CurrentUser Integer actorId, @PathVariable Integer staffId, @Valid @RequestBody UpdateStaffRequest request) {
        return ResponseEntity.ok(staffService.updateStaff(actorId, staffId, request));
    }

    @DeleteMapping("/{staffId}")
    @PreAuthorize(Can.STAFF_MANAGE)
    @Operation(summary = "Cho nghỉ việc", description = "Không xóa tài khoản: giữ lịch sử, chỉ không đăng nhập được nữa")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<Void> deleteStaff(@CurrentUser Integer actorId, @PathVariable Integer staffId) {
        staffService.deleteStaff(actorId, staffId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/branch/{branchId}")
    @PreAuthorize(Can.STAFF_VIEW)
    @Operation(summary = "Danh sách nhân viên theo chi nhánh")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<StaffDetailResponse>> getStaffByBranch(@CurrentUser Integer actorId, @PathVariable Integer branchId) {
        return ResponseEntity.ok(staffService.getStaffByBranch(actorId, branchId));
    }

    @GetMapping("/search")
    @PreAuthorize(Can.STAFF_VIEW)
    @Operation(summary = "Tìm kiếm nhân viên")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<StaffDetailResponse>> searchStaff(@CurrentUser Integer actorId, @RequestParam(name = "q", required = false) String query) {
        return ResponseEntity.ok(staffService.searchStaff(actorId, query));
    }

    @GetMapping
    @PreAuthorize(Can.STAFF_VIEW)
    @Operation(summary = "Danh sách nhân viên", description = "Chủ chuỗi: toàn chuỗi, lọc theo chi nhánh/vai trò; quản lý: luôn là chi nhánh mình")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<StaffDetailResponse>> list(@CurrentUser Integer actorId,
                                                          @RequestParam(required = false) Integer branchId,
                                                          @RequestParam(required = false) com.savoris.constant.StaffRole role,
                                                          @RequestParam(name = "q", required = false) String query) {
        return ResponseEntity.ok(staffService.list(actorId, branchId, role, query));
    }

    @PutMapping("/{staffId}/lock")
    @PreAuthorize(Can.STAFF_MANAGE)
    @Operation(summary = "Khóa tài khoản", description = "Đăng xuất mọi phiên; mở lại được")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<StaffDetailResponse> lock(@CurrentUser Integer actorId, @PathVariable Integer staffId) {
        return ResponseEntity.ok(staffService.lock(actorId, staffId));
    }

    @PutMapping("/{staffId}/unlock")
    @PreAuthorize(Can.STAFF_MANAGE)
    @Operation(summary = "Mở khóa tài khoản")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<StaffDetailResponse> unlock(@CurrentUser Integer actorId, @PathVariable Integer staffId) {
        return ResponseEntity.ok(staffService.unlock(actorId, staffId));
    }

    @PutMapping("/{staffId}/password")
    @PreAuthorize(Can.STAFF_MANAGE)
    @Operation(summary = "Đặt lại mật khẩu cho nhân viên",
        description = "Dùng khi nhân viên quên mật khẩu. Quản lý chỉ đặt lại cho nhân viên chi nhánh mình; mọi phiên đăng nhập cũ bị thu hồi")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<Void> resetPassword(@CurrentUser Integer actorId, @PathVariable Integer staffId,
                                              @Valid @RequestBody ResetPasswordRequest request) {
        staffService.resetPassword(actorId, staffId, request.getNewPassword());
        return ResponseEntity.noContent().build();
    }
}
