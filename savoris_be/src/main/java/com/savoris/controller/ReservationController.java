package com.savoris.controller;

import com.savoris.security.Can;
import com.savoris.constant.ReservationStatus;
import com.savoris.dto.request.CreateReservationRequest;
import com.savoris.dto.request.GuestReservationRequest;
import com.savoris.dto.response.ReservationResponse;
import com.savoris.dto.response.SlotAvailabilityResponse;
import com.savoris.live.LiveEvents;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Permission;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.MediaType;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import com.savoris.service.ReservationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import com.savoris.security.CurrentUser;
import org.springframework.security.access.prepost.PreAuthorize;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/reservations")
@RequiredArgsConstructor
@Tag(name = "Reservation", description = "Reservation management endpoints")
public class ReservationController {

    private final ReservationService reservationService;
    private final LiveEvents liveEvents;
    private final BranchAccessGuard branchAccessGuard;

    @GetMapping(path = "/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @PreAuthorize(Can.RESERVATION_VIEW_CHAIN)
    @Operation(summary = "Luồng đặt bàn toàn chuỗi (SSE)", description = "Sự kiện reservations-updated mỗi khi có đặt bàn mới hoặc đổi trạng thái ở bất kỳ chi nhánh nào")
    @SecurityRequirement(name = "bearerAuth")
    public SseEmitter chainEvents(@CurrentUser Integer staffId) {
        branchAccessGuard.checkGlobal(staffId, Permission.RESERVATION_VIEW);
        return liveEvents.subscribe(LiveEvents.RESERVATIONS_CHAIN);
    }

    @GetMapping(path = "/branch/{branchId}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @PreAuthorize(Can.RESERVATION_VIEW)
    @Operation(summary = "Luồng đặt bàn của chi nhánh (SSE)", description = "Sự kiện reservations-updated mỗi khi đặt bàn của chi nhánh thay đổi")
    @SecurityRequirement(name = "bearerAuth")
    public SseEmitter branchEvents(@CurrentUser Integer staffId, @PathVariable Integer branchId) {
        branchAccessGuard.check(staffId, branchId, Permission.RESERVATION_VIEW);
        return liveEvents.subscribe(LiveEvents.reservations(branchId));
    }

    @PostMapping
    @PreAuthorize(Can.RESERVATION_MANAGE)
    @Operation(summary = "Tạo đặt bàn")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<ReservationResponse> createReservation(@CurrentUser Integer staffId, @Valid @RequestBody CreateReservationRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(reservationService.createReservation(staffId, request));
    }

    @GetMapping("/{reservationId}")
    @PreAuthorize(Can.RESERVATION_VIEW)
    @Operation(summary = "Lấy đặt bàn")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<ReservationResponse> getReservation(@CurrentUser Integer staffId, @PathVariable Integer reservationId) {
        return ResponseEntity.ok(reservationService.getReservation(staffId, reservationId));
    }

    @PutMapping("/{reservationId}/confirm")
    @PreAuthorize(Can.RESERVATION_MANAGE)
    @Operation(summary = "Xác nhận đặt bàn")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<ReservationResponse> confirmReservation(@CurrentUser Integer staffId, @PathVariable Integer reservationId,
            @Valid @RequestBody(required = false) com.savoris.dto.request.ReservationActionRequest request) {
        return ResponseEntity.ok(reservationService.confirmReservation(staffId, reservationId,
            request != null ? request : com.savoris.dto.request.ReservationActionRequest.EMPTY));
    }

    @PutMapping("/{reservationId}/reject")
    @PreAuthorize(Can.RESERVATION_MANAGE)
    @Operation(summary = "Từ chối yêu cầu đặt bàn", description = "Chỉ yêu cầu đang chờ; bắt buộc có lý do")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<ReservationResponse> reject(@CurrentUser Integer staffId, @PathVariable Integer reservationId,
            @Valid @RequestBody com.savoris.dto.request.ReservationActionRequest request) {
        return ResponseEntity.ok(reservationService.rejectReservation(staffId, reservationId, request.reason()));
    }

    @PutMapping("/{reservationId}/check-in")
    @PreAuthorize(Can.RESERVATION_MANAGE)
    @Operation(summary = "Khách đã đến (check-in)", description = "Đúng ngày đặt bàn")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<ReservationResponse> checkIn(@CurrentUser Integer staffId, @PathVariable Integer reservationId) {
        return ResponseEntity.ok(reservationService.checkIn(staffId, reservationId));
    }

    @PutMapping("/{reservationId}/table")
    @PreAuthorize(Can.RESERVATION_MANAGE)
    @Operation(summary = "Gán bàn cho lịch đặt", description = "Kiểm tra số chỗ và lịch đặt trùng giờ trên bàn; tableId null để bỏ gán")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<ReservationResponse> assignTable(@CurrentUser Integer staffId, @PathVariable Integer reservationId,
            @RequestBody com.savoris.dto.request.ReservationActionRequest request) {
        return ResponseEntity.ok(reservationService.assignTable(staffId, reservationId, request.tableId()));
    }

    @GetMapping("/{reservationId}/history")
    @PreAuthorize(Can.RESERVATION_VIEW)
    @Operation(summary = "Lịch sử trạng thái của lịch đặt")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<com.savoris.dto.response.ReservationHistoryResponse>> history(@CurrentUser Integer staffId,
                                                                                          @PathVariable Integer reservationId) {
        return ResponseEntity.ok(reservationService.history(staffId, reservationId));
    }

    @PutMapping("/{reservationId}/cancel")
    @PreAuthorize(Can.RESERVATION_MANAGE)
    @Operation(summary = "Hủy đặt bàn")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<ReservationResponse> cancelReservation(@CurrentUser Integer staffId, @PathVariable Integer reservationId,
            @Valid @RequestBody(required = false) com.savoris.dto.request.ReservationActionRequest request) {
        return ResponseEntity.ok(reservationService.cancelReservation(staffId, reservationId, request != null ? request.reason() : null));
    }

    @PutMapping("/{reservationId}/no-show")
    @PreAuthorize(Can.RESERVATION_MANAGE)
    @Operation(summary = "Khách không đến")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<ReservationResponse> markNoShow(@CurrentUser Integer staffId, @PathVariable Integer reservationId) {
        return ResponseEntity.ok(reservationService.markNoShow(staffId, reservationId));
    }

    @GetMapping("/branch/{branchId}")
    @PreAuthorize(Can.RESERVATION_VIEW)
    @Operation(summary = "Danh sách đặt bàn theo chi nhánh", description = "Mọi trạng thái, theo giờ hẹn. date (yyyy-MM-dd) lọc một ngày, status lọc một trạng thái")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<ReservationResponse>> getByBranch(@CurrentUser Integer staffId, @PathVariable Integer branchId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam(required = false) ReservationStatus status) {
        return ResponseEntity.ok(reservationService.getReservationsByBranch(staffId, branchId, date, status));
    }

    @GetMapping
    @PreAuthorize(Can.RESERVATION_VIEW_CHAIN)
    @Operation(summary = "Đặt bàn toàn chuỗi trong một ngày", description = "Chủ chuỗi xem mọi chi nhánh cùng lúc")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<ReservationResponse>> getByDate(
            @CurrentUser Integer staffId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam(required = false) ReservationStatus status) {
        return ResponseEntity.ok(reservationService.getReservationsByDate(staffId, date, status));
    }

    // ── Public guest booking endpoints (no JWT required) ─────────────────────

    @GetMapping("/guest/slots")
    @Operation(summary = "Khung giờ còn trống (public)", description = "30-phút/slot. Trả danh sách slot + số khách đã đặt và gợi ý slot thay thế nếu đầy.")
    public ResponseEntity<List<SlotAvailabilityResponse>> getSlots(
            @RequestParam Integer branchId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        return ResponseEntity.ok(reservationService.getAvailableSlots(branchId, date));
    }

    @PostMapping("/guest")
    @Operation(summary = "Đặt bàn từ trang public (không cần đăng nhập)")
    public ResponseEntity<ReservationResponse> createGuestReservation(
            @Valid @RequestBody GuestReservationRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(reservationService.createGuestReservation(request));
    }

    @GetMapping("/guest/{reservationId}")
    @Operation(summary = "Tra cứu trạng thái lịch đặt bàn cho khách chưa đăng nhập", description = "Yêu cầu khớp chính xác mã đặt bàn và số điện thoại đã đặt")
    public ResponseEntity<ReservationResponse> getGuestReservation(
            @PathVariable Integer reservationId,
            @RequestParam String phone) {
        return ResponseEntity.ok(reservationService.getGuestReservation(reservationId, phone));
    }

    @GetMapping(path = "/guest/{reservationId}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @Operation(summary = "Luồng cập nhật trạng thái đặt bàn realtime cho khách (SSE)", description = "Yêu cầu khớp chính xác mã đặt bàn và số điện thoại đã đặt")
    public SseEmitter guestReservationEvents(
            @PathVariable Integer reservationId,
            @RequestParam String phone) {
        reservationService.getGuestReservation(reservationId, phone);
        return liveEvents.subscribe(LiveEvents.reservation(reservationId));
    }

    @PutMapping("/{reservationId}")
    @PreAuthorize(Can.RESERVATION_MANAGE)
    @Operation(summary = "Đổi đặt bàn", description = "Giờ hẹn, số khách, ghi chú")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<ReservationResponse> update(@CurrentUser Integer staffId, @PathVariable Integer reservationId,
                                                      @Valid @RequestBody com.savoris.dto.request.UpdateReservationRequest request) {
        return ResponseEntity.ok(reservationService.updateReservation(staffId, reservationId, request));
    }

    @PutMapping("/{reservationId}/seat")
    @PreAuthorize(Can.RESERVATION_MANAGE)
    @Operation(summary = "Xếp bàn cho khách đặt trước", description = "Bàn chuyển sang Có khách")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<ReservationResponse> seat(@CurrentUser Integer staffId, @PathVariable Integer reservationId,
                                                    @Valid @RequestBody com.savoris.dto.request.SeatReservationRequest request) {
        return ResponseEntity.ok(reservationService.seat(staffId, reservationId, request.tableId()));
    }
}
