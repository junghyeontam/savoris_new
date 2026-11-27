package com.savoris.entity;

import com.savoris.constant.ReservationStatus;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;

@Entity
@EntityListeners(com.savoris.live.LiveEntityListener.class)
@Table(name = "reservations", indexes = {
    @Index(columnList = "branch_id, reserved_at"),
    @Index(columnList = "customer_phone")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ReservationEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "branch_id", nullable = false)
    private Integer branchId;

    @Column(name = "customer_id")
    private Integer customerId;

    @Column(nullable = false)
    private String customerName;

    @Column(nullable = false, length = 20)
    private String customerPhone;

    @Column(nullable = false)
    private Integer guestCount;

    @Column(name = "reserved_at", nullable = false)
    private LocalDateTime reservedAt;

    @Column(name = "table_id")
    private Integer tableId;

    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private ReservationStatus status = ReservationStatus.PENDING;

    @Column(columnDefinition = "TEXT")
    private String note;

    @Column(name = "created_by")
    private Integer createdBy;

    /** Minutes the table is kept, fixed at booking time */
    @Builder.Default
    @Column(name = "duration_minutes", nullable = false)
    private Integer durationMinutes = 120;

    /** An unconfirmed booking lapses (EXPIRED) after this */
    @Column(name = "hold_expires_at")
    private LocalDateTime holdExpiresAt;

    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private com.savoris.constant.ReservationSource source = com.savoris.constant.ReservationSource.STAFF;

    /** Why it was rejected, cancelled... (last status change) */
    @Column(name = "status_reason", length = 500)
    private String statusReason;

    @Column(name = "checked_in_at")
    private LocalDateTime checkedInAt;

    @Column(name = "seated_at")
    private LocalDateTime seatedAt;

    @Column(name = "completed_at")
    private LocalDateTime completedAt;

    @Column(name = "dining_session_id")
    private Integer diningSessionId;

    /** The table is kept until here */
    public LocalDateTime endsAt() {
        return reservedAt.plusMinutes(durationMinutes);
    }

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
