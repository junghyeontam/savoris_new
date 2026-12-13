-- Sync staffs.branch_id and staffs.role for active branch managers already assigned on branches.manager_id
UPDATE staffs s
SET branch_id = b.id,
    role = 'BRANCH_MANAGER',
    updated_at = NOW()
FROM (
    SELECT DISTINCT ON (manager_id) id, manager_id
    FROM branches
    WHERE manager_id IS NOT NULL
      AND status = 'ACTIVE'
    ORDER BY manager_id, id DESC
) b
WHERE s.id = b.manager_id
  AND s.status <> 'RESIGNED'
  AND (s.branch_id IS DISTINCT FROM b.id OR s.role <> 'BRANCH_MANAGER');

-- Revoke stale LEGACY_PRIMARY assignments whose branch_id no longer matches staffs.branch_id
UPDATE staff_role_assignments sra
SET status = 'REVOKED',
    valid_to = NOW(),
    revoked_at = NOW()
FROM staffs s
WHERE sra.staff_id = s.id
  AND sra.source = 'LEGACY_PRIMARY'
  AND sra.status = 'ACTIVE'
  AND s.role = 'BRANCH_MANAGER'
  AND s.branch_id IS NOT NULL
  AND sra.branch_id IS DISTINCT FROM s.branch_id;

-- Insert matching ACTIVE LEGACY_PRIMARY assignment when missing
INSERT INTO staff_role_assignments (staff_id, role_id, scope_type, branch_id, source, status, valid_from, created_at)
SELECT s.id, r.id, 'BRANCH', s.branch_id, 'LEGACY_PRIMARY', 'ACTIVE', NOW(), NOW()
FROM staffs s
JOIN roles r ON r.code = 'BRANCH_MANAGER' AND r.active = TRUE
WHERE s.role = 'BRANCH_MANAGER'
  AND s.status <> 'RESIGNED'
  AND s.branch_id IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM staff_role_assignments sra
      WHERE sra.staff_id = s.id
        AND sra.source = 'LEGACY_PRIMARY'
        AND sra.status = 'ACTIVE'
        AND sra.branch_id = s.branch_id
  );
