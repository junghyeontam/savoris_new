package com.savoris.controller;

import com.savoris.security.Can;
import com.savoris.dto.request.AddOrderItemsRequest;
import com.savoris.dto.request.CancelOrderItemRequest;
import com.savoris.dto.request.CreateOrderRequest;
import com.savoris.dto.request.ManualDiscountRequest;
import com.savoris.dto.request.MergeOrderRequest;
import com.savoris.dto.request.MoveTableRequest;
import com.savoris.dto.request.PromotionCodeRequest;
import com.savoris.dto.request.VoidRequest;
import com.savoris.constant.OrderStatus;
import com.savoris.constant.OrderType;
import com.savoris.constant.TakeawayStage;
import com.savoris.dto.response.OrderManagementResponse;
import com.savoris.dto.response.OrderResponse;
import com.savoris.security.CurrentUser;
import com.savoris.service.OrderService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/orders")
@RequiredArgsConstructor
@Tag(name = "Order", description = "Order management endpoints")
public class OrderController {

    private final OrderService orderService;

    @PostMapping
    @PreAuthorize(Can.ORDER_CREATE)
    @Operation(summary = "Tạo đơn hàng", description = "Máy POS Quầy tạo đơn tại bàn hoặc mang về tại quầy sau khi chi nhánh đã mở ca thu ngân. Khi bếp quá tải, đơn mang về bị từ chối với mã 503 BRANCH_BUSY")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OrderResponse> createOrder(@CurrentUser Integer staffId,
                                                     @Valid @RequestBody CreateOrderRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(orderService.createOrder(staffId, request));
    }

    @GetMapping("/manage")
    @PreAuthorize(Can.ORDER_OR_TAKEAWAY_VIEW)
    @Operation(summary = "Quản lý đơn hàng & đơn mang về",
        description = "Danh sách đơn hàng theo bộ lọc (loại đơn, trạng thái, giai đoạn mang về, thanh toán, ngày, từ khóa) kèm số liệu tổng hợp theo phạm vi quyền")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OrderManagementResponse> manageOrders(
        @CurrentUser Integer staffId,
        @RequestParam(required = false) Integer branchId,
        @RequestParam(required = false) OrderType orderType,
        @RequestParam(required = false) OrderStatus status,
        @RequestParam(required = false) TakeawayStage takeawayStage,
        @RequestParam(required = false) Boolean paid,
        @RequestParam(required = false) String paymentStatus,
        @RequestParam(required = false) String search,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to
    ) {
        return ResponseEntity.ok(orderService.getManagedOrders(
            staffId, branchId, orderType, status, takeawayStage, paid, paymentStatus, search, from, to));
    }

    @GetMapping("/{orderId}")
    @PreAuthorize(Can.ORDER_OR_TAKEAWAY_VIEW)
    @Operation(summary = "Lấy đơn hàng")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OrderResponse> getOrder(@CurrentUser Integer staffId, @PathVariable Integer orderId) {
        return ResponseEntity.ok(orderService.getOrder(staffId, orderId));
    }

    @PutMapping("/{orderId}/takeaway/confirm")
    @PreAuthorize("hasAnyAuthority('TAKEAWAY_MANAGE','ORDER_TAKE','PAYMENT_TAKE')")
    @Operation(summary = "Tiếp nhận & xác nhận đơn mang về",
        description = "Đơn mang về trực tuyến chưa thanh toán phải được xác nhận chuyển khoản (POST /payments với BANK_TRANSFER hoặc SePay webhook) trước khi gửi bếp")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OrderResponse> confirmTakeaway(@CurrentUser Integer staffId, @PathVariable Integer orderId) {
        return ResponseEntity.ok(orderService.confirmTakeaway(staffId, orderId));
    }

    public record RejectTakeawayRequest(@NotBlank(message = "Vui lòng nhập lý do từ chối") @Size(max = 255) String reason) {
    }

