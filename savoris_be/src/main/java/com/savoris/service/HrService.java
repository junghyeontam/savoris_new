package com.savoris.service;

import com.savoris.constant.AttendancePeriodStatus;
import com.savoris.constant.AttendanceStatus;
import com.savoris.constant.EmployeePayType;
import com.savoris.constant.EmployeeStatus;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.List;

public interface HrService {

    record EmployeeView(
        Integer id,
        Integer branchId,
        String branchCode,
        String branchName,
        String code,
        String fullName,
        String phone,
        String position,
        EmployeePayType payType,
        BigDecimal baseRate,
        BigDecimal overtimeMultiplier,
        LocalDate hireDate,
        LocalDate terminatedAt,
        EmployeeStatus status,
        boolean portalEnabled,
        boolean hasPassword,
        boolean mustChangePassword,
        LocalDateTime lastLoginAt,
        String notes,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
    ) {}

    record WorkShiftView(
        Integer id,
        Integer branchId,
        String branchCode,
        String branchName,
        String name,
        LocalTime startTime,
        LocalTime endTime,
        BigDecimal standardHours,
        BigDecimal workUnits,
        boolean active,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
    ) {}

    record AttendanceRecordView(
        Integer id,
        Integer branchId,
        Integer employeeId,
        String employeeCode,
        String employeeName,
        String position,
        Integer shiftId,
        String shiftName,
        BigDecimal shiftStandardHours,
        BigDecimal shiftWorkUnits,
        LocalDate workDate,
        AttendanceStatus status,
        BigDecimal workUnits,
        BigDecimal workedHours,
        BigDecimal overtimeHours,
        Integer lateMinutes,
        EmployeePayType payTypeSnapshot,
        BigDecimal rateSnapshot,
        BigDecimal overtimeMultiplierSnapshot,
        BigDecimal regularPayAmount,
        BigDecimal overtimePayAmount,
        BigDecimal totalPayAmount,
        String note,
        Integer markedByStaffId,
        String markedByName,
        LocalDateTime updatedAt
    ) {}

    record PeriodView(
        Integer id,
        Integer branchId,
        String branchCode,
        String branchName,
        String yearMonth,
        AttendancePeriodStatus status,
        Integer lockedByStaffId,
        String lockedByName,
        LocalDateTime lockedAt,
        Integer reopenedByStaffId,
        String reopenedByName,
        LocalDateTime reopenedAt,
        String reopenReason
    ) {}

    record DailyAttendanceBoard(
        LocalDate date,
        String yearMonth,
        Integer branchId,
        String branchCode,
        String branchName,
        PeriodView period,
        List<WorkShiftView> shifts,
        List<EmployeeView> employees,
        List<AttendanceRecordView> records
    ) {}

    record BulkAttendanceResult(
        int createdCount,
        int skippedCount,
        List<AttendanceRecordView> records
    ) {}

    record TimesheetEmployeeRow(
        Integer employeeId,
        Integer branchId,
        String branchCode,
        String branchName,
        String code,
        String fullName,
        String position,
        EmployeeStatus status,
        EmployeePayType payType,
        BigDecimal baseRate,
        BigDecimal overtimeMultiplier,
        LocalDate hireDate,
        LocalDate terminatedAt,
        int presentCount,
        int lateCount,
        int halfDayCount,
        int absentExcusedCount,
        int absentUnexcusedCount,
        int totalLateMinutes,
        BigDecimal totalWorkUnits,
        BigDecimal totalWorkedHours,
        BigDecimal totalOvertimeHours,
        BigDecimal regularPayAmount,
        BigDecimal overtimePayAmount,
        BigDecimal totalPayAmount
    ) {}

    record TimesheetSummary(
        int employeeCount,
        int totalMarks,
        int totalLateCount,
        int totalLateMinutes,
        int totalAbsenceCount,
        BigDecimal totalWorkUnits,
        BigDecimal totalWorkedHours,
        BigDecimal totalOvertimeHours,
        BigDecimal totalRegularPay,
        BigDecimal totalOvertimePay,
        BigDecimal totalEstimatedPay
    ) {}

