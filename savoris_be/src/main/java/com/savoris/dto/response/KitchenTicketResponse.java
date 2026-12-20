package com.savoris.dto.response;

import com.savoris.constant.OrderItemStatus;
import com.savoris.constant.OrderType;
import com.savoris.constant.TakeawayStage;
import com.savoris.entity.OrderEntity;
import com.savoris.entity.OrderItemEntity;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Duration;
import java.time.LocalDateTime;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class KitchenTicketResponse {
    private Integer itemId;
    private Integer orderId;
    private String orderCode;
    private OrderType orderType;
    private Integer tableId;
    private Integer menuItemId;
    private String itemName;
    private Integer quantity;
    private String note;
    private OrderItemStatus status;
    private Integer cookedBy;
    private LocalDateTime orderedAt;
    private long waitingMinutes;
    private String voidReason;
    private String cancelReason;
    private LocalDateTime updatedAt;
    // Kitchen or bar: each screen shows its own tickets
    private com.savoris.constant.KitchenStation station;
    // Name of the table, so the ticket reads "Bàn 5" without another lookup
    private String tableName;
    private String allergyNote;
    private com.savoris.constant.KitchenIssueType issueType;
    private String issueNote;
    private LocalDateTime issueReportedAt;
    /** NORMAL, LATE (waiting past the branch limit), or ISSUE (a problem is reported) */
    private String priority;
    /** Expected customer pickup time for TAKEAWAY orders (no customer phone/payment PII) */
    private LocalDateTime pickupAt;
    private TakeawayStage takeawayStage;

    public static KitchenTicketResponse from(OrderItemEntity item, OrderEntity order, LocalDateTime now) {
        KitchenTicketResponse r = new KitchenTicketResponse(
            item.getId(),
            order.getId(),
            order.getCode(),
            order.getType(),
            order.getTableId(),
            item.getMenuItemId(),
            item.getItemName(),
            item.getQuantity(),
            item.getNote(),
            item.getStatus(),
            item.getCookedBy(),
            item.getOrderedAt(),
            Duration.between(item.getOrderedAt(), now).toMinutes(),
            item.getVoidReason(),
            item.getCancelReason() != null ? item.getCancelReason() : item.getVoidReason(),
            item.getUpdatedAt(),
            item.getStation(),
            null, null, null, null, null, "NORMAL",
            order.getPickupAt(),
            order.getTakeawayStage()
        );
        r.setAllergyNote(item.getAllergyNote());
        if (item.getIssueType() != null && item.getIssueResolvedAt() == null) {
            r.setIssueType(item.getIssueType());
            r.setIssueNote(item.getIssueNote());
            r.setIssueReportedAt(item.getIssueReportedAt());
            r.setPriority("ISSUE");
        }
        return r;
    }
}
