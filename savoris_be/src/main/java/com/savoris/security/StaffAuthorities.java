package com.savoris.security;

import com.savoris.constant.StaffStatus;
import com.savoris.entity.StaffEntity;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

/** The Spring authorities of an account: one per permission, plus ROLE_&lt;role&gt; for logs and tooling */
public final class StaffAuthorities {

    private StaffAuthorities() {
    }

    public static List<GrantedAuthority> of(StaffEntity staff) {
        List<GrantedAuthority> authorities = new ArrayList<>();
        RolePermissions.of(staff).forEach(p -> authorities.add(new SimpleGrantedAuthority(p.name())));
        authorities.add(new SimpleGrantedAuthority("ROLE_" + staff.getRole().name()));
        return authorities;
    }

    public static List<GrantedAuthority> of(
        StaffEntity staff,
        Collection<Permission> permissions,
        Collection<String> roleCodes
    ) {
        List<GrantedAuthority> authorities = new ArrayList<>();
        permissions.forEach(p -> authorities.add(new SimpleGrantedAuthority(p.name())));
        roleCodes.forEach(role -> authorities.add(new SimpleGrantedAuthority("ROLE_" + role)));
        // Migration/backward-compatibility safety: a malformed empty role list must not create ROLE_null.
        if (roleCodes.isEmpty() && staff.getRole() != null) {
            authorities.add(new SimpleGrantedAuthority("ROLE_" + staff.getRole().name()));
        }
        return authorities;
    }

    /** Locked and resigned accounts lose access at once, even with a token that has not expired yet */
    public static boolean canSignIn(StaffEntity staff) {
        return staff.getStatus() != StaffStatus.RESIGNED && staff.getStatus() != StaffStatus.LOCKED;
    }
}
