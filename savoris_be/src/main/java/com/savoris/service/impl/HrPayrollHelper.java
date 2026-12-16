package com.savoris.service.impl;

import com.savoris.constant.EmployeePayType;
import com.savoris.entity.HrAttendanceRecordEntity;
import com.savoris.entity.HrEmployeeEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.List;

/** Shared server-side HR payroll & validation helpers used by both HR admin and Employee portal services. */
public final class HrPayrollHelper {

    public static final BigDecimal HALF = new BigDecimal("0.50");
    public static final BigDecimal MAX_OT_HOURS = new BigDecimal("12.00");

    public record PayBreakdown(BigDecimal regularPay, BigDecimal overtimePay, BigDecimal totalPay) {}

    public record MonthlyTotals(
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

    private HrPayrollHelper() {}

    public static YearMonth parseYearMonthOrCurrent(String raw) {
        if (raw == null || raw.isBlank()) {
            return YearMonth.now();
        }
        return parseYearMonth(raw);
    }

    public static YearMonth parseYearMonth(String raw) {
        if (raw == null || !raw.trim().matches("^\\d{4}-(0[1-9]|1[0-2])$")) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Kỳ công phải có định dạng YYYY-MM (vd: 2026-12)");
        }
        try {
            return YearMonth.parse(raw.trim());
        } catch (DateTimeParseException ex) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Kỳ công không hợp lệ: " + raw);
        }
    }

    public static PayBreakdown calculatePay(
        EmployeePayType payType,
        BigDecimal rate,
        BigDecimal otMultiplier,
        BigDecimal shiftStandardHours,
        BigDecimal workUnits,
        BigDecimal workedHours,
        BigDecimal overtimeHours
    ) {
        return calculatePay(
            payType, rate, otMultiplier, shiftStandardHours, BigDecimal.ONE,
            workUnits, workedHours, overtimeHours
        );
    }

    public static PayBreakdown calculatePay(
        EmployeePayType payType,
        BigDecimal rate,
        BigDecimal otMultiplier,
        BigDecimal shiftStandardHours,
        BigDecimal shiftWorkUnits,
        BigDecimal workUnits,
        BigDecimal workedHours,
        BigDecimal overtimeHours
    ) {
        BigDecimal safeRate = rate != null ? rate : BigDecimal.ZERO;
        BigDecimal safeMult = otMultiplier != null ? otMultiplier : new BigDecimal("1.50");
        BigDecimal safeShiftUnits = (shiftWorkUnits != null && shiftWorkUnits.compareTo(BigDecimal.ZERO) > 0)
            ? shiftWorkUnits
            : BigDecimal.ONE;
        BigDecimal safeUnits = workUnits != null ? workUnits : BigDecimal.ZERO;
        BigDecimal safeHours = workedHours != null ? workedHours : BigDecimal.ZERO;
        BigDecimal safeOt = overtimeHours != null ? overtimeHours : BigDecimal.ZERO;

        BigDecimal regularPay;
        BigDecimal hourlyEquivalent;
        if (payType == EmployeePayType.PER_SHIFT) {
            regularPay = safeUnits.multiply(safeRate).setScale(0, RoundingMode.HALF_UP);
            BigDecimal denom = (shiftStandardHours != null && shiftStandardHours.compareTo(BigDecimal.ZERO) > 0)
                ? shiftStandardHours
                : BigDecimal.ONE;
            hourlyEquivalent = safeRate.multiply(safeShiftUnits).divide(denom, 6, RoundingMode.HALF_UP);
        } else {
            regularPay = safeHours.multiply(safeRate).setScale(0, RoundingMode.HALF_UP);
            hourlyEquivalent = safeRate;
        }
        BigDecimal overtimePay = safeOt.multiply(hourlyEquivalent).multiply(safeMult).setScale(0, RoundingMode.HALF_UP);
        BigDecimal totalPay = regularPay.add(overtimePay).setScale(0, RoundingMode.HALF_UP);
        return new PayBreakdown(regularPay, overtimePay, totalPay);
    }

    public static void validateEmployeeEligibleOnDate(HrEmployeeEntity employee, LocalDate workDate) {
        if (workDate.isBefore(employee.getHireDate())) {
            throw new AppException(ErrorCode.INVALID_REQUEST,
                "Ngày chấm công (" + workDate + ") không được trước ngày vào làm (" + employee.getHireDate() + ")");
        }
        if (employee.getTerminatedAt() != null && workDate.isAfter(employee.getTerminatedAt())) {
            throw new AppException(ErrorCode.INVALID_REQUEST,
                "Nhân viên đã nghỉ việc từ " + employee.getTerminatedAt() + ", không thể chấm công cho ngày " + workDate);
        }
    }

    public static MonthlyTotals aggregateRecords(List<HrAttendanceRecordEntity> records) {
        int present = 0, late = 0, half = 0, absExc = 0, absUnexc = 0, lateMins = 0;
        BigDecimal units = BigDecimal.ZERO, hours = BigDecimal.ZERO, ot = BigDecimal.ZERO;
        BigDecimal regPay = BigDecimal.ZERO, otPay = BigDecimal.ZERO, totPay = BigDecimal.ZERO;

        for (HrAttendanceRecordEntity r : records) {
            switch (r.getStatus()) {
                case PRESENT -> present++;
                case LATE -> late++;
                case HALF_DAY -> half++;
                case ABSENT_EXCUSED -> absExc++;
                case ABSENT_UNEXCUSED -> absUnexc++;
            }
            lateMins += r.getLateMinutes() != null ? r.getLateMinutes() : 0;
            units = units.add(r.getWorkUnits());
            hours = hours.add(r.getWorkedHours());
            ot = ot.add(r.getOvertimeHours());
            regPay = regPay.add(r.getRegularPayAmount());
            otPay = otPay.add(r.getOvertimePayAmount());
            totPay = totPay.add(r.getTotalPayAmount());
        }
        return new MonthlyTotals(
            present, late, half, absExc, absUnexc, lateMins,
            units, hours, ot, regPay, otPay, totPay
        );
    }
}
