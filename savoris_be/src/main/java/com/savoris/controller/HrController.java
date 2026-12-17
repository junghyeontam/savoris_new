package com.savoris.controller;

import com.savoris.constant.AttendanceStatus;
import com.savoris.constant.EmployeePayType;
import com.savoris.constant.EmployeeStatus;
import com.savoris.security.Can;
import com.savoris.security.CurrentUser;
import com.savoris.service.HrService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

@RestController
@RequestMapping("/hr")
@RequiredArgsConstructor
@SecurityRequirement(name = "bearerAuth")
@Tag(name = "HR & Attendance", description = "Hồ sơ nhân viên, ca làm mẫu, điểm danh thủ công hằng ngày và chốt kỳ công")
public class HrController {

    private final HrService hrService;

    public record CreateEmployeeRequest(
        Integer branchId,
        @Size(max = 30) String code,
        @NotBlank(message = "Vui lòng nhập họ tên nhân viên") @Size(min = 2, max = 150) String fullName,
        @Size(max = 20) String phone,
        @NotBlank(message = "Vui lòng nhập vị trí") @Size(min = 2, max = 60) String position,
        @NotNull(message = "Vui lòng chọn hình thức tính công") EmployeePayType payType,
        @NotNull(message = "Vui lòng nhập đơn giá công") @DecimalMin("0") BigDecimal baseRate,
        @DecimalMin("1.0") @DecimalMax("5.0") BigDecimal overtimeMultiplier,
        LocalDate hireDate,
        EmployeeStatus status,
        Boolean portalEnabled,
        String initialPassword,
        @Size(max = 500) String notes
    ) {}

    public record UpdateEmployeeRequest(
        Integer branchId,
        @NotBlank(message = "Vui lòng nhập họ tên nhân viên") @Size(min = 2, max = 150) String fullName,
        @Size(max = 20) String phone,
        @NotBlank(message = "Vui lòng nhập vị trí") @Size(min = 2, max = 60) String position,
        @NotNull(message = "Vui lòng chọn hình thức tính công") EmployeePayType payType,
        @NotNull(message = "Vui lòng nhập đơn giá công") @DecimalMin("0") BigDecimal baseRate,
        @DecimalMin("1.0") @DecimalMax("5.0") BigDecimal overtimeMultiplier,
        LocalDate hireDate,
        LocalDate terminatedAt,
        EmployeeStatus status,
        Boolean portalEnabled,
        String initialPassword,
        @Size(max = 500) String notes
    ) {}

    public record ResetEmployeePasswordRequest(
        @NotBlank(message = "Vui lòng nhập mật khẩu mới") String newPassword,
        Boolean portalEnabled
    ) {}

    public record CreateShiftRequest(
        Integer branchId,
        @NotBlank(message = "Vui lòng nhập tên ca làm") @Size(min = 2, max = 80) String name,
        @NotNull(message = "Vui lòng nhập giờ bắt đầu") LocalTime startTime,
        @NotNull(message = "Vui lòng nhập giờ kết thúc") LocalTime endTime,
        @NotNull @DecimalMin("0.5") @DecimalMax("24") BigDecimal standardHours,
        @DecimalMin("0.25") @DecimalMax("3") BigDecimal workUnits
    ) {}

    public record UpdateShiftRequest(
        @NotBlank(message = "Vui lòng nhập tên ca làm") @Size(min = 2, max = 80) String name,
        @NotNull(message = "Vui lòng nhập giờ bắt đầu") LocalTime startTime,
        @NotNull(message = "Vui lòng nhập giờ kết thúc") LocalTime endTime,
        @NotNull @DecimalMin("0.5") @DecimalMax("24") BigDecimal standardHours,
        @DecimalMin("0.25") @DecimalMax("3") BigDecimal workUnits,
        Boolean active
    ) {}

    public record UpsertAttendanceRequest(
        @NotNull Integer employeeId,
        @NotNull Integer shiftId,
        @NotNull LocalDate workDate,
        @NotNull AttendanceStatus status,
        @DecimalMin("0") @DecimalMax("24") BigDecimal workedHours,
        @DecimalMin("0") @DecimalMax("12") BigDecimal overtimeHours,
        @Min(0) @Max(600) Integer lateMinutes,
        @Size(max = 500) String note,
        Boolean refreshRateSnapshot
    ) {}

    public record BulkPresentRequest(
        Integer branchId,
        @NotNull LocalDate workDate,
        @NotNull Integer shiftId
    ) {}

    public record LockPeriodRequest(
        Integer branchId,
        @NotBlank String yearMonth
    ) {}

    public record UnlockPeriodRequest(
        @NotNull Integer branchId,
        @NotBlank String yearMonth,
        @NotBlank(message = "Vui lòng nhập lý do mở khóa") @Size(min = 3, max = 500) String reason
    ) {}

    // ── Employees ──────────────────────────────────────────────────────────────────────────────────────

