package com.savoris.service;

import com.savoris.constant.AttendancePeriodStatus;
import com.savoris.constant.AttendanceStatus;
import com.savoris.constant.EmployeePayType;
import com.savoris.constant.EmployeeStatus;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

public interface EmployeePortalService {

    record EmployeeProfile(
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
        boolean mustChangePassword,
        LocalDateTime lastLoginAt
    ) {}

    record AuthResult(String accessToken, EmployeeProfile employee) {}

    record MonthlyTotals(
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

    record DailyEntry(
        Integer id,
        LocalDate workDate,
        String shiftName,
        BigDecimal shiftStandardHours,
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
        String note
    ) {}

    record PortalTimesheet(
        String yearMonth,
        AttendancePeriodStatus periodStatus,
        LocalDateTime lockedAt,
        EmployeeProfile employee,
        MonthlyTotals summary,
        List<DailyEntry> records
    ) {}

    default AuthResult login(String identifier, String password) {
        return login(identifier, password, "unknown");
    }

    AuthResult login(String identifier, String password, String clientAddress);

    EmployeeProfile me(Integer employeeId);

    void changePassword(Integer employeeId, String currentPassword, String newPassword);

    PortalTimesheet myTimesheet(Integer employeeId, String yearMonth);
}
