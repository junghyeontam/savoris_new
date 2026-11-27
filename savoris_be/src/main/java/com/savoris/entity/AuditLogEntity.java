package com.savoris.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import com.fasterxml.jackson.databind.JsonNode;

import java.time.LocalDateTime;

@Entity
// Append-only: rows are never updated or deleted (the database refuses it too)
@org.hibernate.annotations.Immutable
@Table(name = "audit_logs", indexes = {
    @Index(columnList = "entity_type, entity_id"),
    @Index(columnList = "branch_id, created_at")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AuditLogEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "staff_id")
    private Integer staffId;

    @Column(name = "branch_id")
    private Integer branchId;

    @Column(nullable = false, length = 50)
    private String action;

    @Column(name = "entity_type", nullable = false, length = 50)
    private String entityType;

    @Column(name = "entity_id", nullable = false)
    private Integer entityId;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "old_value", columnDefinition = "JSON")
    private JsonNode oldValue;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "new_value", columnDefinition = "JSON")
    private JsonNode newValue;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "actor_role", length = 30)
    private String actorRole;

    // Something the chain owner did on a branch's data
    @Builder.Default
    @Column(name = "by_owner", nullable = false)
    private Boolean byOwner = false;

    @Column(length = 500)
    private String note;

    @Column(name = "request_id", length = 100)
    private String requestId;
}
