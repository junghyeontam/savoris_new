package com.savoris.controller;

import com.savoris.constant.ApprovalStatus;
import com.savoris.dto.request.ApprovalDecisionRequest;
import com.savoris.dto.response.ApprovalResponse;
import com.savoris.live.LiveEvents;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Permission;
import com.savoris.security.Can;
import com.savoris.security.CurrentUser;
import com.savoris.service.ApprovalService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.List;

@RestController
@RequestMapping("/approvals")
@RequiredArgsConstructor
@Tag(name = "Approval", description = "Hàng chờ duyệt: hủy món đã gửi bếp, giảm giá vượt ngưỡng, hoàn tiền")
public class ApprovalController {

    private final ApprovalService approvalService;
    private final LiveEvents liveEvents;
    private final BranchAccessGuard branchAccessGuard;

    @GetMapping
    @PreAuthorize(Can.APPROVAL_VIEW)
    @Operation(summary = "Hàng chờ duyệt", description = "status=PENDING (mặc định) hoặc lịch sử N ngày. Quản lý: chi nhánh mình; chủ chuỗi: chỉ xem")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<ApprovalResponse>> list(@CurrentUser Integer staffId,
                                                       @RequestParam(required = false) Integer branchId,
                                                       @RequestParam(required = false, defaultValue = "PENDING") String status,
                                                       @RequestParam(defaultValue = "7") int days) {
        ApprovalStatus filter = "ALL".equalsIgnoreCase(status) ? null : ApprovalStatus.valueOf(status.toUpperCase());
        return ResponseEntity.ok(approvalService.list(staffId, branchId, filter, days));
    }

    @GetMapping("/mine")
    @Operation(summary = "Yêu cầu của tôi", description = "Người yêu cầu xem trạng thái: Chờ duyệt / Đã duyệt / Từ chối")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<ApprovalResponse>> mine(@CurrentUser Integer staffId, @RequestParam(defaultValue = "2") int days) {
        return ResponseEntity.ok(approvalService.mine(staffId, days));
    }

    @PutMapping("/{id}/approve")
    @PreAuthorize(Can.APPROVAL_DECIDE)
    @Operation(summary = "Duyệt", description = "Không duyệt được yêu cầu của chính mình")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<ApprovalResponse> approve(@CurrentUser Integer staffId, @PathVariable Integer id,
                                                    @Valid @RequestBody(required = false) ApprovalDecisionRequest request) {
        return ResponseEntity.ok(approvalService.approve(staffId, id, request != null ? request.note() : null));
    }

    @PutMapping("/{id}/reject")
    @PreAuthorize(Can.APPROVAL_DECIDE)
    @Operation(summary = "Từ chối", description = "Bắt buộc ghi lý do")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<ApprovalResponse> reject(@CurrentUser Integer staffId, @PathVariable Integer id,
                                                   @Valid @RequestBody ApprovalDecisionRequest request) {
        return ResponseEntity.ok(approvalService.reject(staffId, id, request.note()));
    }

    // Everyone of the branch listens: the manager for new requests, the waiter and cashier for decisions
    @GetMapping(path = "/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @Operation(summary = "Luồng cập nhật duyệt (SSE)", description = "Sự kiện approvals-updated khi có yêu cầu mới hoặc vừa được duyệt/từ chối")
    @SecurityRequirement(name = "bearerAuth")
    public SseEmitter events(@CurrentUser Integer staffId, @RequestParam(required = false) Integer branchId) {
        Integer scope = branchAccessGuard.scopeAny(staffId, branchId,
            Permission.APPROVAL_VIEW, Permission.VOID_REQUEST, Permission.DISCOUNT_APPLY, Permission.REFUND_REQUEST);
        return liveEvents.subscribe(scope != null ? LiveEvents.approvals(scope) : LiveEvents.APPROVALS_CHAIN);
    }
}
