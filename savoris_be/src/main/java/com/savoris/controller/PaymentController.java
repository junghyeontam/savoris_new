package com.savoris.controller;

import com.savoris.dto.request.CloseCashSessionRequest;
import com.savoris.dto.request.CreatePaymentRequest;
import com.savoris.dto.request.OpenCashSessionRequest;
import com.savoris.dto.request.RefundRequest;
import com.savoris.dto.response.ApprovalResponse;
import com.savoris.dto.response.CashSessionResponse;
import com.savoris.dto.response.InvoiceResponse;
import com.savoris.dto.response.OrderVietQrResponse;
import com.savoris.dto.response.PaymentResponse;
import com.savoris.security.Can;
import com.savoris.security.CurrentUser;
import com.savoris.service.ApprovalService;
import com.savoris.service.PaymentService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/payments")
@RequiredArgsConstructor
@Tag(name = "Payment", description = "Thanh toán, hóa đơn, ca thu ngân")
public class PaymentController {

    private final PaymentService paymentService;
    private final ApprovalService approvalService;

    @PostMapping
    @PreAuthorize(Can.PAYMENT_TAKE)
    @Operation(summary = "Thu tiền hóa đơn",
        description = "CASH: nhập tiền khách đưa (cashReceived), server tính tiền thối. CARD / BANK_TRANSFER (VietQR): ghi mã tham chiếu nếu có")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<PaymentResponse> processPayment(@CurrentUser Integer staffId, @Valid @RequestBody CreatePaymentRequest request,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey) {
        // Same key sent again (network retry): the first payment is returned, nothing is charged twice
        return ResponseEntity.status(HttpStatus.CREATED).body(paymentService.processPayment(staffId, request, idempotencyKey));
    }

    @GetMapping
    @PreAuthorize(Can.PAYMENT_VIEW)
    @Operation(summary = "Hóa đơn đã thanh toán", description = "Theo khoảng ngày; tài khoản chi nhánh luôn chỉ thấy chi nhánh mình")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<InvoiceResponse>> invoices(@CurrentUser Integer staffId,
                                                          @RequestParam(required = false) Integer branchId,
                                                          @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                                          @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return ResponseEntity.ok(paymentService.invoices(staffId, branchId, from, to));
    }

    @GetMapping("/{paymentId}")
    @PreAuthorize(Can.PAYMENT_VIEW)
    @Operation(summary = "Lấy thông tin thanh toán")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<PaymentResponse> getPayment(@CurrentUser Integer staffId, @PathVariable Integer paymentId) {
        return ResponseEntity.ok(paymentService.getPayment(staffId, paymentId));
    }

    @GetMapping("/order/{orderId}")
    @PreAuthorize(Can.PAYMENT_VIEW)
    @Operation(summary = "Lấy thanh toán theo đơn hàng")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<PaymentResponse> getPaymentByOrder(@CurrentUser Integer staffId, @PathVariable Integer orderId) {
        return ResponseEntity.ok(paymentService.getPaymentByOrder(staffId, orderId));
    }

    @GetMapping("/orders/{orderId}/vietqr")
    @PreAuthorize(Can.PAYMENT_TAKE)
    @Operation(summary = "Tạo mã VietQR động cho hóa đơn tại quầy",
        description = "Sinh URL VietQR theo tài khoản ngân hàng chi nhánh của đơn hàng (hỗ trợ toàn bộ hóa đơn hoặc một phần khi chia nhiều phương thức)")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OrderVietQrResponse> getOrderVietQr(@CurrentUser Integer staffId,
                                                              @PathVariable Integer orderId,
                                                              @RequestParam(required = false) BigDecimal amount) {
        return ResponseEntity.ok(paymentService.getOrderVietQr(staffId, orderId, amount));
    }

