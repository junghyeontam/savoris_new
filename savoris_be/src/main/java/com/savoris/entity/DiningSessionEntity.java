package com.savoris.entity;

import com.savoris.constant.DiningSessionStatus;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;

/** One party at one table, from seating to the last bill. At most one active (not CLOSED) per table. */
@Entity
@EntityListeners(com.savoris.live.LiveEntityListener.class)
@Table(name = "dining_sessions")
@Getter
@Setter
@NoArgsConstructor
public class DiningSessionEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "branch_id", nullable = false)
    private Integer branchId;

    @Column(name = "table_id", nullable = false)
    private Integer tableId;

    @Column(name = "reservation_id")
    private Integer reservationId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private DiningSessionStatus status;

    @Column(name = "guest_count")
    private Integer guestCount;

    @Column(name = "opened_by")
    private Integer openedBy;

    @Column(name = "opened_at", nullable = false)
    private LocalDateTime openedAt;

    @Column(name = "closed_by")
    private Integer closedBy;

    @Column(name = "closed_at")
    private LocalDateTime closedAt;

    @Column(name = "close_reason", length = 100)
    private String closeReason;
}
