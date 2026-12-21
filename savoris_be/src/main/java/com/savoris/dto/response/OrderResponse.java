package com.savoris.dto.response;

import com.savoris.constant.OrderStatus;
import com.savoris.constant.OrderType;
import com.savoris.constant.PaymentMethod;
import com.savoris.constant.TakeawayStage;
import com.savoris.entity.OrderEntity;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class OrderResponse {
    private Integer id;
    private String code;
    private Integer branchId;
    private Integer tableId;
    private String tableName;
    private Integer customerId;
    private Integer staffId;
    private OrderType orderType;
    private OrderStatus status;
    private String notes;
    private BigDecimal subtotal;
    private Integer promotionId;
    private String promotionCode;
    private BigDecimal discountAmount;
    private Integer pointsUsed;
    private BigDecimal pointsDiscount;
    private BigDecimal vatAmount;
    private BigDecimal serviceChargePercent;
    private BigDecimal serviceChargeAmount;
    private BigDecimal totalAmount;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
    private List<OrderItemResponse> items;
    // Web takeaway only
    private String guestName;
    private String guestPhone;
    private PaymentMethod payMethod;
    private LocalDateTime transferClaimedAt;
    // Set while the counter owes the guest a refund for a cancelled transfer order
    private LocalDateTime refundDueAt;
    private BigDecimal manualDiscountPercent;
    private BigDecimal manualDiscountAmount;
    private String manualDiscountReason;
    // Requests about this bill still waiting for the manager: VOID_ITEM, DISCOUNT, REFUND
    private List<String> pendingApprovals = List.of();
    private boolean paid;
    private String paymentStatus;
    private BigDecimal paidAmount;
    private BigDecimal remainingAmount;
    private BigDecimal refundedAmount;
    private LocalDateTime pickupAt;
    private TakeawayStage takeawayStage;
    private String orderSource;
    private Integer confirmedBy;
    private String confirmedByName;
    private LocalDateTime confirmedAt;
    private Integer packedBy;
    private String packedByName;
    private LocalDateTime packedAt;
    private LocalDateTime readyForPickupAt;
    private Integer handedOverBy;
    private LocalDateTime handedOverAt;
    private LocalDateTime customerConfirmedAt;
    private String handledByName;
    private String branchCode;
    private String branchName;
    private String cancelReason;

    public static OrderResponse from(OrderEntity entity, List<OrderItemResponse> items) {
        return from(entity, items, null);
    }

    public static OrderResponse from(OrderEntity entity, List<OrderItemResponse> items, BigDecimal pointValue) {
        OrderResponse response = new OrderResponse();
        response.setId(entity.getId());
        response.setCode(entity.getCode());
        response.setBranchId(entity.getBranchId());
        response.setTableId(entity.getTableId());
        response.setCustomerId(entity.getCustomerId());
        response.setStaffId(entity.getOpenedBy());
        response.setOrderType(entity.getType());
        response.setStatus(entity.getStatus());
        response.setNotes(entity.getNote());
        response.setSubtotal(entity.getSubtotal());
        response.setPromotionId(entity.getPromotionId());
        response.setDiscountAmount(entity.getDiscountAmount());
        response.setPointsUsed(entity.getPointsUsed());
        if (pointValue != null && entity.getPointsUsed() != null) {
            response.setPointsDiscount(pointValue.multiply(BigDecimal.valueOf(entity.getPointsUsed())));
        }
        response.setVatAmount(entity.getVatAmount());
        response.setServiceChargePercent(entity.getServiceChargePercent());
        response.setServiceChargeAmount(entity.getServiceChargeAmount());
        response.setTotalAmount(entity.getTotalAmount());
        response.setCreatedAt(entity.getOpenedAt());
        response.setUpdatedAt(entity.getUpdatedAt());
        response.setItems(items);
        response.setGuestName(entity.getGuestName());
        response.setGuestPhone(entity.getGuestPhone());
        response.setPayMethod(entity.getPayMethod());
        response.setTransferClaimedAt(entity.getTransferClaimedAt());
        response.setRefundDueAt(entity.getRefundSettledAt() == null ? entity.getRefundDueAt() : null);
        response.setManualDiscountPercent(entity.getManualDiscountPercent());
        response.setManualDiscountAmount(entity.getManualDiscountAmount());
        response.setManualDiscountReason(entity.getManualDiscountReason());
        response.setPickupAt(entity.getPickupAt());
        response.setTakeawayStage(entity.getTakeawayStage());
        response.setOrderSource(entity.getOrderSource());
        response.setConfirmedBy(entity.getConfirmedBy());
        response.setConfirmedAt(entity.getConfirmedAt());
        response.setPackedBy(entity.getPackedBy());
        response.setPackedAt(entity.getPackedAt());
        response.setReadyForPickupAt(entity.getReadyForPickupAt());
        response.setHandedOverBy(entity.getHandedOverBy());
        response.setHandedOverAt(entity.getHandedOverAt());
        response.setCustomerConfirmedAt(entity.getCustomerConfirmedAt());
        response.setCancelReason(entity.getCancelReason());
        return response;
    }
}