    @PutMapping("/{paymentId}/refund")
    @PreAuthorize(Can.REFUND_REQUEST)
    @Operation(summary = "Yêu cầu hoàn tiền", description = "Luôn cần quản lý chi nhánh duyệt; bắt buộc lý do. Tiền chỉ được hoàn sau khi duyệt")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<ApprovalResponse> requestRefund(@CurrentUser Integer staffId, @PathVariable Integer paymentId,
                                                          @Valid @RequestBody RefundRequest request) {
        return ResponseEntity.status(HttpStatus.ACCEPTED)
            .body(approvalService.view(paymentService.requestRefund(staffId, paymentId, request.amount(), request.reason(), request.method())));
    }

    @GetMapping("/{paymentId}/refunds")
    @PreAuthorize(Can.PAYMENT_VIEW)
    @Operation(summary = "Các lần hoàn tiền của hóa đơn")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<java.util.List<com.savoris.dto.response.RefundResponse>> refunds(@CurrentUser Integer staffId,
                                                                                          @PathVariable Integer paymentId) {
        return ResponseEntity.ok(paymentService.refunds(staffId, paymentId));
    }

    public record RefundOutcomeRequest(@jakarta.validation.constraints.Size(max = 100) String externalReference,
                                       @jakarta.validation.constraints.Size(max = 500) String reason) {
    }

    @PutMapping("/refunds/{refundId}/complete")
    @PreAuthorize(Can.PAYMENT_TAKE)
    @Operation(summary = "Xác nhận đã chuyển hoàn (thẻ / chuyển khoản)", description = "Bắt buộc mã giao dịch của ngân hàng / máy POS")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<com.savoris.dto.response.RefundResponse> completeRefund(@CurrentUser Integer staffId, @PathVariable Integer refundId,
                                                                                @Valid @RequestBody RefundOutcomeRequest request) {
        return ResponseEntity.ok(paymentService.completeRefund(staffId, refundId, request.externalReference()));
    }

    @PutMapping("/refunds/{refundId}/fail")
    @PreAuthorize(Can.PAYMENT_TAKE)
    @Operation(summary = "Báo chuyển hoàn không thành công", description = "Số tiền được giải phóng để hoàn lại lần khác")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<com.savoris.dto.response.RefundResponse> failRefund(@CurrentUser Integer staffId, @PathVariable Integer refundId,
                                                                            @Valid @RequestBody RefundOutcomeRequest request) {
        return ResponseEntity.ok(paymentService.failRefund(staffId, refundId, request.reason()));
    }

    @GetMapping("/cash-session")
    @PreAuthorize(Can.CASH_SESSION)
    @Operation(summary = "Ca thu ngân đang mở", description = "Tổng thu theo phương thức tính đến lúc này; 204 khi chưa mở ca")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<CashSessionResponse> currentSession(@CurrentUser Integer staffId) {
        CashSessionResponse session = paymentService.currentCashSession(staffId);
        return session == null ? ResponseEntity.noContent().build() : ResponseEntity.ok(session);
    }

    @PostMapping("/cash-session")
    @PreAuthorize(Can.CASH_SESSION)
    @Operation(summary = "Mở ca thu ngân")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<CashSessionResponse> openSession(@CurrentUser Integer staffId,
                                                           @Valid @RequestBody(required = false) OpenCashSessionRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(paymentService.openCashSession(staffId, request != null ? request.openingCash() : null));
    }

    @PutMapping("/cash-session/close")
    @PreAuthorize(Can.CASH_SESSION)
    @Operation(summary = "Chốt ca", description = "Tổng hợp hóa đơn theo phương thức, so tiền mặt đếm được với tiền mặt dự kiến")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<CashSessionResponse> closeSession(@CurrentUser Integer staffId,
                                                            @Valid @RequestBody(required = false) CloseCashSessionRequest request) {
        return ResponseEntity.ok(paymentService.closeCashSession(staffId,
            request != null ? request.countedCash() : null, request != null ? request.note() : null));
    }

    @GetMapping("/cash-sessions")
    @PreAuthorize(Can.PAYMENT_VIEW)
    @Operation(summary = "Các ca thu ngân gần đây của chi nhánh")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<CashSessionResponse>> sessions(@CurrentUser Integer staffId,
                                                              @RequestParam(required = false) Integer branchId,
                                                              @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from) {
        return ResponseEntity.ok(paymentService.cashSessions(staffId, branchId, from));
    }
}
