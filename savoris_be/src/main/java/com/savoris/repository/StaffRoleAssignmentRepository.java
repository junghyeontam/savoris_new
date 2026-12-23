package com.savoris.repository;

import com.savoris.constant.AssignmentStatus;
import com.savoris.entity.StaffRoleAssignmentEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

public interface StaffRoleAssignmentRepository extends JpaRepository<StaffRoleAssignmentEntity, Integer> {

    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = "role")
    List<StaffRoleAssignmentEntity> findByStaffIdOrderByIdDesc(Integer staffId);

    Optional<StaffRoleAssignmentEntity> findFirstByStaffIdAndSourceAndStatusOrderByIdDesc(
        Integer staffId,
        String source,
        AssignmentStatus status
    );

    List<StaffRoleAssignmentEntity> findByStaffIdAndSourceAndStatus(
        Integer staffId,
        String source,
        AssignmentStatus status
    );

    @Query(value = """
        select distinct p.code
        from staff_role_assignments a
        join roles r on r.id = a.role_id and r.active = true
        join role_permissions rp on rp.role_id = r.id
        join permissions p on p.id = rp.permission_id
        where a.staff_id = :staffId
          and a.status = 'ACTIVE'
          and a.valid_from <= :now
          and (a.valid_to is null or a.valid_to > :now)
          and (a.scope_type = 'GLOBAL' or (a.scope_type = 'BRANCH' and a.branch_id is not null))
        """, nativeQuery = true)
    List<String> findActivePermissionCodes(@Param("staffId") Integer staffId, @Param("now") LocalDateTime now);

    @Query(value = """
        select distinct p.code
        from staff_role_assignments a
        join roles r on r.id = a.role_id and r.active = true
        join role_permissions rp on rp.role_id = r.id
        join permissions p on p.id = rp.permission_id
        where a.staff_id = :staffId
          and a.status = 'ACTIVE'
          and a.valid_from <= :now
          and (a.valid_to is null or a.valid_to > :now)
          and (a.scope_type = 'GLOBAL' or (a.scope_type = 'BRANCH' and a.branch_id = :branchId))
        """, nativeQuery = true)
    List<String> findActivePermissionCodesAtBranch(
        @Param("staffId") Integer staffId,
        @Param("branchId") Integer branchId,
        @Param("now") LocalDateTime now
    );

    @Query(value = """
        select distinct p.code
        from staff_role_assignments a
        join roles r on r.id = a.role_id and r.active = true
        join role_permissions rp on rp.role_id = r.id
        join permissions p on p.id = rp.permission_id
        where a.staff_id = :staffId
          and a.scope_type = 'GLOBAL'
          and a.status = 'ACTIVE'
          and a.valid_from <= :now
          and (a.valid_to is null or a.valid_to > :now)
        """, nativeQuery = true)
    List<String> findActiveGlobalPermissionCodes(@Param("staffId") Integer staffId, @Param("now") LocalDateTime now);

    @Query(value = """
        select distinct r.code
        from staff_role_assignments a
        join roles r on r.id = a.role_id and r.active = true
        where a.staff_id = :staffId
          and a.status = 'ACTIVE'
          and a.valid_from <= :now
          and (a.valid_to is null or a.valid_to > :now)
          and (a.scope_type = 'GLOBAL' or (a.scope_type = 'BRANCH' and a.branch_id is not null))
        """, nativeQuery = true)
    List<String> findActiveRoleCodes(@Param("staffId") Integer staffId, @Param("now") LocalDateTime now);

    @Query(value = """
        select distinct r.code
        from staff_role_assignments a
        join roles r on r.id = a.role_id and r.active = true
        where a.staff_id = :staffId
          and a.status = 'ACTIVE'
          and a.valid_from <= :now
          and (a.valid_to is null or a.valid_to > :now)
          and (a.scope_type = 'GLOBAL' or (a.scope_type = 'BRANCH' and a.branch_id = :branchId))
        """, nativeQuery = true)
    List<String> findActiveRoleCodesAtBranch(
        @Param("staffId") Integer staffId,
        @Param("branchId") Integer branchId,
        @Param("now") LocalDateTime now
    );

    @Query(value = """
        select count(*)
        from staff_role_assignments a
        join roles r on r.id = a.role_id and r.active = true
        where a.staff_id = :staffId
          and a.status = 'ACTIVE'
          and a.valid_from <= :now
          and (a.valid_to is null or a.valid_to > :now)
          and (a.scope_type = 'GLOBAL' or (a.scope_type = 'BRANCH' and a.branch_id is not null))
        """, nativeQuery = true)
    long countActiveAssignments(@Param("staffId") Integer staffId, @Param("now") LocalDateTime now);

    @Query(value = """
        select count(distinct a.branch_id)
        from staff_role_assignments a
        join roles r on r.id = a.role_id and r.active = true
        where a.staff_id = :staffId
          and a.scope_type = 'BRANCH'
          and a.status = 'ACTIVE'
          and a.valid_from <= :now
          and (a.valid_to is null or a.valid_to > :now)
        """, nativeQuery = true)
    long countActiveBranchScopes(@Param("staffId") Integer staffId, @Param("now") LocalDateTime now);

    @Query(value = """
        select distinct a.branch_id
        from staff_role_assignments a
        join roles r on r.id = a.role_id and r.active = true
        join role_permissions rp on rp.role_id = r.id
        join permissions p on p.id = rp.permission_id
        where a.staff_id = :staffId
          and a.scope_type = 'BRANCH'
          and a.status = 'ACTIVE'
          and a.valid_from <= :now
          and (a.valid_to is null or a.valid_to > :now)
          and p.code = :permissionCode
        order by a.branch_id
        """, nativeQuery = true)
    List<Integer> findActiveBranchIdsForPermission(
        @Param("staffId") Integer staffId,
        @Param("permissionCode") String permissionCode,
        @Param("now") LocalDateTime now
    );
}