    @GetMapping("/employees")
    @PreAuthorize(Can.HR_VIEW)
    @Operation(summary = "Danh sách nhân viên", description = "Quản lý chi nhánh: chi nhánh mình; Chủ chuỗi: toàn chuỗi hoặc lọc theo chi nhánh")
    public ResponseEntity<List<HrService.EmployeeView>> listEmployees(
        @CurrentUser Integer staffId,
        @RequestParam(required = false) Integer branchId,
        @RequestParam(required = false) EmployeeStatus status,
        @RequestParam(required = false) String position,
        @RequestParam(required = false) String query
    ) {
        return ResponseEntity.ok(hrService.listEmployees(staffId, branchId, status, position, query));
    }

    @PostMapping("/employees")
    @PreAuthorize(Can.HR_EMPLOYEE_MANAGE)
    @Operation(summary = "Tạo hồ sơ nhân viên", description = "Chủ chuỗi (theo chi nhánh chỉ định) hoặc Quản lý chi nhánh thao tác trong phạm vi được cấp quyền")
    public ResponseEntity<HrService.EmployeeView> createEmployee(
        @CurrentUser Integer staffId,
        @Valid @RequestBody CreateEmployeeRequest req
    ) {
        var created = hrService.createEmployee(staffId, new HrService.CreateEmployeeCommand(
            req.branchId(), req.code(), req.fullName(), req.phone(), req.position(),
            req.payType(), req.baseRate(), req.overtimeMultiplier(), req.hireDate(),
            req.status(), req.portalEnabled(), req.initialPassword(), req.notes()
        ));
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PutMapping("/employees/{employeeId}")
    @PreAuthorize(Can.HR_EMPLOYEE_MANAGE)
    @Operation(summary = "Cập nhật hồ sơ nhân viên")
    public ResponseEntity<HrService.EmployeeView> updateEmployee(
        @CurrentUser Integer staffId,
        @PathVariable Integer employeeId,
        @Valid @RequestBody UpdateEmployeeRequest req
    ) {
        return ResponseEntity.ok(hrService.updateEmployee(staffId, employeeId, new HrService.UpdateEmployeeCommand(
            req.branchId(), req.fullName(), req.phone(), req.position(),
            req.payType(), req.baseRate(), req.overtimeMultiplier(), req.hireDate(),
            req.terminatedAt(), req.status(), req.portalEnabled(), req.initialPassword(), req.notes()
        )));
    }

    @PutMapping("/employees/{employeeId}/portal-password")
    @PreAuthorize(Can.HR_EMPLOYEE_MANAGE)
    @Operation(summary = "Đặt lại mật khẩu cổng tra cứu nhân viên")
    public ResponseEntity<HrService.EmployeeView> resetPortalPassword(
        @CurrentUser Integer staffId,
        @PathVariable Integer employeeId,
        @Valid @RequestBody ResetEmployeePasswordRequest req
    ) {
        return ResponseEntity.ok(hrService.resetPortalPassword(staffId, employeeId, req.newPassword(), req.portalEnabled()));
    }

    @DeleteMapping("/employees/{employeeId}")
    @PreAuthorize(Can.HR_EMPLOYEE_MANAGE)
    @Operation(summary = "Xóa hồ sơ nhân viên", description = "Chỉ xóa vĩnh viễn khi nhân viên chưa có dữ liệu chấm công; nếu đã có chấm công sẽ trả 409 để bảo toàn bảng lương")
    public ResponseEntity<Void> deleteEmployee(@CurrentUser Integer staffId, @PathVariable Integer employeeId) {
        hrService.deleteEmployee(staffId, employeeId);
        return ResponseEntity.noContent().build();
    }

    // ── Work Shifts ────────────────────────────────────────────────────────────────────────────────────

    @GetMapping("/shifts")
    @PreAuthorize(Can.HR_VIEW)
    @Operation(summary = "Danh sách ca làm mẫu")
    public ResponseEntity<List<HrService.WorkShiftView>> listShifts(
        @CurrentUser Integer staffId,
        @RequestParam(required = false) Integer branchId
    ) {
        return ResponseEntity.ok(hrService.listShifts(staffId, branchId));
    }

    @PostMapping("/shifts")
    @PreAuthorize(Can.HR_MANAGE)
    @Operation(summary = "Tạo ca làm mẫu cho chi nhánh")
    public ResponseEntity<HrService.WorkShiftView> createShift(
        @CurrentUser Integer staffId,
        @Valid @RequestBody CreateShiftRequest req
    ) {
        var created = hrService.createShift(staffId, new HrService.CreateShiftCommand(
            req.branchId(), req.name(), req.startTime(), req.endTime(), req.standardHours(), req.workUnits()
        ));
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PutMapping("/shifts/{shiftId}")
    @PreAuthorize(Can.HR_MANAGE)
    @Operation(summary = "Cập nhật / tạm ngưng ca làm mẫu")
    public ResponseEntity<HrService.WorkShiftView> updateShift(
        @CurrentUser Integer staffId,
        @PathVariable Integer shiftId,
        @Valid @RequestBody UpdateShiftRequest req
    ) {
        return ResponseEntity.ok(hrService.updateShift(staffId, shiftId, new HrService.UpdateShiftCommand(
            req.name(), req.startTime(), req.endTime(), req.standardHours(), req.workUnits(), req.active()
        )));
    }

    // ── Daily Attendance ───────────────────────────────────────────────────────────────────────────────

    @GetMapping("/attendance")
    @PreAuthorize(Can.HR_VIEW)
    @Operation(summary = "Bảng điểm danh theo ngày của chi nhánh")
    public ResponseEntity<HrService.DailyAttendanceBoard> getDailyAttendance(
        @CurrentUser Integer staffId,
        @RequestParam(required = false) Integer branchId,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date
    ) {
        return ResponseEntity.ok(hrService.getDailyAttendance(staffId, branchId, date));
    }

    @PutMapping("/attendance")
    @PreAuthorize(Can.HR_MANAGE)
    @Operation(summary = "Ghi nhận / cập nhật điểm danh theo nhân viên, ngày, ca")
    public ResponseEntity<HrService.AttendanceRecordView> upsertAttendance(
        @CurrentUser Integer staffId,
        @Valid @RequestBody UpsertAttendanceRequest req
    ) {
        return ResponseEntity.ok(hrService.upsertAttendance(staffId, new HrService.UpsertAttendanceCommand(
            req.employeeId(), req.shiftId(), req.workDate(), req.status(),
            req.workedHours(), req.overtimeHours(), req.lateMinutes(), req.note(), req.refreshRateSnapshot()
        )));
    }

    @PostMapping("/attendance/bulk-present")
    @PreAuthorize(Can.HR_MANAGE)
    @Operation(summary = "Đánh dấu đủ công hàng loạt cho nhân viên chưa chấm trong ca")
    public ResponseEntity<HrService.BulkAttendanceResult> markBulkPresent(
        @CurrentUser Integer staffId,
        @Valid @RequestBody BulkPresentRequest req
    ) {
        return ResponseEntity.ok(hrService.markBulkPresent(staffId, req.branchId(), req.workDate(), req.shiftId()));
    }

    @DeleteMapping("/attendance/{recordId}")
    @PreAuthorize(Can.HR_MANAGE)
    @Operation(summary = "Xóa dòng điểm danh trong kỳ công chưa chốt")
    public ResponseEntity<Void> deleteAttendance(
        @CurrentUser Integer staffId,
        @PathVariable Integer recordId
    ) {
        hrService.deleteAttendance(staffId, recordId);
        return ResponseEntity.noContent().build();
    }

    // ── Monthly Timesheet & Period Lock/Unlock ─────────────────────────────────────────────────────────

    @GetMapping("/timesheet")
    @PreAuthorize(Can.HR_VIEW)
    @Operation(summary = "Bảng tổng hợp công và ước tính lương theo tháng")
    public ResponseEntity<HrService.MonthlyTimesheetReport> getMonthlyTimesheet(
        @CurrentUser Integer staffId,
        @RequestParam(required = false) Integer branchId,
        @RequestParam(required = false) String yearMonth
    ) {
        return ResponseEntity.ok(hrService.getMonthlyTimesheet(staffId, branchId, yearMonth));
    }

    @GetMapping("/timesheet/employee/{employeeId}")
    @PreAuthorize(Can.HR_VIEW)
    @Operation(summary = "Chi tiết công từng ngày trong tháng của một nhân viên")
    public ResponseEntity<HrService.EmployeeMonthlyDetail> getEmployeeMonthlyDetail(
        @CurrentUser Integer staffId,
        @PathVariable Integer employeeId,
        @RequestParam(required = false) String yearMonth
    ) {
        return ResponseEntity.ok(hrService.getEmployeeMonthlyDetail(staffId, employeeId, yearMonth));
    }

    @PostMapping("/periods/lock")
    @PreAuthorize(Can.HR_MANAGE)
    @Operation(summary = "Chốt kỳ công tháng của chi nhánh")
    public ResponseEntity<HrService.PeriodView> lockPeriod(
        @CurrentUser Integer staffId,
        @Valid @RequestBody LockPeriodRequest req
    ) {
        return ResponseEntity.ok(hrService.lockPeriod(staffId, req.branchId(), req.yearMonth()));
    }

    @PostMapping("/periods/unlock")
    @PreAuthorize(Can.HR_PERIOD_UNLOCK)
    @Operation(summary = "Mở khóa kỳ công đã chốt (chỉ Chủ chuỗi, bắt buộc lý do)")
    public ResponseEntity<HrService.PeriodView> unlockPeriod(
        @CurrentUser Integer staffId,
        @Valid @RequestBody UnlockPeriodRequest req
    ) {
        return ResponseEntity.ok(hrService.unlockPeriod(staffId, req.branchId(), req.yearMonth(), req.reason()));
    }
}
