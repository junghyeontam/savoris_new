package com.savoris.controller;

import com.savoris.dto.response.CustomerResponse;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.security.CustomerPrincipal;
import com.savoris.service.CustomerAuthService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/customer")
@RequiredArgsConstructor
public class CustomerAuthController {

    private final CustomerAuthService customerAuthService;

    public record RegisterRequest(String phone, String fullName, String email, String password) {}

    public record LoginRequest(String phone, String password) {}

    public record UpdateProfileRequest(String fullName, String email) {}

    public record ChangePasswordRequest(String currentPassword, String newPassword) {}

    public record CancelReservationRequest(String reason) {}

    @PostMapping("/auth/register")
    public ResponseEntity<CustomerAuthService.AuthResult> register(@RequestBody RegisterRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(customerAuthService.register(req.phone(), req.fullName(), req.email(), req.password()));
    }

    @PostMapping("/auth/login")
    public ResponseEntity<CustomerAuthService.AuthResult> login(@RequestBody LoginRequest req) {
        return ResponseEntity.ok(customerAuthService.login(req.phone(), req.password()));
    }

    @GetMapping("/me")
    public ResponseEntity<CustomerResponse> me() {
        return ResponseEntity.ok(customerAuthService.me(currentCustomerId()));
    }

    @PutMapping("/me")
    public ResponseEntity<CustomerResponse> updateProfile(@RequestBody UpdateProfileRequest req) {
        return ResponseEntity.ok(customerAuthService.updateProfile(currentCustomerId(), req.fullName(), req.email()));
    }

    @PutMapping("/me/password")
    public ResponseEntity<Void> changePassword(@RequestBody ChangePasswordRequest req) {
        customerAuthService.changePassword(currentCustomerId(), req.currentPassword(), req.newPassword());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/me/reservations")
    public ResponseEntity<List<CustomerAuthService.ReservationSummary>> myReservations() {
        return ResponseEntity.ok(customerAuthService.myReservations(currentCustomerId()));
    }

    @PutMapping("/me/reservations/{reservationId}/cancel")
    public ResponseEntity<CustomerAuthService.ReservationSummary> cancelMyReservation(
        @PathVariable Integer reservationId,
        @RequestBody(required = false) CancelReservationRequest req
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
        @RequestBody(required = false) CancelReservationRequest req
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
