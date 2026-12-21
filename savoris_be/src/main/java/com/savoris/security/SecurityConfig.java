package com.savoris.security;

import com.savoris.security.jwt.JwtAuthenticationFilter;
import jakarta.servlet.DispatcherType;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.Arrays;
import java.util.List;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity(prePostEnabled = true)
@RequiredArgsConstructor
public class SecurityConfig {

    private final JwtAuthenticationFilter jwtAuthenticationFilter;
    private final DaoAuthenticationProvider authenticationProvider;

    @Value("${savoris.cors.allowed-origins}")
    private List<String> allowedOrigins;

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        // Production origins must be explicit environment configuration; local defaults contain localhost only.
        configuration.setAllowedOriginPatterns(allowedOrigins);
        configuration.setAllowedMethods(Arrays.asList("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(Arrays.asList("*"));
        configuration.setExposedHeaders(Arrays.asList("Authorization", "Content-Type", RequestCorrelation.HEADER));
        configuration.setAllowCredentials(true);
        configuration.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
            // CORS
            .cors(cors -> cors.configurationSource(corsConfigurationSource()))

            // CSRF disabled (stateless JWT)
            .csrf(csrf -> csrf.disable())

            // Stateless session
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))

            // Authorization rules
            .authorizeHttpRequests(auth -> auth
                // A live stream (server-sent events) ends on an async dispatch; its caller was checked when it opened
                .dispatcherTypeMatchers(DispatcherType.ASYNC).permitAll()

                // Public endpoints
                .requestMatchers(
                    "/auth/login",
                    "/auth/refresh",
                    "/customer/auth/register",
                    "/customer/auth/login",
                    "/employee/auth/login",
                    "/public/**",
                    "/swagger-ui/**",
                    "/v3/api-docs/**",
                    "/swagger-ui.html"
                ).permitAll()


                // Guest booking: slot availability, reservation creation, exact-phone lookup & SSE require no login
                .requestMatchers(HttpMethod.GET,  "/reservations/guest/slots").permitAll()
                .requestMatchers(HttpMethod.GET,  "/reservations/guest/*").permitAll()
                .requestMatchers(HttpMethod.GET,  "/reservations/guest/*/events").permitAll()
                .requestMatchers(HttpMethod.POST, "/reservations/guest").permitAll()

                // Customer-only endpoints: require CUSTOMER_ACCESS JWT (never accessible by staff or employee tokens)
                .requestMatchers("/customer/**").hasRole("CUSTOMER")

                // Employee-only self-service portal endpoints: require EMPLOYEE_ACCESS JWT
                .requestMatchers("/employee/**").hasRole("EMPLOYEE")

                // All other endpoints require staff authentication (explicitly deny customer and employee principals)
                .anyRequest().access((authentication, context) -> {
                    var authObj = authentication.get();
                    boolean isStaff = authObj != null
                        && authObj.isAuthenticated()
                        && !(authObj.getPrincipal() instanceof CustomerPrincipal)
                        && !(authObj.getPrincipal() instanceof EmployeePrincipal)
                        && !"anonymousUser".equals(authObj.getPrincipal());
                    return new org.springframework.security.authorization.AuthorizationDecision(isStaff);
                })
            )

            // Authentication provider
            .authenticationProvider(authenticationProvider)

            // Correlation is established before authentication so 401/403 responses can be traced too.
            .addFilterBefore(new CorrelationIdFilter(), UsernamePasswordAuthenticationFilter.class)

            // JWT filter before username/password filter
            .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class)

            // Exception handling
            .exceptionHandling(ex -> ex
                .authenticationEntryPoint((request, response, authException) -> {
                    response.setStatus(401);
                    response.setContentType("application/json");
                    String requestId = RequestCorrelation.current();
                    response.getWriter().write(
                        "{\"code\":\"UNAUTHORIZED\",\"message\":\"Invalid or missing authentication token\"," +
                            "\"requestId\":\"" + requestId + "\"}"
                    );
                })
                .accessDeniedHandler((request, response, accessDeniedException) -> {
                    response.setStatus(403);
                    response.setContentType("application/json");
                    String requestId = RequestCorrelation.current();
                    response.getWriter().write(
                        "{\"code\":\"FORBIDDEN\",\"message\":\"Access denied\"," +
                            "\"requestId\":\"" + requestId + "\"}"
                    );
                })
            );

        return http.build();
    }
}
