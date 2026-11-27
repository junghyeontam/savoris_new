package com.savoris.security;

import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

/**
 * Scope-aware checks for {@code @PreAuthorize} (bean name {@code authz}). Spring authorities are the union of every
 * active assignment, so {@code hasAuthority('MENU_MANAGE')} alone is also true for a permission granted at one
 * branch. Chain-wide resources (the master menu, promotions, chain settings...) must come from a GLOBAL assignment.
 */
@Component("authz")
@RequiredArgsConstructor
public class Authz {

    private final BranchAccessGuard branchAccessGuard;

    /** The signed-in staff holds this permission through a chain-wide (GLOBAL) assignment */
    public boolean global(String permission) {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !(authentication.getPrincipal() instanceof Integer staffId)) {
            return false;
        }
        return branchAccessGuard.hasGlobal(staffId, Permission.valueOf(permission));
    }
}
