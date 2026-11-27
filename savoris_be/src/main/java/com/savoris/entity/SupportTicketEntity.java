package com.savoris.entity;

import com.savoris.constant.SupportTicketStatus;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;

@Entity
@Table(name = "support_tickets")
@Getter
@Setter
@NoArgsConstructor
public class SupportTicketEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "reference_code", nullable = false, unique = true, length = 20)
    private String referenceCode;

    /** SHA-256 (hex) of the guest access token; the token itself is never stored */
    @Column(name = "access_token_hash", nullable = false, length = 64)
    private String accessTokenHash;

    @Column(name = "customer_name", nullable = false, length = 100)
    private String customerName;

    @Column(name = "customer_phone", nullable = false, length = 20)
    private String customerPhone;

    @Column(name = "customer_id")
    private Integer customerId;

    @Column(name = "branch_id")
    private Integer branchId;

    @Column(nullable = false, length = 2000)
    private String issue;

    @Column(name = "conversation_context", length = 4000)
    private String conversationContext;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private SupportTicketStatus status;

    @Column(name = "assigned_staff_id")
    private Integer assignedStaffId;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @Column(name = "resolved_at")
    private LocalDateTime resolvedAt;

    @Column(name = "resolved_by")
    private Integer resolvedBy;
}
