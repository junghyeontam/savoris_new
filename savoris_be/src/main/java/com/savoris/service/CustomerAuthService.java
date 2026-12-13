package com.savoris.service;

import com.savoris.dto.response.CustomerResponse;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public interface CustomerAuthService {

    record AuthResult(String accessToken, CustomerResponse customer) {}

    record ReservationSummary(
        Integer id,
        Integer branchId,
        String branchName,
        LocalDateTime reservedAt,
        Integer guestCount,
        String status,
        String note,
        String statusReason,
        String tableName,
        LocalDateTime holdExpiresAt
    ) {}

    record OrderItemBrief(Integer menuItemId, String itemName, Integer quantity, BigDecimal amount, String status, String notes) {}

    record OrderSummary(
        Integer id,
        String code,
        Integer branchId,
        String branchName,
        String orderType,
        String status,
        String takeawayStage,
        LocalDateTime pickupAt,
        String payMethod,
        boolean paid,
        String publicToken,
        String cancelReason,
        boolean canCancel,
        LocalDateTime openedAt,
        BigDecimal totalAmount,
        List<OrderItemBrief> items
    ) {}

    AuthResult register(String phone, String fullName, String email, String password);

    default AuthResult login(String phone, String password) {
        return login(phone, password, "unknown");
    }

    AuthResult login(String phone, String password, String clientAddress);

    CustomerResponse me(Integer customerId);

    CustomerResponse updateProfile(Integer customerId, String fullName, String email);

    void changePassword(Integer customerId, String currentPassword, String newPassword);

    List<ReservationSummary> myReservations(Integer customerId);

    ReservationSummary cancelMyReservation(Integer customerId, Integer reservationId, String reason);

    List<OrderSummary> myOrders(Integer customerId);

    OrderSummary cancelMyOrder(Integer customerId, Integer orderId, String reason);
}
