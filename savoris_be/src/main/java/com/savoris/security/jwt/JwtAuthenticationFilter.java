package com.savoris.security.jwt;

import com.savoris.repository.CustomerRepository;
import com.savoris.repository.HrEmployeeRepository;
import com.savoris.repository.StaffRepository;
import com.savoris.security.CustomerPrincipal;
import com.savoris.security.EmployeePrincipal;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;

@Slf4j
@Component
@RequiredArgsConstructor
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private final JwtService jwtService;
    private final StaffRepository staffRepository;
    private final CustomerRepository customerRepository;
    private final HrEmployeeRepository hrEmployeeRepository;
    private final com.savoris.security.AssignmentPermissionResolver permissionResolver;

    @Override
    protected void doFilterInternal(
        HttpServletRequest request,
        HttpServletResponse response,
        FilterChain filterChain
    ) throws ServletException, IOException {
        try {
            String jwt = getJwtFromRequest(request);

            if (StringUtils.hasText(jwt)) {
                try {
                    // 1) Staff access token
                    Integer staffId = jwtService.validateAccessToken(jwt);

                    if (staffId != null) {
                        var staff = staffRepository.findById(staffId).orElse(null);

                        // Locked or resigned staff lose access at once, even with a token that has not expired yet
                        if (staff != null && com.savoris.security.StaffAuthorities.canSignIn(staff)) {
                            UsernamePasswordAuthenticationToken authentication =
                                new UsernamePasswordAuthenticationToken(
                                    staffId,
                                    null,
                                    com.savoris.security.StaffAuthorities.of(
                                        staff,
                                        permissionResolver.permissions(staffId),
                                        permissionResolver.roles(staffId)
                                    )
                                );

                            authentication.setDetails(
                                new WebAuthenticationDetailsSource().buildDetails(request)
                            );

                            SecurityContextHolder.getContext().setAuthentication(authentication);
                            log.debug("Set Security Context for staff: {}", staffId);
                        }
                    } else {
                        // 2) Customer access token — distinct principal type + ROLE_CUSTOMER only
                        Integer customerId = jwtService.validateCustomerAccessToken(jwt);
                        if (customerId != null) {
                            var customer = customerRepository.findById(customerId).orElse(null);
                            if (customer != null && customer.getPasswordHash() != null) {
                                UsernamePasswordAuthenticationToken authentication =
                                    new UsernamePasswordAuthenticationToken(
                                        new CustomerPrincipal(customer.getId(), customer.getPhone()),
                                        null,
                                        List.of(new SimpleGrantedAuthority("ROLE_CUSTOMER"))
                                    );
                                authentication.setDetails(
                                    new WebAuthenticationDetailsSource().buildDetails(request)
                                );
                                SecurityContextHolder.getContext().setAuthentication(authentication);
                                log.debug("Set Security Context for customer: {}", customerId);
                            }
                        } else {
                            // 3) Employee self-service portal access token — distinct principal + ROLE_EMPLOYEE only
                            Integer employeeId = jwtService.validateEmployeeAccessToken(jwt);
                            if (employeeId != null) {
                                var employee = hrEmployeeRepository.findById(employeeId).orElse(null);
                                if (employee != null && employee.isPortalEnabled() && employee.getPasswordHash() != null) {
                                    UsernamePasswordAuthenticationToken authentication =
                                        new UsernamePasswordAuthenticationToken(
                                            new EmployeePrincipal(employee.getId(), employee.getBranchId(), employee.getCode()),
                                            null,
                                            List.of(new SimpleGrantedAuthority("ROLE_EMPLOYEE"))
                                        );
                                    authentication.setDetails(
                                        new WebAuthenticationDetailsSource().buildDetails(request)
                                    );
                                    SecurityContextHolder.getContext().setAuthentication(authentication);
                                    log.debug("Set Security Context for employee: {}", employeeId);
                                }
                            }
                        }
                    }
                } catch (Exception ex) {
                    log.debug("Invalid JWT token: {}", ex.getMessage());
                }
            }
        } catch (Exception ex) {
            log.error("Could not set user authentication in security context", ex);
        }

        filterChain.doFilter(request, response);
    }

    /**
     * Extract JWT token from Authorization header
     * Expected format: "Bearer <token>"
     */
    private String getJwtFromRequest(HttpServletRequest request) {
        String bearerToken = request.getHeader("Authorization");
        if (StringUtils.hasText(bearerToken) && bearerToken.startsWith("Bearer ")) {
            return bearerToken.substring(7);
        }
        return null;
    }
}
