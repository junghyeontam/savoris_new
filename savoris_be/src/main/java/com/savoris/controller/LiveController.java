package com.savoris.controller;

import com.savoris.live.LiveEvents;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.CurrentUser;
import com.savoris.security.Permission;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/live")
@RequiredArgsConstructor
@Tag(name = "Live", description = "Luồng cập nhật trực tiếp cho các màn hình vận hành")
public class LiveController {

    private final LiveEvents liveEvents;
    private final BranchAccessGuard branchAccessGuard;

    @GetMapping(path = "/branches/{branchId}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @Operation(summary = "Luồng cập nhật chi nhánh (SSE)",
        description = "Sự kiện branch-updated mỗi khi đơn, món, bàn, đặt bàn hoặc yêu cầu duyệt của chi nhánh thay đổi")
    @SecurityRequirement(name = "bearerAuth")
    public SseEmitter branch(@CurrentUser Integer staffId, @PathVariable Integer branchId) {
        branchAccessGuard.checkAny(staffId, branchId,
            Permission.RESERVATION_VIEW, Permission.FLOOR_VIEW, Permission.FLOOR_VIEW_OWN,
            Permission.ORDER_VIEW, Permission.ORDER_VIEW_OWN, Permission.TAKEAWAY_VIEW,
            Permission.PAYMENT_VIEW, Permission.KITCHEN_VIEW, Permission.APPROVAL_VIEW);
        return liveEvents.subscribe(LiveEvents.branch(branchId));
    }

    @GetMapping(path = "/orders/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @Operation(summary = "Luồng cập nhật đơn hàng toàn chuỗi (SSE)",
        description = "Chỉ dành cho vai trò có CHAIN_SCOPE (Chủ chuỗi / Kế toán) theo dõi đơn toàn chuỗi trực tiếp")
    @SecurityRequirement(name = "bearerAuth")
    public SseEmitter chainOrders(@CurrentUser Integer staffId) {
        if (!branchAccessGuard.hasGlobal(staffId, Permission.CHAIN_SCOPE)
            || (!branchAccessGuard.hasGlobal(staffId, Permission.ORDER_VIEW)
                && !branchAccessGuard.hasGlobal(staffId, Permission.TAKEAWAY_VIEW))) {
            throw new com.savoris.exception.AppException(com.savoris.exception.ErrorCode.FORBIDDEN,
                "Only chain-scoped accounts can subscribe to all-branch order events");
        }
        return liveEvents.subscribe(LiveEvents.ORDERS_CHAIN);
    }
}
