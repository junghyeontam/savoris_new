package com.savoris.dto.response;

import com.savoris.constant.StaffRole;
import com.savoris.constant.StaffStatus;
import com.savoris.entity.StaffEntity;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;
import java.util.Collection;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class StaffResponse {
    private Integer id;
    private Integer branchId;
    private String branchName;
    private String code;
    private String fullName;
    private String phone;
    private String email;
    private String username;
    private StaffRole role;
    private StaffStatus status;
    private Integer hourlyRate;
    private LocalDateTime hiredAt;
    private LocalDateTime lastLoginAt;
    // What this account may do; the admin screens build their menu from it
    private java.util.List<String> permissions;
    /** The account must change its password before anything else works */
    private boolean mustChangePassword;

    public static StaffResponse from(StaffEntity entity, String branchName) {
        return from(entity, branchName, com.savoris.security.RolePermissions.of(entity));
    }

    public static StaffResponse from(StaffEntity entity, String branchName,
                                     Collection<com.savoris.security.Permission> permissions) {
        StaffResponse response = new StaffResponse();
        response.setId(entity.getId());
        response.setBranchId(entity.getBranchId());
        response.setBranchName(branchName);
        response.setCode(entity.getCode());
        response.setFullName(entity.getFullName());
        response.setPhone(entity.getPhone());
        response.setEmail(entity.getEmail());
        response.setUsername(entity.getUsername());
        response.setRole(entity.getRole());
        response.setStatus(entity.getStatus());
        response.setHourlyRate(entity.getHourlyRate() != null ? entity.getHourlyRate().intValue() : null);
        response.setHiredAt(entity.getHiredAt());
        response.setLastLoginAt(entity.getLastLoginAt());
        response.setPermissions(permissions.stream().map(Enum::name).sorted().toList());
        response.setMustChangePassword(entity.isMustChangePassword());
        return response;
    }

    public static StaffResponse from(StaffEntity entity,
                                     Collection<com.savoris.security.Permission> permissions) {
        return from(entity, null, permissions);
    }

    public static StaffResponse from(StaffEntity entity) {
        return from(entity, (String) null);
    }
}
