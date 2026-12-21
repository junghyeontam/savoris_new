package com.savoris.dto.response;

import com.savoris.constant.OrderItemStatus;
import com.savoris.entity.OrderItemEntity;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class OrderItemResponse {
    private Integer id;
    private Integer orderId;
    private Integer menuItemId;
    private String itemName;
    private BigDecimal unitPrice;
    private Integer quantity;
    private BigDecimal amount;
    private OrderItemStatus status;
    private String notes;
    private String cancelReason;
    private String voidReason;
    private String voidDecision;
    private String voidRejectReason;
    private LocalDateTime voidDecidedAt;
    // When the kitchen finished it (ready-made: when ordered), to remind the cashier of food waiting to be collected
    private LocalDateTime readyAt;
    // Kitchen or bar
    private com.savoris.constant.KitchenStation station;
    // false: ready-made (bottled drinks…), handed out without the kitchen
    private boolean needsKitchen;
    private String allergyNote;
    /** A problem the kitchen reported, open until resolved */
    private com.savoris.constant.KitchenIssueType issueType;
    private String issueNote;
    private LocalDateTime issueReportedAt;

    public static OrderItemResponse from(OrderItemEntity entity) {
        return new OrderItemResponse(entity.getId(), entity.getOrderId(), entity.getMenuItemId(), entity.getItemName(),
            entity.getUnitPrice(), entity.getQuantity(), entity.getAmount(), entity.getStatus(), entity.getNote(),
            entity.getCancelReason(), entity.getVoidReason(), entity.getVoidDecision(), entity.getVoidRejectReason(),
            entity.getVoidDecidedAt(), entity.getReadyAt(), entity.getStation(), !Boolean.FALSE.equals(entity.getNeedsKitchen()),
            entity.getAllergyNote(), openIssue(entity) ? entity.getIssueType() : null, openIssue(entity) ? entity.getIssueNote() : null,
            openIssue(entity) ? entity.getIssueReportedAt() : null);
    }

    private static boolean openIssue(OrderItemEntity e) {
        return e.getIssueType() != null && e.getIssueResolvedAt() == null;
    }
}