    @PutMapping("/{orderId}/takeaway/reject")
    @PreAuthorize(Can.TAKEAWAY_MANAGE)
    @Operation(summary = "Từ chối đơn mang về", description = "Từ chối đơn mang về đang chờ xác nhận kèm lý do")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OrderResponse> rejectTakeaway(@CurrentUser Integer staffId, @PathVariable Integer orderId,
                                                        @Valid @RequestBody RejectTakeawayRequest request) {
        return ResponseEntity.ok(orderService.rejectTakeaway(staffId, orderId, request.reason()));
    }

    @PutMapping("/{orderId}/takeaway/pack")
    @PreAuthorize(Can.TAKEAWAY_FULFILL)
    @Operation(summary = "Bắt đầu / xác nhận đóng gói đơn mang về", description = "Chỉ cho phép khi toàn bộ món của đơn đã chế biến xong (READY/SERVED)")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OrderResponse> packTakeaway(@CurrentUser Integer staffId, @PathVariable Integer orderId) {
        return ResponseEntity.ok(orderService.packTakeaway(staffId, orderId));
    }

    @PutMapping("/{orderId}/takeaway/ready")
    @PreAuthorize(Can.TAKEAWAY_FULFILL)
    @Operation(summary = "Xác nhận đơn mang về sẵn sàng nhận", description = "Đánh dấu READY_FOR_PICKUP và thông báo cho khách hàng")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OrderResponse> readyTakeaway(@CurrentUser Integer staffId, @PathVariable Integer orderId) {
        return ResponseEntity.ok(orderService.markTakeawayReadyForPickup(staffId, orderId));
    }

    @PutMapping("/{orderId}/takeaway/dispatch")
    @PreAuthorize(Can.TAKEAWAY_FULFILL)
    @Operation(summary = "Bàn giao đơn mang về (chờ khách xác nhận)", description = "Đánh dấu HANDED_OVER khi quán bàn giao món cho shipper/khách; đơn chuyển COMPLETED khi khách xác nhận hoặc tự động sau thời hạn cấu hình")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OrderResponse> dispatchTakeaway(@CurrentUser Integer staffId, @PathVariable Integer orderId) {
        return ResponseEntity.ok(orderService.dispatchTakeaway(staffId, orderId));
    }

    @PutMapping("/{orderId}/takeaway/handover")
    @PreAuthorize(Can.TAKEAWAY_FULFILL)
    @Operation(summary = "Bàn giao món và hoàn thành đơn mang về", description = "Yêu cầu toàn bộ món đã sẵn sàng và đơn đã được thanh toán")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OrderResponse> handoverTakeaway(@CurrentUser Integer staffId, @PathVariable Integer orderId) {
        return ResponseEntity.ok(orderService.handoverTakeaway(staffId, orderId));
    }

    @PutMapping("/{orderId}/complete")
    @PreAuthorize(Can.PAYMENT_TAKE)
    @Operation(summary = "Hoàn thành đơn hàng", description = "Chỉ hoàn thành được khi mọi món đã phục vụ hoặc đã huỷ")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OrderResponse> completeOrder(@CurrentUser Integer staffId, @PathVariable Integer orderId) {
        return ResponseEntity.ok(orderService.completeOrder(staffId, orderId));
    }

    @PutMapping("/{orderId}/cancel")
    @PreAuthorize(Can.ORDER_CANCEL)
    @Operation(summary = "Hủy đơn hàng", description = "Các món chưa phục vụ cũng bị gỡ khỏi hàng đợi bếp")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OrderResponse> cancelOrder(@CurrentUser Integer staffId, @PathVariable Integer orderId) {
        return ResponseEntity.ok(orderService.cancelOrder(staffId, orderId));
    }

    @GetMapping("/branch/{branchId}")
    @PreAuthorize(Can.ORDER_VIEW)
    @Operation(summary = "Danh sách đơn hàng đang mở theo chi nhánh")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<OrderResponse>> getOrdersByBranch(@CurrentUser Integer staffId, @PathVariable Integer branchId) {
        return ResponseEntity.ok(orderService.getOrdersByBranch(staffId, branchId));
    }

