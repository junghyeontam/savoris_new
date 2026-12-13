package com.savoris.controller;

import com.savoris.security.Can;
import com.savoris.dto.request.CreateBranchRequest;
import com.savoris.dto.request.UpdateBranchRequest;
import com.savoris.dto.response.BranchResponse;
import com.savoris.dto.response.ErrorResponse;
import com.savoris.service.BranchService;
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
@RequestMapping("/branches")
@RequiredArgsConstructor
@Tag(name = "Branch", description = "Branch management endpoints")
public class BranchController {

    private final BranchService branchService;

    @PostMapping
    @PreAuthorize(Can.BRANCH_MANAGE_CHAIN)
    @Operation(
        summary = "Tạo chi nhánh mới",
        description = "Tạo một chi nhánh mới với thông tin cơ bản"
    )
    @SecurityRequirement(name = "bearerAuth")
    @ApiResponses({
        @ApiResponse(responseCode = "201", description = "Chi nhánh đã được tạo"),
        @ApiResponse(responseCode = "400", description = "Dữ liệu không hợp lệ",
            content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Chưa xác thực",
            content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    public ResponseEntity<BranchResponse> createBranch(@CurrentUser Integer staffId, @Valid @RequestBody CreateBranchRequest request) {
        BranchResponse response = branchService.createBranch(staffId, request);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @GetMapping("/{branchId}")
    @Operation(
        summary = "Lấy thông tin chi nhánh",
        description = "Lấy chi tiết thông tin của một chi nhánh"
    )
    @SecurityRequirement(name = "bearerAuth")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Thông tin chi nhánh"),
        @ApiResponse(responseCode = "404", description = "Không tìm thấy chi nhánh",
            content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Chưa xác thực",
            content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    public ResponseEntity<BranchResponse> getBranch(@PathVariable Integer branchId) {
        BranchResponse response = branchService.getBranch(branchId);
        return ResponseEntity.ok(response);
    }

    @PutMapping("/{branchId}")
    @PreAuthorize(Can.BRANCH_MANAGE)
    @Operation(
        summary = "Cập nhật chi nhánh",
        description = "Cập nhật thông tin của chi nhánh"
    )
    @SecurityRequirement(name = "bearerAuth")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Chi nhánh đã được cập nhật"),
        @ApiResponse(responseCode = "400", description = "Dữ liệu không hợp lệ",
            content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "404", description = "Không tìm thấy chi nhánh",
            content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Chưa xác thực",
            content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    public ResponseEntity<BranchResponse> updateBranch(
        @CurrentUser Integer staffId,
        @PathVariable Integer branchId,
        @Valid @RequestBody UpdateBranchRequest request
    ) {
        BranchResponse response = branchService.updateBranch(staffId, branchId, request);
        return ResponseEntity.ok(response);
    }

    @DeleteMapping("/{branchId}")
    @PreAuthorize(Can.BRANCH_MANAGE)
    @Operation(
        summary = "Lưu trữ chi nhánh",
        description = "Không xóa: chi nhánh chuyển sang Lưu trữ, giữ nguyên lịch sử"
    )
    @SecurityRequirement(name = "bearerAuth")
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "Chi nhánh đã được xoá"),
        @ApiResponse(responseCode = "404", description = "Không tìm thấy chi nhánh",
            content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Chưa xác thực",
            content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    public ResponseEntity<Void> deleteBranch(@CurrentUser Integer staffId, @PathVariable Integer branchId) {
        branchService.deleteBranch(staffId, branchId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping
    @Operation(
        summary = "Danh sách chi nhánh",
        description = "Lấy danh sách tất cả chi nhánh hoạt động"
    )
    @SecurityRequirement(name = "bearerAuth")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Danh sách chi nhánh"),
        @ApiResponse(responseCode = "401", description = "Chưa xác thực",
            content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    public ResponseEntity<List<BranchResponse>> getAllBranches(@CurrentUser Integer staffId,
                                                               @RequestParam(name = "all", defaultValue = "false") boolean all) {
        List<BranchResponse> response = branchService.getAllBranches(staffId, all);
        return ResponseEntity.ok(response);
    }

    @GetMapping("/search")
    @Operation(
        summary = "Tìm kiếm chi nhánh",
        description = "Tìm kiếm chi nhánh theo tên"
    )
    @SecurityRequirement(name = "bearerAuth")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Danh sách chi nhánh tìm kiếm được"),
        @ApiResponse(responseCode = "401", description = "Chưa xác thực",
            content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    public ResponseEntity<List<BranchResponse>> searchBranches(
        @RequestParam(name = "q") String query
    ) {
        List<BranchResponse> response = branchService.searchBranches(query);
        return ResponseEntity.ok(response);
    }

    @PutMapping("/{branchId}/status")
    @PreAuthorize(Can.BRANCH_MANAGE)
    @Operation(summary = "Đổi trạng thái chi nhánh", description = "ACTIVE: Đang hoạt động, INACTIVE: Tạm ngưng, CLOSED: Lưu trữ")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<BranchResponse> setStatus(@CurrentUser Integer staffId, @PathVariable Integer branchId,
                                                    @Valid @RequestBody com.savoris.dto.request.BranchStatusRequest request) {
        return ResponseEntity.ok(branchService.setStatus(staffId, branchId, request.status()));
    }

    @PutMapping("/{branchId}/manager")
    @PreAuthorize(Can.BRANCH_MANAGE)
    @Operation(summary = "Gán quản lý chi nhánh", description = "lockPrevious=true: khóa tài khoản quản lý cũ của chi nhánh")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<BranchResponse> assignManager(@CurrentUser Integer staffId, @PathVariable Integer branchId,
                                                        @Valid @RequestBody com.savoris.dto.request.AssignManagerRequest request) {
        return ResponseEntity.ok(branchService.assignManager(staffId, branchId, request.staffId(), request.lockPrevious()));
    }

    @DeleteMapping("/{branchId}/manager")
    @PreAuthorize(Can.BRANCH_MANAGE)
    @Operation(summary = "Gỡ quản lý chi nhánh")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<BranchResponse> unassignManager(@CurrentUser Integer staffId, @PathVariable Integer branchId) {
        return ResponseEntity.ok(branchService.unassignManager(staffId, branchId));
    }
}
