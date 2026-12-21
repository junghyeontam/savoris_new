package com.savoris.controller;

import com.savoris.dto.request.WebTakeawayRequest;
import com.savoris.dto.response.BranchPublicMenuResponse;
import com.savoris.dto.response.PromotionCheckResponse;
import com.savoris.dto.response.PublicBranchResponse;
import com.savoris.dto.response.WebTakeawayResponse;
import com.savoris.live.LiveEvents;
import com.savoris.repository.StoredImageRepository;
import com.savoris.security.CustomerPrincipal;
import com.savoris.service.GuestTakeawayService;
import com.savoris.service.PromotionService;
import com.savoris.service.SettingService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.List;
import java.util.regex.Pattern;

// Under /public: guests and signed-in customers order takeaway from the website
@RestController
@RequestMapping("/public")
@RequiredArgsConstructor
@Tag(name = "Guest takeaway", description = "Khách đặt món mang về trên web, theo dõi chế biến và nhận món tại chi nhánh")
public class GuestTakeawayController {

    private static final Pattern MENU_IMAGE_KEY = Pattern.compile("^menu-[0-9a-f]{32}$");

    private final GuestTakeawayService guestTakeawayService;
    private final SettingService settingService;
    private final PromotionService promotionService;
    private final StoredImageRepository storedImageRepository;
    private final LiveEvents liveEvents;

    @GetMapping("/images/menu/{key}")
    @Operation(summary = "Ảnh món ăn đã tải lên", description = "Phục vụ ảnh món ăn lưu trong cơ sở dữ liệu khi chưa cấu hình Cloudinary; 404 khi không tìm thấy")
    public ResponseEntity<byte[]> getMenuImage(@PathVariable String key) {
        if (!MENU_IMAGE_KEY.matcher(key).matches()) {
            return ResponseEntity.notFound().build();
        }
        return storedImageRepository.findById(key)
            .map(image -> ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(image.getContentType()))
                .cacheControl(CacheControl.maxAge(Duration.ofDays(30)).cachePublic())
                .body(image.getData()))
            .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @GetMapping("/images/transfer-qr/{branchId}")
    @Operation(summary = "Ảnh mã QR chuyển khoản", description = "Ảnh chủ chuỗi đã tải lên; 404 khi chưa có")
    public ResponseEntity<byte[]> getTransferQrImage(@PathVariable Integer branchId) {
        return settingService.getTransferQrImage(branchId)
            .map(image -> ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(image.getContentType()))
                .cacheControl(CacheControl.maxAge(Duration.ofDays(30)).cachePublic())
                .body(image.getData()))
            .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @GetMapping("/branches")
    @Operation(summary = "Chi nhánh nhận đơn mang về", description = "acceptingTakeaway=false khi chi nhánh tắt mang về hoặc bếp đang quá tải")
    public ResponseEntity<List<PublicBranchResponse>> getBranches() {
        return ResponseEntity.ok(guestTakeawayService.getBranches());
    }

    @GetMapping("/branches/{branchId}/menu")
    @Operation(summary = "Menu mang về của chi nhánh", description = "Giá riêng, trạng thái bán và tồn kho của chi nhánh")
    public ResponseEntity<BranchPublicMenuResponse> getBranchMenu(@PathVariable Integer branchId) {
        return ResponseEntity.ok(guestTakeawayService.getBranchMenu(branchId));
    }

    @GetMapping("/promotions/check")
    @Operation(summary = "Kiểm tra mã khuyến mãi mang về", description = "Kiểm tra điều kiện áp dụng và số tiền được giảm mà chưa trừ lượt dùng")
    public ResponseEntity<PromotionCheckResponse> checkPromotion(@RequestParam String code,
                                                                 @RequestParam Integer branchId,
                                                                 @RequestParam BigDecimal orderAmount) {
        return ResponseEntity.ok(promotionService.checkPublic(code, branchId, orderAmount));
    }

    public record EstimateRequest(@NotNull Integer branchId, List<GuestTakeawayService.EstimateItem> items) {
    }

    @PostMapping("/takeaway-orders/estimate")
    @Operation(summary = "Ước tính thời gian nhận món mang về", description = "Tính theo tải bếp hiện tại, giờ mở cửa và số lượng món trong giỏ")
    public ResponseEntity<GuestTakeawayService.EstimateResponse> estimate(@Valid @RequestBody EstimateRequest request) {
        return ResponseEntity.ok(guestTakeawayService.estimatePickup(request.branchId(), request.items()));
    }

