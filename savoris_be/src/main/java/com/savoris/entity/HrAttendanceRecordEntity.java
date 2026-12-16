package com.savoris.entity;

import com.savoris.constant.AttendanceStatus;
import com.savoris.constant.EmployeePayType;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

@Entity
@Table(
    name = "hr_attendance_records",
    uniqueConstraints = @UniqueConstraint(name = "uq_hr_attendance_emp_date_shift", columnNames = {"employee_id", "work_date", "shift_id"})
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class HrAttendanceRecordEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "branch_id", nullable = false)
    private Integer branchId;

    @Column(name = "employee_id", nullable = false)
    private Integer employeeId;

    @Column(name = "shift_id", nullable = false)
    private Integer shiftId;

    @Column(name = "work_date", nullable = false)
    private LocalDate workDate;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 25)
    private AttendanceStatus status;

    @Builder.Default
    @Column(name = "work_units", nullable = false, precision = 4, scale = 2)
    private BigDecimal workUnits = BigDecimal.ZERO;

    @Builder.Default
    @Column(name = "worked_hours", nullable = false, precision = 5, scale = 2)
    private BigDecimal workedHours = BigDecimal.ZERO;

    @Builder.Default
    @Column(name = "overtime_hours", nullable = false, precision = 5, scale = 2)
    private BigDecimal overtimeHours = BigDecimal.ZERO;

    @Builder.Default
    @Column(name = "late_minutes", nullable = false)
    private Integer lateMinutes = 0;

    @Column(name = "shift_name_snapshot", nullable = false, length = 80)
    private String shiftNameSnapshot;

    @Column(name = "shift_standard_hours_snapshot", nullable = false, precision = 4, scale = 2)
    private BigDecimal shiftStandardHoursSnapshot;

    @Builder.Default
    @Column(name = "shift_work_units_snapshot", nullable = false, precision = 4, scale = 2)
    private BigDecimal shiftWorkUnitsSnapshot = BigDecimal.ONE;

    @Enumerated(EnumType.STRING)
    @Column(name = "pay_type_snapshot", nullable = false, length = 20)
    private EmployeePayType payTypeSnapshot;

    @Column(name = "rate_snapshot", nullable = false, precision = 12, scale = 2)
    private BigDecimal rateSnapshot;

    @Builder.Default
    @Column(name = "overtime_multiplier_snapshot", nullable = false, precision = 4, scale = 2)
    private BigDecimal overtimeMultiplierSnapshot = new BigDecimal("1.50");

    @Builder.Default
    @Column(name = "regular_pay_amount", nullable = false, precision = 14, scale = 2)
    private BigDecimal regularPayAmount = BigDecimal.ZERO;

    @Builder.Default
    @Column(name = "overtime_pay_amount", nullable = false, precision = 14, scale = 2)
    private BigDecimal overtimePayAmount = BigDecimal.ZERO;

    @Builder.Default
    @Column(name = "total_pay_amount", nullable = false, precision = 14, scale = 2)
    private BigDecimal totalPayAmount = BigDecimal.ZERO;

    @Column(length = 500)
    private String note;

    @Column(name = "marked_by_staff_id")
    private Integer markedByStaffId;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
