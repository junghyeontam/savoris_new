package com.savoris.entity;

import com.savoris.constant.TableStatus;
import jakarta.persistence.*;
import lombok.*;


@Entity
@EntityListeners(com.savoris.live.LiveEntityListener.class)
@Table(name = "dining_tables", uniqueConstraints = @UniqueConstraint(columnNames = {"area_id", "name"}))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class DiningTableEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "area_id", nullable = false)
    private Integer areaId;

    @Column(nullable = false, length = 20)
    private String name;

    @Column(nullable = false)
    private Integer capacity = 4;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private TableStatus status = TableStatus.AVAILABLE;

    // The waiter serving this table; waiters only see and work on their own tables
    @Column(name = "assigned_waiter_id")
    private Integer assignedWaiterId;
}
