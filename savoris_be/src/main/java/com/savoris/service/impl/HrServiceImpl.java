package com.savoris.service.impl;

import com.savoris.constant.*;
import com.savoris.entity.*;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.*;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.PasswordPolicy;
import com.savoris.security.Permission;
import com.savoris.service.AuditLogger;
import com.savoris.service.HrService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.YearMonth;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class HrServiceImpl implements HrService {

    private static final BigDecimal DEFAULT_OT_MULTIPLIER = new BigDecimal("1.50");
    private static final BigDecimal MAX_OT_MULTIPLIER = new BigDecimal("5.00");
    private static final BigDecimal MAX_STANDARD_HOURS = new BigDecimal("24.00");
    private static final BigDecimal MAX_WORK_UNITS = new BigDecimal("3.00");
    private static final int RETROACTIVE_AUDIT_DAYS = 3;

    private final HrEmployeeRepository employeeRepository;
    private final HrWorkShiftRepository workShiftRepository;
    private final HrAttendanceRecordRepository attendanceRecordRepository;
    private final HrAttendancePeriodRepository periodRepository;
    private final BranchRepository branchRepository;
    private final StaffRepository staffRepository;
    private final BranchAccessGuard branchAccessGuard;
    private final PasswordEncoder passwordEncoder;
    private final PasswordPolicy passwordPolicy;
    private final AuditLogger auditLogger;

    // ── Employees ──────────────────────────────────────────────────────────────────────────────────────

    @Override
    @Transactional(readOnly = true)
    public List<EmployeeView> listEmployees(
        Integer staffId,
        Integer requestedBranchId,
        EmployeeStatus status,
        String position,
        String query
    ) {
        Integer scopedBranchId = branchAccessGuard.scope(staffId, requestedBranchId, Permission.HR_VIEW);
        List<HrEmployeeEntity> rows = scopedBranchId != null
            ? employeeRepository.findByBranchIdOrderByStatusAscCodeAsc(scopedBranchId)
            : employeeRepository.findAllByOrderByBranchIdAscStatusAscCodeAsc();
        String posFilter = position != null && !position.isBlank() ? position.trim() : null;
        String q = query != null && !query.isBlank() ? query.trim().toLowerCase(Locale.ROOT) : null;
        Map<Integer, BranchEntity> branches = loadBranchMap();
        return rows.stream()
            .filter(e -> status == null || e.getStatus() == status)
            .filter(e -> posFilter == null || (e.getPosition() != null && e.getPosition().trim().equalsIgnoreCase(posFilter)))
            .filter(e -> q == null
                || (e.getCode() != null && e.getCode().toLowerCase(Locale.ROOT).contains(q))
                || (e.getFullName() != null && e.getFullName().toLowerCase(Locale.ROOT).contains(q))
                || (e.getPhone() != null && e.getPhone().toLowerCase(Locale.ROOT).contains(q))
                || (e.getPosition() != null && e.getPosition().toLowerCase(Locale.ROOT).contains(q)))
            .map(e -> toEmployeeView(e, branches.get(e.getBranchId())))
            .toList();
    }

    @Override
    @Transactional
    public EmployeeView createEmployee(Integer staffId, CreateEmployeeCommand command) {
        Integer branchId = resolveEmployeeManageBranch(staffId, command.branchId());
        BranchEntity branch = findBranch(branchId);

        String code = normalizeOrGenerateEmployeeCode(command.code(), branch);
        if (employeeRepository.existsByCodeIgnoreCase(code)) {
            throw new AppException(ErrorCode.DUPLICATE_CODE, "Mã nhân viên đã tồn tại: " + code);
        }
        String fullName = requireNonBlank(command.fullName(), "Vui lòng nhập họ tên nhân viên", 2, 150);
        String position = requireNonBlank(command.position(), "Vui lòng nhập vị trí / bộ phận", 2, 60);
        String phone = PhoneNumbers.normalizeOptional(command.phone());
        if (phone != null && employeeRepository.existsByPhone(phone)) {
            throw new AppException(ErrorCode.CONFLICT, "Số điện thoại đã được gắn với nhân viên khác");
        }
        if (command.payType() == null) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Vui lòng chọn hình thức tính công");
        }
        BigDecimal baseRate = validateRate(command.baseRate());
        BigDecimal otMult = validateOtMultiplier(command.overtimeMultiplier());
        LocalDate hireDate = command.hireDate() != null ? command.hireDate() : LocalDate.now();
        EmployeeStatus status = command.status() != null ? command.status() : EmployeeStatus.ACTIVE;
        LocalDate terminatedAt = status == EmployeeStatus.TERMINATED ? LocalDate.now() : null;
        if (terminatedAt != null && terminatedAt.isBefore(hireDate)) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Ngày nghỉ việc không được trước ngày vào làm");
        }

        boolean portalEnabled = Boolean.TRUE.equals(command.portalEnabled());
        String encodedPassword = null;
        boolean mustChangePassword = false;
        if (command.initialPassword() != null && !command.initialPassword().isBlank()) {
            validateEmployeePassword(command.initialPassword(), code, phone);
            encodedPassword = passwordEncoder.encode(command.initialPassword());
            mustChangePassword = true;
        } else if (portalEnabled) {
            throw new AppException(ErrorCode.VALIDATION_ERROR,
                "Vui lòng nhập mật khẩu ban đầu khi bật cổng tra cứu cho nhân viên");
        }

        HrEmployeeEntity saved = employeeRepository.save(HrEmployeeEntity.builder()
            .branchId(branchId)
            .code(code)
            .fullName(fullName)
            .phone(phone)
            .position(position)
            .payType(command.payType())
            .baseRate(baseRate)
            .overtimeMultiplier(otMult)
            .hireDate(hireDate)
            .terminatedAt(terminatedAt)
            .status(status)
            .portalEnabled(portalEnabled)
            .passwordHash(encodedPassword)
            .mustChangePassword(mustChangePassword)
            .notes(trimToNull(command.notes(), 500))
            .build());

        auditLogger.log(staffId, branchId, "HR_EMPLOYEE_CREATED", "HR_EMPLOYEE", saved.getId(),
            null, auditLogger.json(employeeAuditSnapshot(saved)));
        return toEmployeeView(saved, branch);
    }

    @Override
    @Transactional
    public EmployeeView updateEmployee(Integer staffId, Integer employeeId, UpdateEmployeeCommand command) {
        HrEmployeeEntity emp = findEmployee(employeeId);
        branchAccessGuard.checkAny(staffId, emp.getBranchId(), Permission.HR_MANAGE, Permission.STAFF_MANAGE);
        if (command.branchId() != null && !command.branchId().equals(emp.getBranchId())) {
            throw new AppException(ErrorCode.INVALID_REQUEST,
                "Không hỗ trợ chuyển chi nhánh trực tiếp; vui lòng chốt công tại chi nhánh cũ và tạo hồ sơ mới");
        }

        Map<String, Object> before = employeeAuditSnapshot(emp);

        String fullName = requireNonBlank(command.fullName(), "Vui lòng nhập họ tên nhân viên", 2, 150);
        String position = requireNonBlank(command.position(), "Vui lòng nhập vị trí / bộ phận", 2, 60);
        String phone = PhoneNumbers.normalizeOptional(command.phone());
        if (phone != null && employeeRepository.existsByPhoneAndIdNot(phone, emp.getId())) {
            throw new AppException(ErrorCode.CONFLICT, "Số điện thoại đã được gắn với nhân viên khác");
        }
        if (command.payType() == null) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Vui lòng chọn hình thức tính công");
        }
        BigDecimal baseRate = validateRate(command.baseRate());
        BigDecimal otMult = validateOtMultiplier(command.overtimeMultiplier());
        LocalDate hireDate = command.hireDate() != null ? command.hireDate() : emp.getHireDate();
        EmployeeStatus status = command.status() != null ? command.status() : emp.getStatus();
        LocalDate terminatedAt;
        if (status == EmployeeStatus.TERMINATED) {
            terminatedAt = command.terminatedAt() != null
                ? command.terminatedAt()
                : (emp.getTerminatedAt() != null ? emp.getTerminatedAt() : LocalDate.now());
            if (terminatedAt.isBefore(hireDate)) {
                throw new AppException(ErrorCode.VALIDATION_ERROR, "Ngày nghỉ việc không được trước ngày vào làm");
            }
        } else {
            terminatedAt = null;
        }
        attendanceRecordRepository.findFirstByEmployeeIdOrderByWorkDateAsc(emp.getId()).ifPresent(earliest -> {
            if (hireDate.isAfter(earliest.getWorkDate())) {
                throw new AppException(ErrorCode.VALIDATION_ERROR,
                    "Ngày vào làm (" + hireDate + ") không được sau ngày đã có dữ liệu chấm công (" + earliest.getWorkDate() + ")");
            }
        });
        if (terminatedAt != null) {
            attendanceRecordRepository.findFirstByEmployeeIdOrderByWorkDateDesc(emp.getId()).ifPresent(latest -> {
                if (terminatedAt.isBefore(latest.getWorkDate())) {
                    throw new AppException(ErrorCode.VALIDATION_ERROR,
                        "Ngày nghỉ việc (" + terminatedAt + ") không được trước ngày đã có dữ liệu chấm công (" + latest.getWorkDate() + ")");
                }
            });
        }

        if (command.initialPassword() != null && !command.initialPassword().isBlank()) {
            validateEmployeePassword(command.initialPassword(), emp.getCode(), phone);
            emp.setPasswordHash(passwordEncoder.encode(command.initialPassword()));
            emp.setMustChangePassword(true);
        }

        boolean portalEnabled = command.portalEnabled() != null
            ? command.portalEnabled()
            : (status == EmployeeStatus.TERMINATED ? false : emp.isPortalEnabled());
        if (portalEnabled && emp.getPasswordHash() == null) {
            throw new AppException(ErrorCode.INVALID_REQUEST,
                "Cần đặt mật khẩu trước khi bật cổng tra cứu bảng công cho nhân viên");
        }

        emp.setFullName(fullName);
        emp.setPhone(phone);
        emp.setPosition(position);
        emp.setPayType(command.payType());
        emp.setBaseRate(baseRate);
        emp.setOvertimeMultiplier(otMult);
        emp.setHireDate(hireDate);
        emp.setTerminatedAt(terminatedAt);
        emp.setStatus(status);
        emp.setPortalEnabled(portalEnabled);
        emp.setNotes(trimToNull(command.notes(), 500));

        HrEmployeeEntity saved = employeeRepository.save(emp);
        auditLogger.log(staffId, emp.getBranchId(), "HR_EMPLOYEE_UPDATED", "HR_EMPLOYEE", saved.getId(),
            auditLogger.json(before), auditLogger.json(employeeAuditSnapshot(saved)));
        return toEmployeeView(saved, findBranch(saved.getBranchId()));
    }

    @Override
    @Transactional
    public EmployeeView resetPortalPassword(Integer staffId, Integer employeeId, String newPassword, Boolean portalEnabled) {
        HrEmployeeEntity emp = findEmployee(employeeId);
        branchAccessGuard.checkAny(staffId, emp.getBranchId(), Permission.HR_MANAGE, Permission.STAFF_MANAGE);

        validateEmployeePassword(newPassword, emp.getCode(), emp.getPhone());
        emp.setPasswordHash(passwordEncoder.encode(newPassword));
        emp.setMustChangePassword(true);
        emp.setPortalEnabled(portalEnabled != null ? portalEnabled : true);
        HrEmployeeEntity saved = employeeRepository.save(emp);

        auditLogger.log(staffId, emp.getBranchId(), "HR_EMPLOYEE_PASSWORD_RESET", "HR_EMPLOYEE", saved.getId(),
            null, auditLogger.json(Map.of("code", saved.getCode(), "portalEnabled", saved.isPortalEnabled())));
        return toEmployeeView(saved, findBranch(saved.getBranchId()));
    }

    @Override
    @Transactional
    public void deleteEmployee(Integer staffId, Integer employeeId) {
        HrEmployeeEntity emp = findEmployee(employeeId);
        branchAccessGuard.checkAny(staffId, emp.getBranchId(), Permission.HR_MANAGE, Permission.STAFF_MANAGE);

        long count = attendanceRecordRepository.countByEmployeeId(employeeId);
        if (count > 0) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "Nhân viên " + emp.getFullName() + " đã có " + count + " bản ghi chấm công nên không thể xóa vĩnh viễn để bảo toàn lịch sử bảng lương. Vui lòng chuyển sang 'Đã nghỉ việc' và tắt cổng tra cứu.");
        }

        Map<String, Object> before = employeeAuditSnapshot(emp);
        employeeRepository.delete(emp);
        auditLogger.log(staffId, emp.getBranchId(), "HR_EMPLOYEE_DELETED", "HR_EMPLOYEE", employeeId,
            auditLogger.json(before), null);
    }

    // ── Work Shifts ────────────────────────────────────────────────────────────────────────────────────

    @Override
    @Transactional(readOnly = true)
    public List<WorkShiftView> listShifts(Integer staffId, Integer requestedBranchId) {
        Integer scopedBranchId = branchAccessGuard.scope(staffId, requestedBranchId, Permission.HR_VIEW);
        List<HrWorkShiftEntity> rows = scopedBranchId != null
            ? workShiftRepository.findByBranchIdOrderByActiveDescStartTimeAscIdAsc(scopedBranchId)
            : workShiftRepository.findAllByOrderByBranchIdAscActiveDescStartTimeAscIdAsc();
        Map<Integer, BranchEntity> branches = loadBranchMap();
        return rows.stream().map(s -> toShiftView(s, branches.get(s.getBranchId()))).toList();
    }

    @Override
    @Transactional
    public WorkShiftView createShift(Integer staffId, CreateShiftCommand command) {
        Integer branchId = resolveManageBranch(staffId, command.branchId());
        BranchEntity branch = findBranch(branchId);

        String name = requireNonBlank(command.name(), "Vui lòng nhập tên ca làm", 2, 80);
        if (workShiftRepository.existsByBranchIdAndNameIgnoreCase(branchId, name)) {
            throw new AppException(ErrorCode.DUPLICATE_CODE, "Chi nhánh đã có ca làm tên \"" + name + "\"");
        }
        BigDecimal workUnits = command.workUnits() != null ? command.workUnits() : BigDecimal.ONE;
        validateShiftWindow(command.startTime(), command.endTime(), command.standardHours(), workUnits);

        HrWorkShiftEntity saved = workShiftRepository.save(HrWorkShiftEntity.builder()
            .branchId(branchId)
            .name(name)
            .startTime(command.startTime())
            .endTime(command.endTime())
            .standardHours(command.standardHours().setScale(2, RoundingMode.HALF_UP))
            .workUnits(workUnits.setScale(2, RoundingMode.HALF_UP))
            .active(true)
            .build());

        auditLogger.log(staffId, branchId, "HR_SHIFT_CREATED", "HR_WORK_SHIFT", saved.getId(),
            null, auditLogger.json(shiftAuditSnapshot(saved)));
        return toShiftView(saved, branch);
    }

    @Override
    @Transactional
    public WorkShiftView updateShift(Integer staffId, Integer shiftId, UpdateShiftCommand command) {
        HrWorkShiftEntity shift = findShift(shiftId);
        branchAccessGuard.check(staffId, shift.getBranchId(), Permission.HR_MANAGE);

        Map<String, Object> before = shiftAuditSnapshot(shift);
        String name = requireNonBlank(command.name(), "Vui lòng nhập tên ca làm", 2, 80);
        if (workShiftRepository.existsByBranchIdAndNameIgnoreCaseAndIdNot(shift.getBranchId(), name, shiftId)) {
            throw new AppException(ErrorCode.DUPLICATE_CODE, "Chi nhánh đã có ca làm tên \"" + name + "\"");
        }
        BigDecimal workUnits = command.workUnits() != null ? command.workUnits() : shift.getWorkUnits();
        validateShiftWindow(command.startTime(), command.endTime(), command.standardHours(), workUnits);

        shift.setName(name);
        shift.setStartTime(command.startTime());
        shift.setEndTime(command.endTime());
        shift.setStandardHours(command.standardHours().setScale(2, RoundingMode.HALF_UP));
        shift.setWorkUnits(workUnits.setScale(2, RoundingMode.HALF_UP));
        if (command.active() != null) {
            shift.setActive(command.active());
        }

        HrWorkShiftEntity saved = workShiftRepository.save(shift);
        auditLogger.log(staffId, shift.getBranchId(), "HR_SHIFT_UPDATED", "HR_WORK_SHIFT", saved.getId(),
            auditLogger.json(before), auditLogger.json(shiftAuditSnapshot(saved)));
        return toShiftView(saved, findBranch(saved.getBranchId()));
    }

    // ── Daily Attendance ───────────────────────────────────────────────────────────────────────────────

    @Override
    @Transactional(readOnly = true)
    public DailyAttendanceBoard getDailyAttendance(Integer staffId, Integer requestedBranchId, LocalDate date) {
        Integer branchId = branchAccessGuard.scope(staffId, requestedBranchId, Permission.HR_VIEW);
        if (branchId == null) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Vui lòng chọn một chi nhánh cụ thể để xem bảng điểm danh ngày");
        }
        LocalDate targetDate = date != null ? date : LocalDate.now();
        String yearMonth = YearMonth.from(targetDate).toString();
        BranchEntity branch = findBranch(branchId);

        List<HrWorkShiftEntity> shifts = workShiftRepository.findByBranchIdOrderByActiveDescStartTimeAscIdAsc(branchId);
        List<HrEmployeeEntity> allBranchEmployees = employeeRepository.findByBranchIdOrderByStatusAscCodeAsc(branchId);
        List<HrAttendanceRecordEntity> records =
            attendanceRecordRepository.findByBranchIdAndWorkDateOrderByShiftIdAscEmployeeIdAsc(branchId, targetDate);

        Set<Integer> recordedEmployeeIds = records.stream()
            .map(HrAttendanceRecordEntity::getEmployeeId)
            .collect(Collectors.toSet());

        List<EmployeeView> visibleEmployees = allBranchEmployees.stream()
            .filter(e -> recordedEmployeeIds.contains(e.getId()) || isEligibleForDailyBoard(e, targetDate))
            .map(e -> toEmployeeView(e, branch))
            .toList();

        Map<Integer, HrEmployeeEntity> empMap = allBranchEmployees.stream()
            .collect(Collectors.toMap(HrEmployeeEntity::getId, Function.identity()));
        Map<Integer, String> staffNames = loadStaffNames();

        List<AttendanceRecordView> recordViews = records.stream()
            .map(r -> toAttendanceRecordView(r, empMap.get(r.getEmployeeId()), staffNames))
            .toList();

        PeriodView period = buildPeriodView(
            branch, yearMonth, periodRepository.findByBranchIdAndYearMonth(branchId, yearMonth).orElse(null), staffNames);

        return new DailyAttendanceBoard(
            targetDate,
            yearMonth,
            branch.getId(),
            branch.getCode(),
            branch.getName(),
            period,
            shifts.stream().map(s -> toShiftView(s, branch)).toList(),
            visibleEmployees,
            recordViews
        );
    }

    @Override
    @Transactional
    public AttendanceRecordView upsertAttendance(Integer staffId, UpsertAttendanceCommand command) {
        if (command.employeeId() == null || command.shiftId() == null || command.workDate() == null || command.status() == null) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Thiếu thông tin điểm danh bắt buộc");
        }
        HrEmployeeEntity emp = findEmployee(command.employeeId());
        Integer branchId = emp.getBranchId();
        branchAccessGuard.check(staffId, branchId, Permission.HR_MANAGE);
        HrWorkShiftEntity shift = findShift(command.shiftId());
        if (!Objects.equals(branchId, shift.getBranchId())) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Ca làm và nhân viên không thuộc cùng chi nhánh");
        }

        LocalDate workDate = command.workDate();
        validateWorkDateNotFuture(workDate);
        HrPayrollHelper.validateEmployeeEligibleOnDate(emp, workDate);
        requireOpenPeriod(branchId, YearMonth.from(workDate));

        HrAttendanceRecordEntity existing = attendanceRecordRepository
            .findByEmployeeIdAndWorkDateAndShiftId(emp.getId(), workDate, shift.getId())
            .orElse(null);

        boolean isNew = existing == null;
        if (isNew && !shift.isActive()) {
            throw new AppException(ErrorCode.INVALID_STATE, "Ca làm \"" + shift.getName() + "\" đã ngưng sử dụng");
        }

        boolean refreshSnapshot = !isNew && Boolean.TRUE.equals(command.refreshRateSnapshot());
        boolean useCurrent = isNew || refreshSnapshot;

        Map<String, Object> before = existing != null ? attendanceAuditSnapshot(existing) : null;

        BigDecimal shiftHours = useCurrent ? shift.getStandardHours() : existing.getShiftStandardHoursSnapshot();
        BigDecimal shiftBaseUnits = useCurrent ? shift.getWorkUnits() : existing.getShiftWorkUnitsSnapshot();
        EmployeePayType payTypeSnap = useCurrent ? emp.getPayType() : existing.getPayTypeSnapshot();
        BigDecimal rateSnap = useCurrent ? emp.getBaseRate() : existing.getRateSnapshot();
        BigDecimal otMultSnap = useCurrent ? emp.getOvertimeMultiplier() : existing.getOvertimeMultiplierSnapshot();
        String shiftNameSnap = useCurrent ? shift.getName() : existing.getShiftNameSnapshot();

        NormalizedMetrics metrics = normalizeAttendanceMetrics(command, payTypeSnap, shiftHours, shiftBaseUnits);
        HrPayrollHelper.PayBreakdown pay = HrPayrollHelper.calculatePay(
            payTypeSnap, rateSnap, otMultSnap, shiftHours, shiftBaseUnits,
            metrics.workUnits(), metrics.workedHours(), metrics.overtimeHours());

        HrAttendanceRecordEntity entity = isNew ? HrAttendanceRecordEntity.builder()
            .branchId(branchId)
            .employeeId(emp.getId())
            .shiftId(shift.getId())
            .workDate(workDate)
            .shiftNameSnapshot(shiftNameSnap)
            .shiftStandardHoursSnapshot(shiftHours)
            .shiftWorkUnitsSnapshot(shiftBaseUnits)
            .payTypeSnapshot(payTypeSnap)
            .rateSnapshot(rateSnap)
            .overtimeMultiplierSnapshot(otMultSnap)
            .build() : existing;

        if (refreshSnapshot) {
            entity.setShiftNameSnapshot(shiftNameSnap);
            entity.setShiftStandardHoursSnapshot(shiftHours);
            entity.setShiftWorkUnitsSnapshot(shiftBaseUnits);
            entity.setPayTypeSnapshot(payTypeSnap);
            entity.setRateSnapshot(rateSnap);
            entity.setOvertimeMultiplierSnapshot(otMultSnap);
        }

        entity.setStatus(command.status());
        entity.setWorkUnits(metrics.workUnits());
        entity.setWorkedHours(metrics.workedHours());
        entity.setOvertimeHours(metrics.overtimeHours());
        entity.setLateMinutes(metrics.lateMinutes());
        entity.setRegularPayAmount(pay.regularPay());
        entity.setOvertimePayAmount(pay.overtimePay());
        entity.setTotalPayAmount(pay.totalPay());
        entity.setNote(trimToNull(command.note(), 500));
        entity.setMarkedByStaffId(staffId);

        HrAttendanceRecordEntity saved = attendanceRecordRepository.save(entity);

        if (workDate.isBefore(LocalDate.now().minusDays(RETROACTIVE_AUDIT_DAYS))) {
            auditLogger.log(staffId, branchId, "HR_ATTENDANCE_RETROACTIVE_EDIT", "HR_ATTENDANCE", saved.getId(),
                auditLogger.json(before), auditLogger.json(attendanceAuditSnapshot(saved)),
                "Điểm danh / sửa công ngày " + workDate + " (" + emp.getCode() + ")");
        } else if (refreshSnapshot) {
            auditLogger.log(staffId, branchId, "HR_ATTENDANCE_RATE_REFRESHED", "HR_ATTENDANCE", saved.getId(),
                auditLogger.json(before), auditLogger.json(attendanceAuditSnapshot(saved)),
                "Cập nhật lại đơn giá công ngày " + workDate + " (" + emp.getCode() + ")");
        }

        return toAttendanceRecordView(saved, emp, loadStaffNames());
    }

    @Override
    @Transactional
    public BulkAttendanceResult markBulkPresent(Integer staffId, Integer requestedBranchId, LocalDate workDate, Integer shiftId) {
        if (workDate == null || shiftId == null) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Vui lòng chọn ngày và ca làm");
        }
        HrWorkShiftEntity shift = findShift(shiftId);
        Integer branchId = resolveManageBranch(staffId, requestedBranchId);

        if (!Objects.equals(shift.getBranchId(), branchId)) {
            throw new AppException(ErrorCode.FORBIDDEN, "Ca làm không thuộc chi nhánh bạn quản lý");
        }
        if (!shift.isActive()) {
            throw new AppException(ErrorCode.INVALID_STATE, "Ca làm đã ngưng sử dụng");
        }
        validateWorkDateNotFuture(workDate);
        requireOpenPeriod(branchId, YearMonth.from(workDate));

        List<HrEmployeeEntity> employees = employeeRepository.findByBranchIdOrderByStatusAscCodeAsc(branchId);
        Set<Integer> alreadyMarked = attendanceRecordRepository
            .findByBranchIdAndWorkDateOrderByShiftIdAscEmployeeIdAsc(branchId, workDate)
            .stream()
            .filter(r -> Objects.equals(r.getShiftId(), shiftId))
            .map(HrAttendanceRecordEntity::getEmployeeId)
            .collect(Collectors.toSet());

        List<HrAttendanceRecordEntity> toSave = new ArrayList<>();
        int skipped = 0;
        for (HrEmployeeEntity emp : employees) {
            if (emp.getStatus() != EmployeeStatus.ACTIVE) {
                continue;
            }
            if (workDate.isBefore(emp.getHireDate())
                || (emp.getTerminatedAt() != null && workDate.isAfter(emp.getTerminatedAt()))) {
                continue;
            }
            if (alreadyMarked.contains(emp.getId())) {
                skipped++;
                continue;
            }
            HrPayrollHelper.PayBreakdown pay = HrPayrollHelper.calculatePay(
                emp.getPayType(), emp.getBaseRate(), emp.getOvertimeMultiplier(),
                shift.getStandardHours(), shift.getWorkUnits(), shift.getWorkUnits(), shift.getStandardHours(), BigDecimal.ZERO);

            toSave.add(HrAttendanceRecordEntity.builder()
                .branchId(branchId)
                .employeeId(emp.getId())
                .shiftId(shift.getId())
                .workDate(workDate)
                .status(AttendanceStatus.PRESENT)
                .workUnits(shift.getWorkUnits())
                .workedHours(shift.getStandardHours())
                .overtimeHours(BigDecimal.ZERO)
                .lateMinutes(0)
                .shiftNameSnapshot(shift.getName())
                .shiftStandardHoursSnapshot(shift.getStandardHours())
                .shiftWorkUnitsSnapshot(shift.getWorkUnits())
                .payTypeSnapshot(emp.getPayType())
                .rateSnapshot(emp.getBaseRate())
                .overtimeMultiplierSnapshot(emp.getOvertimeMultiplier())
                .regularPayAmount(pay.regularPay())
                .overtimePayAmount(pay.overtimePay())
                .totalPayAmount(pay.totalPay())
                .markedByStaffId(staffId)
                .build());
        }

        List<HrAttendanceRecordEntity> saved = attendanceRecordRepository.saveAll(toSave);
        if (!saved.isEmpty() && workDate.isBefore(LocalDate.now().minusDays(RETROACTIVE_AUDIT_DAYS))) {
            auditLogger.log(staffId, branchId, "HR_ATTENDANCE_RETROACTIVE_EDIT", "HR_WORK_SHIFT", shiftId,
                null, auditLogger.json(Map.of("workDate", workDate.toString(), "createdCount", saved.size())));
        }

        Map<Integer, HrEmployeeEntity> empMap = employees.stream()
            .collect(Collectors.toMap(HrEmployeeEntity::getId, Function.identity()));
        Map<Integer, String> staffNames = loadStaffNames();
        List<AttendanceRecordView> views = saved.stream()
            .map(r -> toAttendanceRecordView(r, empMap.get(r.getEmployeeId()), staffNames))
            .toList();
        return new BulkAttendanceResult(saved.size(), skipped, views);
    }

    @Override
    @Transactional
    public void deleteAttendance(Integer staffId, Integer recordId) {
        HrAttendanceRecordEntity rec = attendanceRecordRepository.findById(recordId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy bản ghi chấm công #" + recordId));
        branchAccessGuard.check(staffId, rec.getBranchId(), Permission.HR_MANAGE);
        requireOpenPeriod(rec.getBranchId(), YearMonth.from(rec.getWorkDate()));

        Map<String, Object> old = attendanceAuditSnapshot(rec);
        attendanceRecordRepository.delete(rec);
        auditLogger.log(staffId, rec.getBranchId(), "HR_ATTENDANCE_DELETED", "HR_ATTENDANCE", rec.getId(),
            auditLogger.json(old), null);
    }

    // ── Monthly Timesheet & Period Lock/Unlock ─────────────────────────────────────────────────────────

    @Override
    @Transactional(readOnly = true)
    public MonthlyTimesheetReport getMonthlyTimesheet(Integer staffId, Integer requestedBranchId, String rawYearMonth) {
        Integer scopedBranchId = branchAccessGuard.scope(staffId, requestedBranchId, Permission.HR_VIEW);
        YearMonth ym = HrPayrollHelper.parseYearMonthOrCurrent(rawYearMonth);
        String ymStr = ym.toString();
        LocalDate monthStart = ym.atDay(1);
        LocalDate monthEnd = ym.atEndOfMonth();

        Map<Integer, BranchEntity> branches = loadBranchMap();
        Map<Integer, String> staffNames = loadStaffNames();

        List<HrEmployeeEntity> employees = scopedBranchId != null
            ? employeeRepository.findByBranchIdOrderByStatusAscCodeAsc(scopedBranchId)
            : employeeRepository.findAllByOrderByBranchIdAscStatusAscCodeAsc();

        List<HrAttendanceRecordEntity> records = scopedBranchId != null
            ? attendanceRecordRepository.findByBranchIdAndWorkDateBetweenOrderByWorkDateAscShiftIdAscEmployeeIdAsc(
                scopedBranchId, monthStart, monthEnd)
            : attendanceRecordRepository.findByWorkDateBetweenOrderByBranchIdAscWorkDateAscShiftIdAscEmployeeIdAsc(
                monthStart, monthEnd);

        Map<Integer, List<HrAttendanceRecordEntity>> byEmployee = records.stream()
            .collect(Collectors.groupingBy(HrAttendanceRecordEntity::getEmployeeId));

        List<TimesheetEmployeeRow> rows = new ArrayList<>();
        for (HrEmployeeEntity emp : employees) {
            List<HrAttendanceRecordEntity> empRecords = byEmployee.getOrDefault(emp.getId(), List.of());
            boolean employedInMonth = !emp.getHireDate().isAfter(monthEnd)
                && (emp.getTerminatedAt() == null || !emp.getTerminatedAt().isBefore(monthStart));
            if (!employedInMonth && empRecords.isEmpty()) {
                continue;
            }
            rows.add(aggregateEmployeeRow(emp, branches.get(emp.getBranchId()), empRecords));
        }

        List<HrAttendancePeriodEntity> existingPeriods = scopedBranchId != null
            ? periodRepository.findByBranchIdAndYearMonth(scopedBranchId, ymStr).map(List::of).orElse(List.of())
            : periodRepository.findByYearMonthOrderByBranchIdAsc(ymStr);
        Map<Integer, HrAttendancePeriodEntity> periodByBranch = existingPeriods.stream()
            .collect(Collectors.toMap(HrAttendancePeriodEntity::getBranchId, Function.identity(), (a, b) -> a));

        List<BranchEntity> targetBranches = scopedBranchId != null
            ? List.of(findBranch(scopedBranchId))
            : branches.values().stream()
                .filter(b -> b.getStatus() == BranchStatus.ACTIVE || periodByBranch.containsKey(b.getId()))
                .sorted(Comparator.comparing(BranchEntity::getId))
                .toList();

        List<PeriodView> periodViews = targetBranches.stream()
            .map(b -> buildPeriodView(b, ymStr, periodByBranch.get(b.getId()), staffNames))
            .toList();

        TimesheetSummary summary = summarizeRows(rows);
        return new MonthlyTimesheetReport(ymStr, scopedBranchId, periodViews, summary, rows);
    }

    @Override
    @Transactional(readOnly = true)
    public EmployeeMonthlyDetail getEmployeeMonthlyDetail(Integer staffId, Integer employeeId, String rawYearMonth) {
        HrEmployeeEntity emp = findEmployee(employeeId);
        branchAccessGuard.check(staffId, emp.getBranchId(), Permission.HR_VIEW);

        YearMonth ym = HrPayrollHelper.parseYearMonthOrCurrent(rawYearMonth);
        String ymStr = ym.toString();
        BranchEntity branch = findBranch(emp.getBranchId());
        Map<Integer, String> staffNames = loadStaffNames();

        List<HrAttendanceRecordEntity> records = attendanceRecordRepository
            .findByEmployeeIdAndWorkDateBetweenOrderByWorkDateDescIdDesc(employeeId, ym.atDay(1), ym.atEndOfMonth());
        PeriodView period = buildPeriodView(
            branch, ymStr, periodRepository.findByBranchIdAndYearMonth(branch.getId(), ymStr).orElse(null), staffNames);

        return new EmployeeMonthlyDetail(
            ymStr,
            toEmployeeView(emp, branch),
            period,
            aggregateEmployeeRow(emp, branch, records),
            records.stream().map(r -> toAttendanceRecordView(r, emp, staffNames)).toList()
        );
    }

    @Override
    @Transactional
    public PeriodView lockPeriod(Integer staffId, Integer requestedBranchId, String rawYearMonth) {
        Integer branchId = resolveManageBranch(staffId, requestedBranchId);
        YearMonth ym = HrPayrollHelper.parseYearMonth(rawYearMonth);
        if (ym.isAfter(YearMonth.now())) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Không thể chốt kỳ công cho tháng trong tương lai");
        }
        String ymStr = ym.toString();
        HrAttendancePeriodEntity period = periodRepository.findByBranchIdAndYearMonth(branchId, ymStr)
            .orElseGet(() -> HrAttendancePeriodEntity.builder().branchId(branchId).yearMonth(ymStr).build());

        if (period.getStatus() == AttendancePeriodStatus.LOCKED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Kỳ công tháng " + ymStr + " đã được chốt trước đó");
        }

        period.setStatus(AttendancePeriodStatus.LOCKED);
        period.setLockedByStaffId(staffId);
        period.setLockedAt(LocalDateTime.now());
        HrAttendancePeriodEntity saved = periodRepository.save(period);

        auditLogger.log(staffId, branchId, "HR_PERIOD_LOCKED", "HR_ATTENDANCE_PERIOD", saved.getId(),
            null, auditLogger.json(Map.of("yearMonth", ymStr, "status", "LOCKED")));
        return buildPeriodView(findBranch(branchId), ymStr, saved, loadStaffNames());
    }

    @Override
    @Transactional
    public PeriodView unlockPeriod(Integer staffId, Integer branchId, String rawYearMonth, String reason) {
        branchAccessGuard.checkGlobal(staffId, Permission.HR_PERIOD_UNLOCK);
        if (branchId == null) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Vui lòng chọn chi nhánh cần mở khóa kỳ công");
        }
        YearMonth ym = HrPayrollHelper.parseYearMonth(rawYearMonth);
        String ymStr = ym.toString();
        String trimmedReason = reason != null ? reason.trim() : "";
        if (trimmedReason.length() < 3) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Vui lòng nhập lý do mở khóa kỳ công (ít nhất 3 ký tự)");
        }

        HrAttendancePeriodEntity period = periodRepository.findByBranchIdAndYearMonth(branchId, ymStr)
            .orElseThrow(() -> new AppException(ErrorCode.INVALID_STATE, "Kỳ công tháng " + ymStr + " chưa được chốt"));
        if (period.getStatus() != AttendancePeriodStatus.LOCKED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Kỳ công tháng " + ymStr + " hiện đang mở");
        }

        period.setStatus(AttendancePeriodStatus.OPEN);
        period.setReopenedByStaffId(staffId);
        period.setReopenedAt(LocalDateTime.now());
        period.setReopenReason(trimmedReason.length() > 500 ? trimmedReason.substring(0, 500) : trimmedReason);
        HrAttendancePeriodEntity saved = periodRepository.save(period);

        auditLogger.log(staffId, branchId, "HR_PERIOD_UNLOCKED", "HR_ATTENDANCE_PERIOD", saved.getId(),
            auditLogger.json(Map.of("yearMonth", ymStr, "status", "LOCKED")),
            auditLogger.json(Map.of("yearMonth", ymStr, "status", "OPEN")),
            trimmedReason);
        return buildPeriodView(findBranch(branchId), ymStr, saved, loadStaffNames());
    }

    // ── Helpers & Invariants ───────────────────────────────────────────────────────────────────────────

    private record NormalizedMetrics(BigDecimal workUnits, BigDecimal workedHours, BigDecimal overtimeHours, Integer lateMinutes) {}

    private NormalizedMetrics normalizeAttendanceMetrics(
        UpsertAttendanceCommand command,
        EmployeePayType payType,
        BigDecimal shiftStandardHours,
        BigDecimal shiftBaseUnits
    ) {
        BigDecimal ot = command.overtimeHours() != null ? command.overtimeHours().setScale(2, RoundingMode.HALF_UP) : BigDecimal.ZERO;
        if (ot.compareTo(BigDecimal.ZERO) < 0 || ot.compareTo(HrPayrollHelper.MAX_OT_HOURS) > 0) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Số giờ tăng ca (OT) phải từ 0 đến 12 giờ/ca");
        }
        int late = command.lateMinutes() != null ? command.lateMinutes() : 0;
        if (late < 0 || late > 600) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Số phút đi muộn không hợp lệ (0–600 phút)");
        }

        return switch (command.status()) {
            case PRESENT -> {
                if (payType == EmployeePayType.HOURLY) {
                    BigDecimal hours = resolveWorkedHours(command.workedHours(), shiftStandardHours, shiftStandardHours);
                    if (ot.compareTo(BigDecimal.ZERO) > 0 && hours.compareTo(shiftStandardHours) < 0) {
                        throw new AppException(ErrorCode.INVALID_REQUEST,
                            "Chỉ ghi nhận tăng ca (OT) khi nhân viên làm đủ giờ chuẩn của ca");
                    }
                    BigDecimal units = hours.compareTo(shiftStandardHours) == 0
                        ? shiftBaseUnits
                        : shiftBaseUnits.multiply(hours).divide(shiftStandardHours, 2, RoundingMode.HALF_UP);
                    yield new NormalizedMetrics(units, hours, ot, 0);
                }
                yield new NormalizedMetrics(shiftBaseUnits, shiftStandardHours, ot, 0);
            }
            case LATE -> {
                if (late <= 0) {
                    throw new AppException(ErrorCode.VALIDATION_ERROR, "Trạng thái Đi muộn bắt buộc nhập số phút đi muộn > 0");
                }
                int shiftTotalMinutes = shiftStandardHours.multiply(BigDecimal.valueOf(60))
                    .setScale(0, RoundingMode.HALF_UP).intValue();
                if (late >= shiftTotalMinutes) {
                    throw new AppException(ErrorCode.VALIDATION_ERROR,
                        "Số phút đi muộn phải nhỏ hơn thời lượng ca (" + shiftTotalMinutes + " phút); nếu vắng cả ca vui lòng chọn trạng thái Nghỉ");
                }
                BigDecimal defaultWorked = shiftStandardHours
                    .subtract(BigDecimal.valueOf(late).divide(BigDecimal.valueOf(60), 4, RoundingMode.HALF_UP))
                    .setScale(2, RoundingMode.HALF_UP);
                if (defaultWorked.compareTo(new BigDecimal("0.01")) < 0) {
                    defaultWorked = new BigDecimal("0.01");
                }
                BigDecimal hours = resolveWorkedHours(command.workedHours(), defaultWorked, shiftStandardHours);
                if (payType == EmployeePayType.HOURLY && ot.compareTo(BigDecimal.ZERO) > 0 && hours.compareTo(shiftStandardHours) < 0) {
                    throw new AppException(ErrorCode.VALIDATION_ERROR,
                        "Chỉ ghi nhận tăng ca (OT) khi nhân viên làm đủ giờ chuẩn của ca");
                }
                BigDecimal units = (payType == EmployeePayType.HOURLY && hours.compareTo(shiftStandardHours) < 0)
                    ? shiftBaseUnits.multiply(hours).divide(shiftStandardHours, 2, RoundingMode.HALF_UP)
                    : shiftBaseUnits;
                yield new NormalizedMetrics(units, hours, ot, late);
            }
            case HALF_DAY -> {
                if (ot.compareTo(BigDecimal.ZERO) > 0) {
                    throw new AppException(ErrorCode.INVALID_REQUEST, "Làm nửa ca không thể ghi nhận thêm giờ tăng ca (OT)");
                }
                BigDecimal defaultHalfHours = shiftStandardHours.multiply(HrPayrollHelper.HALF).setScale(2, RoundingMode.HALF_UP);
                BigDecimal hours = resolveHalfDayWorkedHours(command.workedHours(), defaultHalfHours, shiftStandardHours);
                BigDecimal units = payType == EmployeePayType.HOURLY
                    ? shiftBaseUnits.multiply(hours).divide(shiftStandardHours, 2, RoundingMode.HALF_UP)
                    : shiftBaseUnits.multiply(HrPayrollHelper.HALF).setScale(2, RoundingMode.HALF_UP);
                yield new NormalizedMetrics(units, hours, BigDecimal.ZERO, 0);
            }
            case ABSENT_EXCUSED, ABSENT_UNEXCUSED -> {
                if (ot.compareTo(BigDecimal.ZERO) > 0) {
                    throw new AppException(ErrorCode.INVALID_REQUEST, "Nhân viên nghỉ không thể ghi nhận giờ tăng ca (OT)");
                }
                yield new NormalizedMetrics(BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, 0);
            }
        };
    }

    private BigDecimal resolveHalfDayWorkedHours(BigDecimal provided, BigDecimal fallback, BigDecimal maxShiftHours) {
        if (provided == null) {
            return fallback;
        }
        BigDecimal scaled = provided.setScale(2, RoundingMode.HALF_UP);
        if (scaled.compareTo(BigDecimal.ZERO) <= 0 || scaled.compareTo(maxShiftHours) >= 0) {
            throw new AppException(ErrorCode.VALIDATION_ERROR,
                "Giờ làm nửa ca phải lớn hơn 0 và nhỏ hơn " + maxShiftHours + " giờ chuẩn của ca");
        }
        return scaled;
    }

    private BigDecimal resolveWorkedHours(BigDecimal provided, BigDecimal fallback, BigDecimal maxShiftHours) {
        if (provided == null) {
            return fallback;
        }
        BigDecimal scaled = provided.setScale(2, RoundingMode.HALF_UP);
        if (scaled.compareTo(BigDecimal.ZERO) <= 0 || scaled.compareTo(maxShiftHours) > 0) {
            throw new AppException(ErrorCode.VALIDATION_ERROR,
                "Giờ làm thực tế phải lớn hơn 0 và không vượt quá " + maxShiftHours + " giờ chuẩn của ca");
        }
        return scaled;
    }

    private void requireOpenPeriod(Integer branchId, YearMonth ym) {
        periodRepository.findByBranchIdAndYearMonth(branchId, ym.toString())
            .filter(p -> p.getStatus() == AttendancePeriodStatus.LOCKED)
            .ifPresent(p -> {
                throw new AppException(ErrorCode.INVALID_STATE,
                    "Kỳ công tháng " + ym + " đã chốt. Liên hệ Chủ chuỗi để mở khóa trước khi chỉnh sửa.");
            });
    }

    private void validateWorkDateNotFuture(LocalDate workDate) {
        if (workDate.isAfter(LocalDate.now())) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Không thể chấm công cho ngày trong tương lai");
        }
    }

    private Integer resolveEmployeeManageBranch(Integer staffId, Integer requestedBranchId) {
        if (requestedBranchId != null) {
            branchAccessGuard.checkAny(staffId, requestedBranchId, Permission.HR_MANAGE, Permission.STAFF_MANAGE);
            return requestedBranchId;
        }
        Integer resolved = branchAccessGuard.scopeAny(staffId, null, Permission.HR_MANAGE, Permission.STAFF_MANAGE);
        if (resolved == null) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Vui lòng chọn chi nhánh cho nhân viên");
        }
        return resolved;
    }

    private Integer resolveManageBranch(Integer staffId, Integer requestedBranchId) {
        if (requestedBranchId != null) {
            branchAccessGuard.check(staffId, requestedBranchId, Permission.HR_MANAGE);
            return requestedBranchId;
        }
        Integer resolved = branchAccessGuard.scope(staffId, null, Permission.HR_MANAGE);
        if (resolved == null) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Vui lòng chọn chi nhánh thao tác");
        }
        return resolved;
    }

    private String normalizeOrGenerateEmployeeCode(String rawCode, BranchEntity branch) {
        if (rawCode != null && !rawCode.isBlank()) {
            String trimmed = rawCode.trim().toUpperCase(Locale.ROOT);
            if (!trimmed.matches("^[A-Z0-9_-]{2,30}$")) {
                throw new AppException(ErrorCode.VALIDATION_ERROR, "Mã nhân viên chỉ gồm chữ in hoa, số, '-' hoặc '_' (2–30 ký tự)");
            }
            return trimmed;
        }
        String prefix = "NV-" + branch.getCode().replaceAll("[^A-Za-z0-9]", "").toUpperCase(Locale.ROOT) + "-";
        int seq = 1;
        while (seq < 10000) {
            String candidate = prefix + String.format("%03d", seq);
            if (candidate.length() <= 30 && !employeeRepository.existsByCodeIgnoreCase(candidate)) {
                return candidate;
            }
            seq++;
        }
        return prefix + (System.currentTimeMillis() % 100000);
    }

    private void validateEmployeePassword(String password, String code, String phone) {
        passwordPolicy.check(password, code);
        if (phone != null && phone.length() >= 4 && password.toLowerCase(Locale.ROOT).contains(phone.toLowerCase(Locale.ROOT))) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Mật khẩu không được chứa số điện thoại");
        }
    }

    private BigDecimal validateRate(BigDecimal rate) {
        if (rate == null || rate.compareTo(BigDecimal.ZERO) < 0) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Đơn giá công phải >= 0");
        }
        return rate.setScale(2, RoundingMode.HALF_UP);
    }

    private BigDecimal validateOtMultiplier(BigDecimal mult) {
        BigDecimal value = mult != null ? mult : DEFAULT_OT_MULTIPLIER;
        if (value.compareTo(BigDecimal.ONE) < 0 || value.compareTo(MAX_OT_MULTIPLIER) > 0) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Hệ số tăng ca (OT) phải từ 1.0 đến 5.0");
        }
        return value.setScale(2, RoundingMode.HALF_UP);
    }

    private void validateShiftWindow(LocalTime start, LocalTime end, BigDecimal hours, BigDecimal units) {
        if (start == null || end == null) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Giờ bắt đầu và kết thúc ca không hợp lệ");
        }
        int startMin = start.getHour() * 60 + start.getMinute();
        int endMin = end.getHour() * 60 + end.getMinute();
        if (startMin == endMin) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Giờ bắt đầu và kết thúc ca không hợp lệ");
        }
        if (hours == null || hours.compareTo(BigDecimal.ZERO) <= 0 || hours.compareTo(MAX_STANDARD_HOURS) > 0) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Số giờ chuẩn phải > 0 và <= 24");
        }
        int spanMin = endMin > startMin ? (endMin - startMin) : (24 * 60 - startMin + endMin);
        if (hours.multiply(BigDecimal.valueOf(60)).compareTo(BigDecimal.valueOf(spanMin)) > 0) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Số giờ chuẩn không được vượt quá khung giờ của ca");
        }
        if (units == null || units.compareTo(BigDecimal.ZERO) <= 0 || units.compareTo(MAX_WORK_UNITS) > 0) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Số công chuẩn phải > 0 và <= 3");
        }
    }

    private boolean isEligibleForDailyBoard(HrEmployeeEntity emp, LocalDate date) {
        if (emp.getStatus() == EmployeeStatus.TERMINATED) {
            return emp.getTerminatedAt() != null && !date.isAfter(emp.getTerminatedAt()) && !date.isBefore(emp.getHireDate());
        }
        return !date.isBefore(emp.getHireDate());
    }

    private static String requireNonBlank(String raw, String msg, int min, int max) {
        String s = raw != null ? raw.trim() : "";
        if (s.length() < min || s.length() > max) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, msg);
        }
        return s;
    }

    private static String trimToNull(String raw, int max) {
        if (raw == null) return null;
        String s = raw.trim();
        if (s.isEmpty()) return null;
        return s.length() > max ? s.substring(0, max) : s;
    }

    private BranchEntity findBranch(Integer id) {
        return branchRepository.findById(id)
            .orElseThrow(() -> new AppException(ErrorCode.BRANCH_NOT_FOUND, "Không tìm thấy chi nhánh #" + id));
    }

    private HrEmployeeEntity findEmployee(Integer id) {
        return employeeRepository.findById(id)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy nhân viên #" + id));
    }

    private HrWorkShiftEntity findShift(Integer id) {
        return workShiftRepository.findById(id)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy ca làm #" + id));
    }

    private Map<Integer, BranchEntity> loadBranchMap() {
        return branchRepository.findAll().stream().collect(Collectors.toMap(BranchEntity::getId, Function.identity()));
    }

    private Map<Integer, String> loadStaffNames() {
        return staffRepository.findAll().stream().collect(Collectors.toMap(StaffEntity::getId, StaffEntity::getFullName));
    }

    private EmployeeView toEmployeeView(HrEmployeeEntity e, BranchEntity branch) {
        return new EmployeeView(
            e.getId(),
            e.getBranchId(),
            branch != null ? branch.getCode() : null,
            branch != null ? branch.getName() : null,
            e.getCode(),
            e.getFullName(),
            e.getPhone(),
            e.getPosition(),
            e.getPayType(),
            e.getBaseRate(),
            e.getOvertimeMultiplier(),
            e.getHireDate(),
            e.getTerminatedAt(),
            e.getStatus(),
            e.isPortalEnabled(),
            e.getPasswordHash() != null,
            e.isMustChangePassword(),
            e.getLastLoginAt(),
            e.getNotes(),
            e.getCreatedAt(),
            e.getUpdatedAt()
        );
    }

    private WorkShiftView toShiftView(HrWorkShiftEntity s, BranchEntity branch) {
        return new WorkShiftView(
            s.getId(),
            s.getBranchId(),
            branch != null ? branch.getCode() : null,
            branch != null ? branch.getName() : null,
            s.getName(),
            s.getStartTime(),
            s.getEndTime(),
            s.getStandardHours(),
            s.getWorkUnits(),
            s.isActive(),
            s.getCreatedAt(),
            s.getUpdatedAt()
        );
    }

    private AttendanceRecordView toAttendanceRecordView(
        HrAttendanceRecordEntity r,
        HrEmployeeEntity emp,
        Map<Integer, String> staffNames
    ) {
        return new AttendanceRecordView(
            r.getId(),
            r.getBranchId(),
            r.getEmployeeId(),
            emp != null ? emp.getCode() : null,
            emp != null ? emp.getFullName() : null,
            emp != null ? emp.getPosition() : null,
            r.getShiftId(),
            r.getShiftNameSnapshot(),
            r.getShiftStandardHoursSnapshot(),
            r.getShiftWorkUnitsSnapshot(),
            r.getWorkDate(),
            r.getStatus(),
            r.getWorkUnits(),
            r.getWorkedHours(),
            r.getOvertimeHours(),
            r.getLateMinutes(),
            r.getPayTypeSnapshot(),
            r.getRateSnapshot(),
            r.getOvertimeMultiplierSnapshot(),
            r.getRegularPayAmount(),
            r.getOvertimePayAmount(),
            r.getTotalPayAmount(),
            r.getNote(),
            r.getMarkedByStaffId(),
            r.getMarkedByStaffId() != null ? staffNames.get(r.getMarkedByStaffId()) : null,
            r.getUpdatedAt()
        );
    }

    private PeriodView buildPeriodView(
        BranchEntity branch,
        String yearMonth,
        HrAttendancePeriodEntity p,
        Map<Integer, String> staffNames
    ) {
        if (p == null) {
            return new PeriodView(
                null, branch.getId(), branch.getCode(), branch.getName(), yearMonth,
                AttendancePeriodStatus.OPEN, null, null, null, null, null, null, null);
        }
        return new PeriodView(
            p.getId(),
            branch.getId(),
            branch.getCode(),
            branch.getName(),
            p.getYearMonth(),
            p.getStatus(),
            p.getLockedByStaffId(),
            p.getLockedByStaffId() != null ? staffNames.get(p.getLockedByStaffId()) : null,
            p.getLockedAt(),
            p.getReopenedByStaffId(),
            p.getReopenedByStaffId() != null ? staffNames.get(p.getReopenedByStaffId()) : null,
            p.getReopenedAt(),
            p.getReopenReason()
        );
    }

    private TimesheetEmployeeRow aggregateEmployeeRow(
        HrEmployeeEntity emp,
        BranchEntity branch,
        List<HrAttendanceRecordEntity> records
    ) {
        HrPayrollHelper.MonthlyTotals t = HrPayrollHelper.aggregateRecords(records);
        return new TimesheetEmployeeRow(
            emp.getId(),
            emp.getBranchId(),
            branch != null ? branch.getCode() : null,
            branch != null ? branch.getName() : null,
            emp.getCode(),
            emp.getFullName(),
            emp.getPosition(),
            emp.getStatus(),
            emp.getPayType(),
            emp.getBaseRate(),
            emp.getOvertimeMultiplier(),
            emp.getHireDate(),
            emp.getTerminatedAt(),
            t.presentCount(), t.lateCount(), t.halfDayCount(), t.absentExcusedCount(), t.absentUnexcusedCount(),
            t.totalLateMinutes(), t.totalWorkUnits(), t.totalWorkedHours(), t.totalOvertimeHours(),
            t.regularPayAmount(), t.overtimePayAmount(), t.totalPayAmount()
        );
    }

    private TimesheetSummary summarizeRows(List<TimesheetEmployeeRow> rows) {
        int totalMarks = 0, lateCount = 0, lateMinutes = 0, absenceCount = 0;
        BigDecimal units = BigDecimal.ZERO, hours = BigDecimal.ZERO, ot = BigDecimal.ZERO;
        BigDecimal regPay = BigDecimal.ZERO, otPay = BigDecimal.ZERO, totPay = BigDecimal.ZERO;

        for (TimesheetEmployeeRow r : rows) {
            totalMarks += r.presentCount() + r.lateCount() + r.halfDayCount() + r.absentExcusedCount() + r.absentUnexcusedCount();
            lateCount += r.lateCount();
            lateMinutes += r.totalLateMinutes();
            absenceCount += r.absentExcusedCount() + r.absentUnexcusedCount();
            units = units.add(r.totalWorkUnits());
            hours = hours.add(r.totalWorkedHours());
            ot = ot.add(r.totalOvertimeHours());
            regPay = regPay.add(r.regularPayAmount());
            otPay = otPay.add(r.overtimePayAmount());
            totPay = totPay.add(r.totalPayAmount());
        }
        return new TimesheetSummary(
            rows.size(), totalMarks, lateCount, lateMinutes, absenceCount,
            units, hours, ot, regPay, otPay, totPay
        );
    }

    private static Map<String, Object> employeeAuditSnapshot(HrEmployeeEntity e) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("code", e.getCode());
        m.put("fullName", e.getFullName());
        m.put("phone", e.getPhone());
        m.put("position", e.getPosition());
        m.put("payType", e.getPayType().name());
        m.put("baseRate", e.getBaseRate());
        m.put("overtimeMultiplier", e.getOvertimeMultiplier());
        m.put("hireDate", e.getHireDate() != null ? e.getHireDate().toString() : null);
        m.put("terminatedAt", e.getTerminatedAt() != null ? e.getTerminatedAt().toString() : null);
        m.put("status", e.getStatus().name());
        m.put("portalEnabled", e.isPortalEnabled());
        return m;
    }

    private static Map<String, Object> shiftAuditSnapshot(HrWorkShiftEntity s) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", s.getName());
        m.put("startTime", s.getStartTime().toString());
        m.put("endTime", s.getEndTime().toString());
        m.put("standardHours", s.getStandardHours());
        m.put("workUnits", s.getWorkUnits());
        m.put("active", s.isActive());
        return m;
    }

    private static Map<String, Object> attendanceAuditSnapshot(HrAttendanceRecordEntity r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("employeeId", r.getEmployeeId());
        m.put("shiftId", r.getShiftId());
        m.put("workDate", r.getWorkDate().toString());
        m.put("status", r.getStatus().name());
        m.put("workUnits", r.getWorkUnits());
        m.put("workedHours", r.getWorkedHours());
        m.put("overtimeHours", r.getOvertimeHours());
        m.put("lateMinutes", r.getLateMinutes());
        m.put("shiftWorkUnitsSnapshot", r.getShiftWorkUnitsSnapshot());
        m.put("payTypeSnapshot", r.getPayTypeSnapshot() != null ? r.getPayTypeSnapshot().name() : null);
        m.put("rateSnapshot", r.getRateSnapshot());
        m.put("overtimeMultiplierSnapshot", r.getOvertimeMultiplierSnapshot());
        m.put("regularPayAmount", r.getRegularPayAmount());
        m.put("overtimePayAmount", r.getOvertimePayAmount());
        m.put("totalPayAmount", r.getTotalPayAmount());
        return m;
    }
}
