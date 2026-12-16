package com.savoris.entity;

import com.savoris.constant.AttendancePeriodStatus;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;

@Entity
@Table(
    name = "hr_attendance_periods",
    uniqueConstraints = @UniqueConstraint(name = "uq_hr_attendance_period_branch_month", columnNames = {"branch_id", "year_month"})
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class HrAttendancePeriodEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "branch_id", nullable = false)
    private Integer branchId;

    @Column(name = "year_month", nullable = false, length = 7)
    private String yearMonth;

    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private AttendancePeriodStatus status = AttendancePeriodStatus.OPEN;

    @Column(name = "locked_by_staff_id")
    private Integer lockedByStaffId;

    @Column(name = "locked_at")
    private LocalDateTime lockedAt;

    @Column(name = "reopened_by_staff_id")
    private Integer reopenedByStaffId;

    @Column(name = "reopened_at")
    private LocalDateTime reopenedAt;

    @Column(name = "reopen_reason", length = 500)
    private String reopenReason;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
