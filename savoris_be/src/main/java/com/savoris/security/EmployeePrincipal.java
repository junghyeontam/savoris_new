package com.savoris.security;

/**
 * Distinct principal type for authenticated employees on the self-service payroll/timesheet portal (/nhan-vien),
 * preventing any confusion with staff Integer principals or CustomerPrincipal.
 */
public record EmployeePrincipal(Integer employeeId, Integer branchId, String code) {
}
