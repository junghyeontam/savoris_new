package com.savoris.dto.response;

import com.savoris.constant.OrderItemStatus;
import com.savoris.constant.OrderStatus;
import com.savoris.constant.PaymentMethod;
import com.savoris.constant.TakeawayStage;
import com.savoris.service.SettingService.BankAccount;
import io.swagger.v3.oas.annotations.media.Schema;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/**
 * Customer-facing takeaway order tracking payload (no internal staff data).
 */
public record WebTakeawayResponse(
    Integer orderId,
    Integer branchId,
    String token,
    String code,
    String branchName,
    String branchAddress,
    String guestName,
    LocalDateTime pickupAt,
    OrderStatus status,
    TakeawayStage takeawayStage,
    PaymentMethod payMethod,
    boolean paid,
    String transferQrUrl,
    BigDecimal subtotal,
    BigDecimal discountAmount,
    Integer pointsUsed,
    BigDecimal pointsDiscount,
    BigDecimal vatAmount,
    BigDecimal totalAmount,
    String notes,
    LocalDateTime createdAt,
    List<Item> items,
    boolean transferClaimed,
    String cancelReason,
    BankAccount bankAccount,
    boolean autoConfirm,
    boolean canCancel,
    LocalDateTime paymentExpiresAt,
    LocalDateTime handedOverAt,
    LocalDateTime customerConfirmedAt,
    LocalDateTime autoCompleteAt
) {

    @Schema(name = "TakeawayOrderItem")
    public record Item(Integer menuItemId, String itemName, Integer quantity, BigDecimal amount, OrderItemStatus status,
                       String notes, String imageUrl) {
    }
}
