-- Sync real branch info for CN01-CN04 only where still placeholders (never overwrite user edits)
UPDATE branches
SET name = CASE
        WHEN code = 'CN01' AND name = 'Chi nhánh 01' THEN 'Hoàn Kiếm'
        WHEN code = 'CN02' AND name = 'Chi nhánh 02' THEN 'Cầu Giấy'
        WHEN code = 'CN03' AND name = 'Chi nhánh 03' THEN 'Tây Hồ'
        WHEN code = 'CN04' AND name = 'Chi nhánh 04' THEN 'Long Biên'
        ELSE name
    END,
    address = CASE
        WHEN code = 'CN01' AND address = 'Chưa cập nhật' THEN 'Hoàn Kiếm, Hà Nội'
        WHEN code = 'CN02' AND address = 'Chưa cập nhật' THEN 'Cầu Giấy, Hà Nội'
        WHEN code = 'CN03' AND address = 'Chưa cập nhật' THEN 'Tây Hồ, Hà Nội'
        WHEN code = 'CN04' AND address = 'Chưa cập nhật' THEN 'Long Biên, Hà Nội'
        ELSE address
    END,
    city = CASE
        WHEN code IN ('CN01', 'CN02', 'CN03', 'CN04') AND city = 'Chưa cập nhật' THEN 'Hà Nội'
        ELSE city
    END,
    phone = CASE
        WHEN code = 'CN01' AND (phone IS NULL OR BTRIM(phone) = '') THEN '0243825001'
        WHEN code = 'CN02' AND (phone IS NULL OR BTRIM(phone) = '') THEN '0243825002'
        WHEN code = 'CN03' AND (phone IS NULL OR BTRIM(phone) = '') THEN '0243825003'
        WHEN code = 'CN04' AND (phone IS NULL OR BTRIM(phone) = '') THEN '0243825004'
        ELSE phone
    END,
    updated_at = NOW()
WHERE code IN ('CN01', 'CN02', 'CN03', 'CN04')
  AND (
      name ~ '^Chi nhánh 0[1-4]$'
      OR address = 'Chưa cập nhật'
      OR city = 'Chưa cập nhật'
      OR phone IS NULL
      OR BTRIM(phone) = ''
  );

-- 1. Sync staffs.branch_id & role from any non-CLOSED branch's manager_id (covers both ACTIVE and INACTIVE branches)
UPDATE staffs s
SET branch_id = b.id,
    role = 'BRANCH_MANAGER',
    updated_at = NOW()
FROM (
    SELECT DISTINCT ON (manager_id) id, manager_id
    FROM branches
    WHERE manager_id IS NOT NULL
      AND status <> 'CLOSED'
    ORDER BY manager_id, id DESC
) b
WHERE s.id = b.manager_id
  AND s.status <> 'RESIGNED'
  AND (s.branch_id IS DISTINCT FROM b.id OR s.role <> 'BRANCH_MANAGER');

-- Revoke stale ACTIVE LEGACY_PRIMARY assignments whose branch_id no longer matches staffs.branch_id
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

-- Insert matching ACTIVE LEGACY_PRIMARY BRANCH_MANAGER assignment when missing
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

-- 2. Backfill branches.manager_id where missing, using the branch's active BRANCH_MANAGER not already managing another branch
UPDATE branches b
SET manager_id = picked.staff_id,
    updated_at = NOW()
FROM (
    SELECT DISTINCT ON (s.branch_id) s.branch_id, s.id AS staff_id
    FROM staffs s
    WHERE s.role = 'BRANCH_MANAGER'
      AND s.status = 'ACTIVE'
      AND s.branch_id IS NOT NULL
      AND NOT EXISTS (
          SELECT 1 FROM branches other
          WHERE other.manager_id = s.id
            AND other.status <> 'CLOSED'
      )
    ORDER BY s.branch_id, s.id ASC
) picked
WHERE b.id = picked.branch_id
  AND b.status <> 'CLOSED'
  AND b.manager_id IS NULL;
