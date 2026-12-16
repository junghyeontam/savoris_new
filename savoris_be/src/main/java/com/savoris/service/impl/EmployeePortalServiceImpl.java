package com.savoris.service.impl;

import com.savoris.constant.AttendancePeriodStatus;
import com.savoris.constant.PhoneNumbers;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.HrAttendancePeriodEntity;
import com.savoris.entity.HrAttendanceRecordEntity;
import com.savoris.entity.HrEmployeeEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.HrAttendancePeriodRepository;
import com.savoris.repository.HrAttendanceRecordRepository;
import com.savoris.repository.HrEmployeeRepository;
import com.savoris.security.LoginAttemptGuard;
import com.savoris.security.PasswordPolicy;
import com.savoris.security.jwt.JwtService;
import com.savoris.service.EmployeePortalService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.List;
import java.util.Locale;

@Service
@RequiredArgsConstructor
public class EmployeePortalServiceImpl implements EmployeePortalService {

    private final HrEmployeeRepository employeeRepository;
    private final HrAttendanceRecordRepository attendanceRecordRepository;
    private final HrAttendancePeriodRepository periodRepository;
    private final BranchRepository branchRepository;
    private final PasswordEncoder passwordEncoder;
    private final PasswordPolicy passwordPolicy;
    private final LoginAttemptGuard loginAttemptGuard;
    private final JwtService jwtService;

    @Override
    @Transactional
    public AuthResult login(String identifier, String password, String clientAddress) {
        String raw = identifier != null ? identifier.trim() : "";
        String guardKey = "employee:" + raw.toLowerCase(Locale.ROOT);
        String address = (clientAddress != null && !clientAddress.isBlank()) ? clientAddress : "unknown";
        loginAttemptGuard.checkAllowed(guardKey, address);

        if (raw.isEmpty() || password == null || password.isBlank()) {
            loginAttemptGuard.recordFailure(guardKey, address);
            throw new AppException(ErrorCode.INVALID_CREDENTIALS, "Mã nhân viên / SĐT hoặc mật khẩu không đúng");
        }

        HrEmployeeEntity emp = findByIdentifier(raw);
        if (emp == null || emp.getPasswordHash() == null || !passwordEncoder.matches(password, emp.getPasswordHash())) {
            loginAttemptGuard.recordFailure(guardKey, address);
            throw new AppException(ErrorCode.INVALID_CREDENTIALS, "Mã nhân viên / SĐT hoặc mật khẩu không đúng");
        }
        if (!emp.isPortalEnabled()) {
            throw new AppException(ErrorCode.ACCOUNT_LOCKED,
                "Tài khoản tra cứu đã tạm khóa. Vui lòng liên hệ quản lý chi nhánh.");
        }

        loginAttemptGuard.recordSuccess(guardKey, address);
        emp.setLastLoginAt(LocalDateTime.now());
        HrEmployeeEntity saved = employeeRepository.save(emp);
        return new AuthResult(jwtService.generateEmployeeAccessToken(saved), toProfile(saved));
    }

    @Override
    @Transactional(readOnly = true)
    public EmployeeProfile me(Integer employeeId) {
        return toProfile(requirePortalEmployee(employeeId));
    }

    @Override
    @Transactional
    public void changePassword(Integer employeeId, String currentPassword, String newPassword) {
        HrEmployeeEntity emp = requirePortalEmployee(employeeId);
        if (emp.getPasswordHash() == null || currentPassword == null
            || !passwordEncoder.matches(currentPassword, emp.getPasswordHash())) {
            throw new AppException(ErrorCode.INVALID_CREDENTIALS, "Mật khẩu hiện tại không đúng");
        }
        if (newPassword != null && newPassword.equals(currentPassword)) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Mật khẩu mới phải khác mật khẩu hiện tại");
        }
        passwordPolicy.check(newPassword, emp.getCode());
        if (emp.getPhone() != null && emp.getPhone().length() >= 4
            && newPassword.toLowerCase(Locale.ROOT).contains(emp.getPhone().toLowerCase(Locale.ROOT))) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Mật khẩu không được chứa số điện thoại");
        }
        emp.setPasswordHash(passwordEncoder.encode(newPassword));
        emp.setMustChangePassword(false);
        employeeRepository.save(emp);
    }

    @Override
    @Transactional(readOnly = true)
    public PortalTimesheet myTimesheet(Integer employeeId, String rawYearMonth) {
        HrEmployeeEntity emp = requirePortalEmployee(employeeId);
        YearMonth ym = HrPayrollHelper.parseYearMonthOrCurrent(rawYearMonth);
        String ymStr = ym.toString();

        List<HrAttendanceRecordEntity> records = attendanceRecordRepository
            .findByEmployeeIdAndWorkDateBetweenOrderByWorkDateDescIdDesc(emp.getId(), ym.atDay(1), ym.atEndOfMonth());

        HrAttendancePeriodEntity period = periodRepository.findByBranchIdAndYearMonth(emp.getBranchId(), ymStr).orElse(null);
        HrPayrollHelper.MonthlyTotals t = HrPayrollHelper.aggregateRecords(records);

        return new PortalTimesheet(
            ymStr,
            period != null ? period.getStatus() : AttendancePeriodStatus.OPEN,
            period != null ? period.getLockedAt() : null,
            toProfile(emp),
            new MonthlyTotals(
                t.presentCount(), t.lateCount(), t.halfDayCount(), t.absentExcusedCount(), t.absentUnexcusedCount(),
                t.totalLateMinutes(), t.totalWorkUnits(), t.totalWorkedHours(), t.totalOvertimeHours(),
                t.regularPayAmount(), t.overtimePayAmount(), t.totalPayAmount()
            ),
            records.stream().map(r -> new DailyEntry(
                r.getId(),
                r.getWorkDate(),
                r.getShiftNameSnapshot(),
                r.getShiftStandardHoursSnapshot(),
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
                r.getNote()
            )).toList()
        );
    }

    private HrEmployeeEntity findByIdentifier(String raw) {
        HrEmployeeEntity byCode = employeeRepository.findByCodeIgnoreCase(raw).orElse(null);
        if (byCode != null) {
            return byCode;
        }
        String phone = PhoneNumbers.normalize(raw);
        if (phone != null && PhoneNumbers.isValid(phone)) {
            return employeeRepository.findByPhone(phone).orElse(null);
        }
        return null;
    }

    private HrEmployeeEntity requirePortalEmployee(Integer employeeId) {
        HrEmployeeEntity emp = employeeRepository.findById(employeeId)
            .orElseThrow(() -> new AppException(ErrorCode.UNAUTHORIZED));
        if (!emp.isPortalEnabled()) {
            throw new AppException(ErrorCode.ACCOUNT_LOCKED, "Tài khoản tra cứu đã bị khóa");
        }
        return emp;
    }

    private EmployeeProfile toProfile(HrEmployeeEntity emp) {
        BranchEntity branch = branchRepository.findById(emp.getBranchId()).orElse(null);
        return new EmployeeProfile(
            emp.getId(),
            emp.getBranchId(),
            branch != null ? branch.getCode() : null,
            branch != null ? branch.getName() : null,
            emp.getCode(),
            emp.getFullName(),
            emp.getPhone(),
            emp.getPosition(),
            emp.getPayType(),
            emp.getBaseRate(),
            emp.getOvertimeMultiplier(),
            emp.getHireDate(),
            emp.getTerminatedAt(),
            emp.getStatus(),
            emp.isMustChangePassword(),
            emp.getLastLoginAt()
        );
    }
}
