package com.savoris.dto.response;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.savoris.entity.AuditLogEntity;
import lombok.*;

import java.time.LocalDateTime;

@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class AuditLogResponse {
    private Integer id;
    private Integer staffId;
    private String staffName;
    private String actorRole;
    private Integer branchId;
    private String action;
    private String entityType;
    private Integer entityId;
    private String oldValue;
    private String newValue;
    private String note;
    private String requestId;
    // Done by the chain owner on this branch's data
    private boolean byOwner;

    @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
    private LocalDateTime createdAt;

    public static AuditLogResponse from(AuditLogEntity e, String staffName) {
        return AuditLogResponse.builder()
            .id(e.getId())
            .staffId(e.getStaffId())
            .staffName(staffName)
            .actorRole(e.getActorRole())
            .branchId(e.getBranchId())
            .action(e.getAction())
            .entityType(e.getEntityType())
            .entityId(e.getEntityId())
            .oldValue(e.getOldValue() != null ? e.getOldValue().toString() : null)
            .newValue(e.getNewValue() != null ? e.getNewValue().toString() : null)
            .note(e.getNote())
            .requestId(e.getRequestId())
            .byOwner(Boolean.TRUE.equals(e.getByOwner()))
            .createdAt(e.getCreatedAt())
            .build();
    }
}
