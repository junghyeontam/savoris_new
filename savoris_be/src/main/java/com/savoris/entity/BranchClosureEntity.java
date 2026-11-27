package com.savoris.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDate;
import java.time.LocalDateTime;

/** A whole day the branch does not open (holiday, renovation...) */
@Entity
@Table(name = "branch_closures")
@Getter
@Setter
@NoArgsConstructor
public class BranchClosureEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "branch_id", nullable = false)
    private Integer branchId;

    @Column(name = "closure_date", nullable = false)
    private LocalDate closureDate;

    @Column(length = 200)
    private String reason;

    @Column(name = "created_by")
    private Integer createdBy;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;
}
