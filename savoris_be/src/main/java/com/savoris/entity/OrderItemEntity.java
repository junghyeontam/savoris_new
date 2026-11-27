package com.savoris.entity;

import com.savoris.constant.OrderItemStatus;
import com.savoris.constant.VoidResolution;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@EntityListeners(com.savoris.live.LiveEntityListener.class)
@Table(name = "order_items", indexes = {
    @Index(columnList = "order_id"),
    @Index(columnList = "status"),
    @Index(columnList = "ready_at")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class OrderItemEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "order_id", nullable = false)
    private Integer orderId;

    @Column(name = "menu_item_id", nullable = false)
    private Integer menuItemId;

    @Column(name = "item_name", nullable = false)
    private String itemName;

    @Column(name = "unit_price", nullable = false, precision = 12, scale = 0)
    private BigDecimal unitPrice;

    /** COGS per single portion captured when kitchen consumes recipe ingredients */
    @Column(name = "unit_cost_snapshot", precision = 12, scale = 2)
    private BigDecimal unitCostSnapshot;

    @Column(nullable = false)
    private Integer quantity;

    @Column(nullable = false, precision = 14, scale = 0)
    private BigDecimal amount;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private OrderItemStatus status = OrderItemStatus.PENDING;

    @Column(length = 255)
    private String note;

    /** Allergies of the guest for this dish, shown apart on the kitchen ticket */
    @Column(name = "allergy_note", length = 255)
    private String allergyNote;

    /** A problem the kitchen reported on this dish (null = none) */
    @Enumerated(EnumType.STRING)
    @Column(name = "issue_type", length = 20)
    private com.savoris.constant.KitchenIssueType issueType;

    @Column(name = "issue_note", length = 500)
    private String issueNote;

    @Column(name = "issue_reported_by")
    private Integer issueReportedBy;

    @Column(name = "issue_reported_at")
    private LocalDateTime issueReportedAt;

    @Column(name = "issue_resolved_at")
    private LocalDateTime issueResolvedAt;

    @Column(name = "served_by")
    private Integer servedBy;

    @Column(name = "cooked_by")
    private Integer cookedBy;

    @Column(name = "cancel_reason", length = 255)
    private String cancelReason;

    @Column(name = "void_reason", length = 255)
    private String voidReason;

    @Enumerated(EnumType.STRING)
    @Column(name = "void_resolution", length = 20)
    private VoidResolution voidResolution;

    @Column(name = "void_requested_by")
    private Integer voidRequestedBy;

    // Copied from the dish when ordered: false = handed out by the floor staff, never on the kitchen screen
    @Builder.Default
    @Column(name = "needs_kitchen", nullable = false)
    private Boolean needsKitchen = true;

    @CreationTimestamp
    @Column(name = "ordered_at", nullable = false, updatable = false)
    private LocalDateTime orderedAt;

    // When the kitchen finished the dish; used to measure kitchen throughput
    @Column(name = "ready_at")
    private LocalDateTime readyAt;

    // Ordered by the guest through the table QR, not by a member of staff
    @Column(name = "ordered_by_guest", nullable = false)
    private Boolean orderedByGuest = false;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    // Copied from the dish when ordered, so the kitchen and bar screens filter without looking the dish up
    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private com.savoris.constant.KitchenStation station = com.savoris.constant.KitchenStation.KITCHEN;
}