    @PostMapping("/takeaway-orders")
    @Operation(summary = "Đặt món mang về", description = "Tạo đơn TAKEAWAY thực tế; backend tự tính giá theo thực đơn chi nhánh, hỗ trợ Idempotency-Key tránh trùng đơn")
    public ResponseEntity<WebTakeawayResponse> placeOrder(
        @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
        @Valid @RequestBody WebTakeawayRequest request
    ) {
        Integer customerId = currentCustomerIdOrNull();
        String key = (idempotencyKey != null && !idempotencyKey.isBlank()) ? idempotencyKey.trim() : request.idempotencyKey();
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(guestTakeawayService.placeOrder(request, customerId, key));
    }

    public record CancelTakeawayRequest(@Size(max = 255) String reason) {
    }

    @PostMapping("/takeaway-orders/{token}/cancel")
    @Operation(summary = "Khách hủy đơn mang về", description = "Chỉ cho phép hủy khi đơn chưa xác nhận / chưa thanh toán")
    public ResponseEntity<WebTakeawayResponse> cancelOrder(@PathVariable String token,
                                                           @RequestBody(required = false) @Valid CancelTakeawayRequest request) {
        return ResponseEntity.ok(guestTakeawayService.cancelOrder(token, request != null ? request.reason() : null));
    }

    public record PushKeys(@NotBlank String p256dh, @NotBlank String auth) {
    }

    public record PushSubscriptionRequest(@NotBlank @Size(max = 1000) String endpoint, @NotNull @Valid PushKeys keys) {
    }

    public record PushKey(String publicKey) {
    }

    @PostMapping("/takeaway-orders/{token}/transferred")
    @Operation(summary = "Khách báo đã chuyển khoản", description = "Đơn không bị tự huỷ vì quá hạn nữa; thu ngân kiểm tra tiền về rồi xác nhận")
    public ResponseEntity<WebTakeawayResponse> claimTransfer(@PathVariable String token) {
        return ResponseEntity.ok(guestTakeawayService.claimTransfer(token));
    }

    @PostMapping("/takeaway-orders/{token}/confirm-received")
    @Operation(summary = "Khách xác nhận đã nhận hàng", description = "Chuyển đơn mang về từ HANDED_OVER sang COMPLETED và mở đánh giá món")
    public ResponseEntity<WebTakeawayResponse> confirmReceived(@PathVariable String token) {
        return ResponseEntity.ok(guestTakeawayService.confirmReceived(token));
    }

    @GetMapping("/push/public-key")
    @Operation(summary = "Khoá công khai Web Push (VAPID)", description = "Trình duyệt dùng để đăng ký nhận thông báo")
    public ResponseEntity<PushKey> pushPublicKey() {
        return ResponseEntity.ok(new PushKey(guestTakeawayService.pushPublicKey()));
    }

    @PostMapping("/takeaway-orders/{token}/push-subscriptions")
    @Operation(summary = "Nhận thông báo khi món xong", description = "PushSubscription của trình duyệt (endpoint + keys)")
    public ResponseEntity<Void> subscribe(@PathVariable String token, @Valid @RequestBody PushSubscriptionRequest request) {
        guestTakeawayService.subscribe(token, request.endpoint(), request.keys().p256dh(), request.keys().auth());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/takeaway-orders/{token}")
    @Operation(summary = "Theo dõi đơn mang về", description = "Trạng thái thanh toán, tiến độ chế biến/đóng gói, giờ nhận dự kiến và ảnh QR chuyển khoản")
    public ResponseEntity<WebTakeawayResponse> getOrder(@PathVariable String token) {
        return ResponseEntity.ok(guestTakeawayService.getOrder(token));
    }

    @GetMapping(path = "/takeaway-orders/{token}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @Operation(summary = "Luồng cập nhật trạng thái đơn mang về realtime (SSE)", description = "Sự kiện customer-updated mỗi khi thu ngân/bếp/hệ thống thay đổi trạng thái đơn")
    public SseEmitter takeawayOrderEvents(@PathVariable String token) {
        guestTakeawayService.getOrder(token);
        return liveEvents.subscribe(LiveEvents.takeaway(token));
    }

    private static Integer currentCustomerIdOrNull() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof CustomerPrincipal cp) {
            return cp.customerId();
        }
        return null;
    }
}
