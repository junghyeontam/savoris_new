package com.savoris.security;

import com.savoris.entity.HrEmployeeEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.HrEmployeeRepository;
import com.savoris.repository.StaffRepository;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.util.Set;

/**
 * An account with an initial, reset or known default password may do one thing: replace it. Until then every
 * authenticated call except reading its own profile, changing the password and signing out answers
 * 403 PASSWORD_CHANGE_REQUIRED. Checked on the server for every request, so no client can skip it.
 */
@Component
@RequiredArgsConstructor
public class PasswordChangeGate implements HandlerInterceptor {

    private static final Set<String> ALLOWED = Set.of("GET /auth/me", "PUT /auth/me/password", "POST /auth/logout");
    private static final Set<String> EMPLOYEE_ALLOWED = Set.of("GET /employee/me", "PUT /employee/me/password");

    private final StaffRepository staffRepository;
    private final HrEmployeeRepository hrEmployeeRepository;

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null) {
            return true; // public endpoints and anonymous calls
        }
        String path = request.getRequestURI().substring(request.getContextPath().length());
        String key = request.getMethod() + " " + path;
        if (authentication.getPrincipal() instanceof EmployeePrincipal ep) {
            if (EMPLOYEE_ALLOWED.contains(key)) {
                return true;
            }
            boolean mustChange = hrEmployeeRepository.findById(ep.employeeId())
                .map(HrEmployeeEntity::isMustChangePassword)
                .orElse(false);
            if (mustChange) {
                throw new AppException(ErrorCode.PASSWORD_CHANGE_REQUIRED);
            }
            return true;
        }
        if (!(authentication.getPrincipal() instanceof Integer staffId)) {
            return true; // customers and anonymous calls
        }
        if (ALLOWED.contains(key)) {
            return true;
        }
        boolean mustChange = staffRepository.findById(staffId).map(s -> s.isMustChangePassword()).orElse(false);
        if (mustChange) {
            throw new AppException(ErrorCode.PASSWORD_CHANGE_REQUIRED);
        }
        return true;
    }
}