    @GetMapping("/branch/{branchId}/refunds-due")
    @PreAuthorize(Can.PAYMENT_VIEW)
    @Operation(summary = "Đơn chuyển khoản đã huỷ cần hoàn tiền", description = "Khách đã báo chuyển khoản hoặc tiền về sau khi đơn bị huỷ")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<OrderResponse>> getRefundsDue(@CurrentUser Integer staffId, @PathVariable Integer branchId) {
        return ResponseEntity.ok(orderService.getRefundsDue(staffId, branchId));
    }

    public record SettleRefundRequest(com.savoris.constant.PaymentMethod method,
                                      @jakarta.validation.constraints.Size(max = 100) String reference,
                                      @jakarta.validation.constraints.Size(max = 500) String note) {
    }

    @PutMapping("/{orderId}/refund-settled")
    @PreAuthorize(Can.PAYMENT_TAKE)
    @Operation(summary = "Đã hoàn tiền cho đơn chuyển khoản bị huỷ")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OrderResponse> settleRefund(@CurrentUser Integer staffId, @PathVariable Integer orderId,
                                                      @Valid @RequestBody(required = false) SettleRefundRequest request) {
        return ResponseEntity.ok(orderService.settleRefund(
            staffId,
            orderId,
            request != null ? request.method() : null,
            request != null ? request.reference() : null,
            request != null ? request.note() : null));
    }

    @PostMapping("/{orderId}/items")
    @PreAuthorize(Can.ORDER_TAKE)
    @Operation(summary = "Gọi thêm món", description = "Thêm món vào đơn đang mở (chưa thanh toán); tổng tiền, khuyến mãi, VAT được tính lại")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OrderResponse> addItems(@CurrentUser Integer staffId, @PathVariable Integer orderId,
                                                  @Valid @RequestBody AddOrderItemsRequest request) {
        return ResponseEntity.ok(orderService.addItems(staffId, orderId, request));
    }

    @PutMapping("/{orderId}/items/{itemId}/cancel")
    @PreAuthorize(Can.ORDER_TAKE)
    @Operation(summary = "Huỷ một món",
        description = "Huỷ trực tiếp món làm sẵn hoặc món bếp/bar chưa phục vụ (chưa thanh toán) không cần quản lý duyệt")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OrderResponse> cancelItem(@CurrentUser Integer staffId, @PathVariable Integer orderId,
                                                    @PathVariable Integer itemId,
                                                    @Valid @RequestBody(required = false) CancelOrderItemRequest request) {
        return ResponseEntity.ok(orderService.cancelItem(staffId, orderId, itemId, request != null ? request.getReason() : null));
    }

    @PutMapping("/{orderId}/items/{itemId}/void-request")
    @PreAuthorize(Can.VOID_REQUEST)
    @Operation(summary = "Yêu cầu huỷ món đã gửi bếp",
        description = "Tạo yêu cầu cho quản lý chi nhánh duyệt; bắt buộc lý do. Món được đánh dấu chờ duyệt hủy")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OrderResponse> requestVoid(@CurrentUser Integer staffId, @PathVariable Integer orderId,
                                                     @PathVariable Integer itemId,
                                                     @Valid @RequestBody VoidRequest request) {
        return ResponseEntity.ok(orderService.requestVoid(staffId, orderId, itemId, request.reason()));
    }

    @PutMapping("/{orderId}/discount")
    @PreAuthorize(Can.DISCOUNT_APPLY)
    @Operation(summary = "Giảm giá thủ công (%)",
        description = "Đến ngưỡng của chi nhánh (mặc định 10%) áp dụng ngay; vượt ngưỡng tạo yêu cầu cho quản lý duyệt (pendingApprovals chứa DISCOUNT)")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OrderResponse> discount(@CurrentUser Integer staffId, @PathVariable Integer orderId,
                                                  @Valid @RequestBody ManualDiscountRequest request) {
        return ResponseEntity.ok(orderService.applyManualDiscount(staffId, orderId, request.percent(), request.reason()));
    }

