package com.savoris.controller;

import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.security.EmployeePrincipal;
import com.savoris.service.EmployeePortalService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/employee")
@RequiredArgsConstructor
@Tag(name = "Employee Portal", description = "Cổng tra cứu bảng công & ước tính lương dành riêng cho nhân viên")
public class EmployeePortalController {

    private final EmployeePortalService employeePortalService;

    public record LoginRequest(
        @NotBlank(message = "Vui lòng nhập mã nhân viên hoặc SĐT") String identifier,
        @NotBlank(message = "Vui lòng nhập mật khẩu") String password
    ) {}

    public record ChangePasswordRequest(
        @NotBlank(message = "Vui lòng nhập mật khẩu hiện tại") String currentPassword,
        @NotBlank(message = "Vui lòng nhập mật khẩu mới") String newPassword
    ) {}

    @PostMapping("/auth/login")
    @Operation(summary = "Đăng nhập cổng nhân viên bằng mã nhân viên hoặc SĐT")
    public ResponseEntity<EmployeePortalService.AuthResult> login(
        @Valid @RequestBody LoginRequest req,
        HttpServletRequest httpRequest
    ) {
        return ResponseEntity.ok(employeePortalService.login(req.identifier(), req.password(), httpRequest.getRemoteAddr()));
    }

    @GetMapping("/me")
    @Operation(summary = "Hồ sơ nhân viên đang đăng nhập")
    public ResponseEntity<EmployeePortalService.EmployeeProfile> me() {
        return ResponseEntity.ok(employeePortalService.me(currentEmployeeId()));
    }

    @PutMapping("/me/password")
    @Operation(summary = "Nhân viên tự đổi mật khẩu cổng tra cứu")
    public ResponseEntity<Void> changePassword(@Valid @RequestBody ChangePasswordRequest req) {
        employeePortalService.changePassword(currentEmployeeId(), req.currentPassword(), req.newPassword());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/me/timesheet")
    @Operation(summary = "Bảng công và ước tính lương tháng của chính nhân viên")
    public ResponseEntity<EmployeePortalService.PortalTimesheet> myTimesheet(
        @RequestParam(required = false) String yearMonth
    ) {
        return ResponseEntity.ok(employeePortalService.myTimesheet(currentEmployeeId(), yearMonth));
    }

    private static Integer currentEmployeeId() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof EmployeePrincipal ep) {
            return ep.employeeId();
        }
        throw new AppException(ErrorCode.UNAUTHORIZED);
    }
}
