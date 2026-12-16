package com.savoris.controller;

import com.savoris.security.Can;
import com.savoris.security.CurrentUser;
import com.savoris.dto.request.CreateCustomerRequest;
import com.savoris.dto.request.ResetCustomerPasswordRequest;
import com.savoris.dto.response.CustomerResponse;
import com.savoris.dto.response.PointTransactionResponse;
import com.savoris.service.CustomerService;
import com.savoris.service.LoyaltyService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/customers")
@RequiredArgsConstructor
@Tag(name = "Customer", description = "Customer management endpoints")
public class CustomerController {

    private final CustomerService customerService;
    private final LoyaltyService loyaltyService;

    @PostMapping
    @PreAuthorize(Can.CUSTOMER_MANAGE)
    @Operation(summary = "Tạo khách hàng")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<CustomerResponse> createCustomer(@com.savoris.security.CurrentUser Integer actorId, @Valid @RequestBody CreateCustomerRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(customerService.createCustomer(actorId, request));
    }

    @GetMapping("/{customerId}")
    @PreAuthorize(Can.CUSTOMER_MANAGE)
    @Operation(summary = "Lấy thông tin khách hàng")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<CustomerResponse> getCustomer(@CurrentUser Integer actorId, @PathVariable Integer customerId) {
        return ResponseEntity.ok(customerService.getCustomer(actorId, customerId));
    }

    @PutMapping("/{customerId}")
    @PreAuthorize(Can.CUSTOMER_MANAGE)
    @Operation(summary = "Cập nhật khách hàng")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<CustomerResponse> updateCustomer(@com.savoris.security.CurrentUser Integer actorId, @PathVariable Integer customerId, @Valid @RequestBody CreateCustomerRequest request) {
        return ResponseEntity.ok(customerService.updateCustomer(actorId, customerId, request));
    }

    @PutMapping("/{customerId}/password")
    @PreAuthorize(Can.CUSTOMER_MANAGE)
    @Operation(summary = "Đặt hoặc đặt lại mật khẩu tài khoản khách hàng")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<CustomerResponse> resetPassword(@CurrentUser Integer actorId,
                                                          @PathVariable Integer customerId,
                                                          @Valid @RequestBody ResetCustomerPasswordRequest request) {
        return ResponseEntity.ok(customerService.resetPassword(actorId, customerId, request.getPassword()));
    }

    @DeleteMapping("/{customerId}")
    @PreAuthorize(Can.STAFF_MANAGE_CHAIN)
    @Operation(summary = "Xoá khách hàng", description = "Khách hàng dùng chung toàn chuỗi: chỉ quản lý nhân sự toàn chuỗi; có audit")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<Void> deleteCustomer(@com.savoris.security.CurrentUser Integer actorId,
                                               @PathVariable Integer customerId) {
        customerService.deleteCustomer(actorId, customerId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/search")
    @PreAuthorize(Can.CUSTOMER_MANAGE)
    @Operation(summary = "Tìm kiếm khách hàng")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<CustomerResponse>> search(@CurrentUser Integer actorId,
                                                         @RequestParam(defaultValue = "") String q,
                                                         @RequestParam(required = false) Integer branchId) {
        return ResponseEntity.ok(customerService.searchCustomers(actorId, q, branchId));
    }

    @GetMapping("/by-phone")
    @PreAuthorize(Can.CUSTOMER_MANAGE)
    @Operation(summary = "Tìm khách theo số điện thoại", description = "Phục vụ hỏi SĐT để tích / dùng điểm")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<CustomerResponse> findByPhone(@CurrentUser Integer actorId, @RequestParam String phone) {
        return ResponseEntity.ok(customerService.findByPhone(actorId, phone));
    }

    @GetMapping("/{customerId}/points")
    @PreAuthorize(Can.CUSTOMER_MANAGE)
    @Operation(summary = "Lịch sử điểm", description = "Điểm cộng khi hoàn tất đơn, trừ khi dùng; mới nhất trước")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<PointTransactionResponse>> pointHistory(@CurrentUser Integer actorId, @PathVariable Integer customerId) {
        customerService.getCustomer(actorId, customerId);
        return ResponseEntity.ok(loyaltyService.history(customerId));
    }
}
