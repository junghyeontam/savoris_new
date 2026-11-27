package com.savoris.security;

import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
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

    private final StaffRepository staffRepository;

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !(authentication.getPrincipal() instanceof Integer staffId)) {
            return true; // public endpoints and anonymous calls
        }
        String path = request.getRequestURI().substring(request.getContextPath().length());
        if (ALLOWED.contains(request.getMethod() + " " + path)) {
            return true;
        }
        boolean mustChange = staffRepository.findById(staffId).map(s -> s.isMustChangePassword()).orElse(false);
        if (mustChange) {
            throw new AppException(ErrorCode.PASSWORD_CHANGE_REQUIRED);
        }
        return true;
    }
}
