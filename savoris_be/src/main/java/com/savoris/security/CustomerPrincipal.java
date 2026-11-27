package com.savoris.security;

/**
 * Distinct principal type for authenticated customer accounts so customer JWTs can never be
 * confused with staff Integer principals in guards, Authz, or PasswordChangeGate.
 */
public record CustomerPrincipal(Integer customerId, String phone) {
}
