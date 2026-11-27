package com.savoris.entity;

import com.savoris.constant.BranchStatus;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;

@Entity
@Table(name = "branches")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class BranchEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(nullable = false, unique = true, length = 20)
    private String code;

    @Column(nullable = false)
    private String name;

    @Column(nullable = false)
    private String address;

    @Column(nullable = false, length = 100)
    private String city;

    @Column(length = 20)
    private String phone;

    // Map position, used to show guests the nearest branch; null until the owner sets it
    @Column
    private Double latitude;

    @Column
    private Double longitude;

    @Column(name = "open_time")
    private LocalDateTime openTime;

    @Column(name = "close_time")
    private LocalDateTime closeTime;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private BranchStatus status = BranchStatus.ACTIVE;

    @Column(name = "manager_id")
    private Integer managerId;

    // Max dish portions waiting/cooking before takeaway & delivery are paused; null = default from config
    @Column(name = "kitchen_capacity")
    private Integer kitchenCapacity;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    // Business day starts here: sales before it count for the previous day
    @Builder.Default
    @Column(name = "day_cutoff", nullable = false)
    private java.time.LocalTime dayCutoff = java.time.LocalTime.MIDNIGHT;

    @Builder.Default
    @Column(name = "takeaway_enabled", nullable = false)
    private Boolean takeawayEnabled = true;

    @Builder.Default
    @Column(name = "online_booking_enabled", nullable = false)
    private Boolean onlineBookingEnabled = true;

    // Manual discount a cashier may give alone; null = the chain default from the configuration file
    @Column(name = "discount_approval_percent", precision = 5, scale = 2)
    private java.math.BigDecimal discountApprovalPercent;

    // ── Reservation policy (Chi nhánh > Đặt bàn) ──
    @Builder.Default
    @Column(name = "reservation_slot_minutes", nullable = false)
    private Integer reservationSlotMinutes = 30;

    /** How long a booked table is kept for one party */
    @Builder.Default
    @Column(name = "reservation_duration_minutes", nullable = false)
    private Integer reservationDurationMinutes = 120;

    /** Guests seated at once by reservations; null = the seats of every table of the branch */
    @Column(name = "reservation_capacity")
    private Integer reservationCapacity;

    @Builder.Default
    @Column(name = "reservation_pending_hold_minutes", nullable = false)
    private Integer reservationPendingHoldMinutes = 1440;

    @Builder.Default
    @Column(name = "reservation_no_show_grace_minutes", nullable = false)
    private Integer reservationNoShowGraceMinutes = 30;
}
