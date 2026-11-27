package com.savoris.controller;

import com.savoris.dto.request.CreateRoleAssignmentRequest;
import com.savoris.dto.response.RoleAssignmentResponse;
import com.savoris.security.Can;
import com.savoris.security.CurrentUser;
import com.savoris.service.RoleAssignmentService;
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
@RequestMapping("/staff/{staffId}/assignments")
@RequiredArgsConstructor
@Tag(name = "Staff role assignments", description = "Vai trò bổ sung của nhân viên, mỗi vai trò gắn một chi nhánh")
public class RoleAssignmentController {

    private final RoleAssignmentService roleAssignmentService;

    @GetMapping
    @Operation(summary = "Danh sách phân công vai trò",
        description = "Bản thân xem toàn bộ; quản lý chỉ thấy phân công tại chi nhánh mình có quyền STAFF_VIEW")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<RoleAssignmentResponse>> list(@CurrentUser Integer actorId,
                                                             @PathVariable Integer staffId) {
        return ResponseEntity.ok(roleAssignmentService.list(actorId, staffId));
    }

    @PostMapping
    @PreAuthorize(Can.STAFF_MANAGE)
    @Operation(summary = "Cấp thêm vai trò tại một chi nhánh",
        description = "Không tự cấp cho mình; quản lý chi nhánh chỉ cấp vai trò đội chi nhánh tại chi nhánh mình quản lý")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<RoleAssignmentResponse> assign(@CurrentUser Integer actorId,
                                                         @PathVariable Integer staffId,
                                                         @Valid @RequestBody CreateRoleAssignmentRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(roleAssignmentService.assign(actorId, staffId, request));
    }

    @DeleteMapping("/{assignmentId}")
    @PreAuthorize(Can.STAFF_MANAGE)
    @Operation(summary = "Thu hồi vai trò bổ sung", description = "Có hiệu lực ngay ở request kế tiếp; giữ lịch sử")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<RoleAssignmentResponse> revoke(@CurrentUser Integer actorId,
                                                         @PathVariable Integer staffId,
                                                         @PathVariable Integer assignmentId) {
        return ResponseEntity.ok(roleAssignmentService.revoke(actorId, staffId, assignmentId));
    }
}
