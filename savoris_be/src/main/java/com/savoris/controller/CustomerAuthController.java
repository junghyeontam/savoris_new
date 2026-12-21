package com.savoris.controller;

import com.savoris.constant.VietnamesePhone;
import com.savoris.dto.response.CustomerResponse;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.live.LiveEvents;
import com.savoris.security.CustomerPrincipal;
import com.savoris.service.CustomerAuthService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.ArrayList;
import java.util.List;

@RestController
@RequestMapping("/customer")
@RequiredArgsConstructor
public class CustomerAuthController {

    private final CustomerAuthService customerAuthService;
    private final LiveEvents liveEvents;

    public record RegisterRequest(
        @NotBlank(message = "Vui lòng nhập số điện thoại") @VietnamesePhone String phone,
        @NotBlank(message = "Vui lòng nhập họ tên") @Size(min = 2, max = 255) String fullName,
        @Size(max = 255) String email,
        @NotBlank(message = "Vui lòng nhập mật khẩu") String password
    ) {}

    public record LoginRequest(
        @NotBlank(message = "Vui lòng nhập số điện thoại") @VietnamesePhone String phone,
        @NotBlank(message = "Vui lòng nhập mật khẩu") String password
    ) {}

    public record UpdateProfileRequest(@Size(max = 255) String fullName, @Size(max = 255) String email) {}

    public record ChangePasswordRequest(@NotBlank String currentPassword, @NotBlank String newPassword) {}

    public record CancelReservationRequest(@Size(max = 500) String reason) {}

    public record CancelOrderRequest(@Size(max = 255) String reason) {}

    @PostMapping("/auth/register")
    public ResponseEntity<CustomerAuthService.AuthResult> register(@Valid @RequestBody RegisterRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(customerAuthService.register(req.phone(), req.fullName(), req.email(), req.password()));
    }

    @PostMapping("/auth/login")
    public ResponseEntity<CustomerAuthService.AuthResult> login(@Valid @RequestBody LoginRequest req, HttpServletRequest httpRequest) {
        return ResponseEntity.ok(customerAuthService.login(req.phone(), req.password(), httpRequest.getRemoteAddr()));
    }

    @GetMapping("/me")
    public ResponseEntity<CustomerResponse> me() {
        return ResponseEntity.ok(customerAuthService.me(currentCustomerId()));
    }

    @PutMapping("/me")
    public ResponseEntity<CustomerResponse> updateProfile(@Valid @RequestBody UpdateProfileRequest req) {
        return ResponseEntity.ok(customerAuthService.updateProfile(currentCustomerId(), req.fullName(), req.email()));
    }

    @PutMapping("/me/password")
    public ResponseEntity<Void> changePassword(@Valid @RequestBody ChangePasswordRequest req) {
        customerAuthService.changePassword(currentCustomerId(), req.currentPassword(), req.newPassword());
        return ResponseEntity.noContent().build();
    }

    @GetMapping(path = "/me/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter myEvents() {
        Integer customerId = currentCustomerId();
        CustomerResponse profile = customerAuthService.me(customerId);
        List<String> topics = new ArrayList<>();
        topics.add(LiveEvents.customer(customerId));
        if (profile != null && profile.getPhone() != null && !profile.getPhone().isBlank()) {
            topics.add(LiveEvents.customerPhone(profile.getPhone()));
        }
        return liveEvents.subscribe(topics);
    }

    @GetMapping("/me/reservations")
    public ResponseEntity<List<CustomerAuthService.ReservationSummary>> myReservations() {
        return ResponseEntity.ok(customerAuthService.myReservations(currentCustomerId()));
    }

    @PutMapping("/me/reservations/{reservationId}/cancel")
    public ResponseEntity<CustomerAuthService.ReservationSummary> cancelMyReservation(
        @PathVariable Integer reservationId,
        @Valid @RequestBody(required = false) CancelReservationRequest req
    ) {
        return ResponseEntity.ok(customerAuthService.cancelMyReservation(
            currentCustomerId(), reservationId, req != null ? req.reason() : null));
    }

    @GetMapping("/me/orders")
    public ResponseEntity<List<CustomerAuthService.OrderSummary>> myOrders() {
        return ResponseEntity.ok(customerAuthService.myOrders(currentCustomerId()));
    }

    @PutMapping("/me/orders/{orderId}/cancel")
    public ResponseEntity<CustomerAuthService.OrderSummary> cancelMyOrder(
        @PathVariable Integer orderId,
        @Valid @RequestBody(required = false) CancelOrderRequest req
    ) {
        return ResponseEntity.ok(customerAuthService.cancelMyOrder(
            currentCustomerId(), orderId, req != null ? req.reason() : null));
    }

    private static Integer currentCustomerId() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof CustomerPrincipal cp) {
            return cp.customerId();
        }
        throw new AppException(ErrorCode.UNAUTHORIZED);
    }
}