    @PutMapping("/{orderId}/promotion")
    @PreAuthorize(Can.DISCOUNT_APPLY)
    @Operation(summary = "Áp mã giảm giá có sẵn")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OrderResponse> promotion(@CurrentUser Integer staffId, @PathVariable Integer orderId,
                                                   @Valid @RequestBody PromotionCodeRequest request) {
        return ResponseEntity.ok(orderService.applyPromotionCode(staffId, orderId, request.code()));
    }

    @DeleteMapping("/{orderId}/promotion")
    @PreAuthorize(Can.DISCOUNT_APPLY)
    @Operation(summary = "Gỡ mã giảm giá khỏi đơn hàng đang mở")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OrderResponse> removePromotion(@CurrentUser Integer staffId, @PathVariable Integer orderId) {
        return ResponseEntity.ok(orderService.removePromotionCode(staffId, orderId));
    }

    public record ApplyLoyaltyRequest(Integer customerId, @jakarta.validation.constraints.Min(0) Integer pointsToUse) {
    }

    @PutMapping("/{orderId}/loyalty")
    @PreAuthorize("hasAnyAuthority('PAYMENT_TAKE','ORDER_TAKE','DISCOUNT_APPLY')")
    @Operation(summary = "Gắn hội viên & đổi điểm thưởng trên đơn đang mở",
        description = "Cập nhật hội viên và/hoặc số điểm đổi trực tiếp trên đơn OPEN chưa thanh toán, tự tính lại tổng tiền và VAT")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OrderResponse> applyLoyalty(@CurrentUser Integer staffId, @PathVariable Integer orderId,
                                                      @Valid @RequestBody ApplyLoyaltyRequest request) {
        return ResponseEntity.ok(orderService.applyLoyalty(staffId, orderId, request.customerId(), request.pointsToUse()));
    }

    @PutMapping("/{orderId}/move-table")
    @PreAuthorize(Can.ORDER_MOVE)
    @Operation(summary = "Chuyển bàn", description = "Chuyển hóa đơn sang bàn khác trong chi nhánh")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OrderResponse> moveTable(@CurrentUser Integer staffId, @PathVariable Integer orderId,
                                                   @Valid @RequestBody MoveTableRequest request) {
        return ResponseEntity.ok(orderService.moveTable(staffId, orderId, request.tableId()));
    }

    @PutMapping("/{orderId}/merge")
    @PreAuthorize(Can.ORDER_MOVE)
    @Operation(summary = "Gộp bàn", description = "Chuyển toàn bộ món của đơn này sang đơn đích rồi đóng đơn này")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OrderResponse> merge(@CurrentUser Integer staffId, @PathVariable Integer orderId,
                                               @Valid @RequestBody MergeOrderRequest request) {
        return ResponseEntity.ok(orderService.mergeInto(staffId, orderId, request.targetOrderId()));
    }

    public record SplitOrderRequest(@jakarta.validation.constraints.NotEmpty java.util.List<Integer> itemIds) {
    }

    @PostMapping("/{orderId}/split")
    @PreAuthorize("hasAnyAuthority('FLOOR_MANAGE','ORDER_TAKE','PAYMENT_TAKE')")
    @Operation(summary = "Tách hóa đơn", description = "Chuyển các món đã chọn sang hóa đơn mới cùng bàn; trước khi thanh toán, không kèm khuyến mãi/điểm/giảm giá")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OrderResponse> split(@CurrentUser Integer staffId, @PathVariable Integer orderId,
                                               @Valid @RequestBody SplitOrderRequest request) {
        return ResponseEntity.status(org.springframework.http.HttpStatus.CREATED).body(orderService.splitOrder(staffId, orderId, request.itemIds()));
    }
}
