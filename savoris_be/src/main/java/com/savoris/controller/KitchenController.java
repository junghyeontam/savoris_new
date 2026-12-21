package com.savoris.controller;

import com.savoris.security.Can;
import com.savoris.dto.response.BranchLoadResponse;
import com.savoris.dto.response.KitchenTicketResponse;
import com.savoris.live.LiveEvents;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.CurrentUser;
import com.savoris.security.Permission;
import org.springframework.http.MediaType;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import com.savoris.service.KitchenService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.security.access.prepost.PreAuthorize;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/kitchen")
@RequiredArgsConstructor
@Tag(name = "Kitchen", description = "Kitchen display (KDS) and peak-hour load")
public class KitchenController {

    private final KitchenService kitchenService;
    private final com.savoris.service.OrderService orderService;
    private final LiveEvents liveEvents;
    private final BranchAccessGuard branchAccessGuard;

    @GetMapping(path = "/branches/{branchId}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @PreAuthorize(Can.KITCHEN_VIEW)
    @Operation(summary = "Luồng cập nhật bếp (SSE)", description = "Gửi sự kiện queue-updated mỗi khi món của chi nhánh thay đổi, để màn hình bếp tải lại ngay")
    @SecurityRequirement(name = "bearerAuth")
    public SseEmitter events(@CurrentUser Integer staffId, @PathVariable Integer branchId) {
        branchAccessGuard.check(staffId, branchId, Permission.KITCHEN_VIEW);
        return liveEvents.subscribe(LiveEvents.kitchen(branchId));
    }

    @GetMapping("/branches/{branchId}/queue")
    @PreAuthorize(Can.KITCHEN_VIEW)
    @Operation(summary = "Hàng đợi bếp", description = "Các món chờ nấu, đang nấu, đã xong chờ bưng; truyền includeCancelled=true để kèm các món vừa bị hủy")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<KitchenTicketResponse>> getQueue(@CurrentUser Integer staffId, @PathVariable Integer branchId,
                                                                @RequestParam(required = false) com.savoris.constant.KitchenStation station,
                                                                @RequestParam(defaultValue = "false") boolean includeCancelled) {
        return ResponseEntity.ok(kitchenService.getQueue(staffId, branchId, station, includeCancelled));
    }

    @GetMapping("/branches/{branchId}/load")
    @PreAuthorize("hasAnyAuthority('KITCHEN_VIEW','ORDER_TAKE','TAKEAWAY_MANAGE','PAYMENT_TAKE')")
    @Operation(summary = "Tải bếp", description = "Số phần đang chờ/nấu, % công suất, thời gian chờ ước tính")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<BranchLoadResponse> getLoad(@CurrentUser Integer staffId, @PathVariable Integer branchId) {
        return ResponseEntity.ok(kitchenService.getLoad(staffId, branchId));
    }

    public record IssueRequest(@jakarta.validation.constraints.NotNull com.savoris.constant.KitchenIssueType type,
                               @jakarta.validation.constraints.Size(max = 500) String note) {
    }

    @PutMapping("/items/{itemId}/issue")
    @PreAuthorize(Can.KITCHEN_WORK)
    @Operation(summary = "Báo sự cố món", description = "Thiếu nguyên liệu (đồng thời báo hết món), chậm, không làm được; phục vụ thấy ngay")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<KitchenTicketResponse> reportIssue(@CurrentUser Integer staffId, @PathVariable Integer itemId,
                                                             @jakarta.validation.Valid @RequestBody IssueRequest request) {
        return ResponseEntity.ok(kitchenService.reportIssue(staffId, itemId, request.type(), request.note()));
    }

    @PutMapping("/items/{itemId}/issue/resolve")
    @PreAuthorize("hasAnyAuthority('KITCHEN_WORK','SERVE')")
    @Operation(summary = "Đã xử lý sự cố món")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<KitchenTicketResponse> resolveIssue(@CurrentUser Integer staffId, @PathVariable Integer itemId) {
        return ResponseEntity.ok(kitchenService.resolveIssue(staffId, itemId));
    }

    @PutMapping("/items/{itemId}/start")
    @PreAuthorize(Can.KITCHEN_WORK)
    @Operation(summary = "Nhận nấu món", description = "PENDING → COOKING. Trả 409 nếu người khác đã nhận")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<KitchenTicketResponse> startCooking(@CurrentUser Integer staffId, @PathVariable Integer itemId) {
        return ResponseEntity.ok(kitchenService.startCooking(staffId, itemId));
    }

    @PutMapping("/items/{itemId}/ready")
    @PreAuthorize(Can.KITCHEN_WORK)
    @Operation(summary = "Ra món (đã xong)", description = "PENDING hoặc COOKING → READY (ra món trực tiếp không cần bấm nhận)")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<KitchenTicketResponse> markReady(@CurrentUser Integer staffId, @PathVariable Integer itemId) {
        return ResponseEntity.ok(kitchenService.markReady(staffId, itemId));
    }

    public record VoidDecisionRequest(boolean approve, @jakarta.validation.constraints.Size(max = 255) String reason) {
    }

    @PutMapping("/items/{itemId}/void-decision")
    @PreAuthorize(Can.KITCHEN_WORK)
    @Operation(summary = "Bếp xác nhận hoặc từ chối hủy món", description = "Xác nhận hủy (VOID_REQUESTED → CANCELLED, trừ tiền hóa đơn) hoặc từ chối kèm lý do (quay lại hàng đợi bếp) và bắn thông báo realtime về POS")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<KitchenTicketResponse> decideVoid(@CurrentUser Integer staffId, @PathVariable Integer itemId,
                                                            @jakarta.validation.Valid @RequestBody VoidDecisionRequest request) {
        return ResponseEntity.ok(orderService.decideKitchenVoid(staffId, itemId, request.approve(), request.reason()));
    }

    @PutMapping("/items/{itemId}/served")
    @PreAuthorize("hasAnyAuthority('SERVE','PAYMENT_TAKE')")
    @Operation(summary = "Đã bưng / giao món", description = "READY → SERVED. Tại bàn: phục vụ (SERVE); mang về / giao hàng: phục vụ hoặc thu ngân (PAYMENT_TAKE)")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<KitchenTicketResponse> markServed(@CurrentUser Integer staffId, @PathVariable Integer itemId) {
        return ResponseEntity.ok(kitchenService.markServed(staffId, itemId));
    }
}