    record MonthlyTimesheetReport(
        String yearMonth,
        Integer branchId,
        List<PeriodView> periods,
        TimesheetSummary summary,
        List<TimesheetEmployeeRow> rows
    ) {}

    record EmployeeMonthlyDetail(
        String yearMonth,
        EmployeeView employee,
        PeriodView period,
        TimesheetEmployeeRow summary,
        List<AttendanceRecordView> records
    ) {}

    record CreateEmployeeCommand(
        Integer branchId,
        String code,
        String fullName,
        String phone,
        String position,
        EmployeePayType payType,
        BigDecimal baseRate,
        BigDecimal overtimeMultiplier,
        LocalDate hireDate,
        EmployeeStatus status,
        Boolean portalEnabled,
        String initialPassword,
        String notes
    ) {}

    record UpdateEmployeeCommand(
        Integer branchId,
        String fullName,
        String phone,
        String position,
        EmployeePayType payType,
        BigDecimal baseRate,
        BigDecimal overtimeMultiplier,
        LocalDate hireDate,
        LocalDate terminatedAt,
        EmployeeStatus status,
        Boolean portalEnabled,
        String initialPassword,
        String notes
    ) {}

    record CreateShiftCommand(
        Integer branchId,
        String name,
        LocalTime startTime,
        LocalTime endTime,
        BigDecimal standardHours,
        BigDecimal workUnits
    ) {}

    record UpdateShiftCommand(
        String name,
        LocalTime startTime,
        LocalTime endTime,
        BigDecimal standardHours,
        BigDecimal workUnits,
        Boolean active
    ) {}

    record UpsertAttendanceCommand(
        Integer employeeId,
        Integer shiftId,
        LocalDate workDate,
        AttendanceStatus status,
        BigDecimal workedHours,
        BigDecimal overtimeHours,
        Integer lateMinutes,
        String note,
        Boolean refreshRateSnapshot
    ) {}

    default List<EmployeeView> listEmployees(Integer staffId, Integer branchId, EmployeeStatus status) {
        return listEmployees(staffId, branchId, status, null, null);
    }

    List<EmployeeView> listEmployees(Integer staffId, Integer branchId, EmployeeStatus status, String position, String query);

    EmployeeView createEmployee(Integer staffId, CreateEmployeeCommand command);

    EmployeeView updateEmployee(Integer staffId, Integer employeeId, UpdateEmployeeCommand command);

    EmployeeView resetPortalPassword(Integer staffId, Integer employeeId, String newPassword, Boolean portalEnabled);

    void deleteEmployee(Integer staffId, Integer employeeId);

    List<WorkShiftView> listShifts(Integer staffId, Integer branchId);

    WorkShiftView createShift(Integer staffId, CreateShiftCommand command);

    WorkShiftView updateShift(Integer staffId, Integer shiftId, UpdateShiftCommand command);

    DailyAttendanceBoard getDailyAttendance(Integer staffId, Integer branchId, LocalDate date);

    AttendanceRecordView upsertAttendance(Integer staffId, UpsertAttendanceCommand command);

    BulkAttendanceResult markBulkPresent(Integer staffId, Integer branchId, LocalDate workDate, Integer shiftId);

    void deleteAttendance(Integer staffId, Integer recordId);

    MonthlyTimesheetReport getMonthlyTimesheet(Integer staffId, Integer branchId, String yearMonth);

    EmployeeMonthlyDetail getEmployeeMonthlyDetail(Integer staffId, Integer employeeId, String yearMonth);

    PeriodView lockPeriod(Integer staffId, Integer branchId, String yearMonth);

    PeriodView unlockPeriod(Integer staffId, Integer branchId, String yearMonth, String reason);
}
