-- V45: Consolidate to 4 active staff roles (OWNER, BRANCH_MANAGER, CASHIER, KITCHEN),
-- merge dine-in operational permissions into CASHIER, retire WAITER and obsolete permissions,
-- and standardize role/account display names away from HR employee titles.

-- 1. Grant dine-in order-taking, serving, and void-request permissions to CASHIER
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code IN ('ORDER_TAKE', 'SERVE', 'VOID_REQUEST')
WHERE r.code = 'CASHIER'
ON CONFLICT DO NOTHING;

-- 2. Standardize display names of the 4 active roles
UPDATE roles SET display_name = 'Quản trị chuỗi' WHERE code = 'OWNER';
UPDATE roles SET display_name = 'Quản lý cơ sở' WHERE code = 'BRANCH_MANAGER';
UPDATE roles SET display_name = 'Máy POS Quầy' WHERE code = 'CASHIER';
UPDATE roles SET display_name = 'Màn hình Bếp & Bar' WHERE code = 'KITCHEN';

-- 3. Revoke active WAITER role assignments (preserving valid_to > valid_from check)
UPDATE staff_role_assignments a
SET status = 'REVOKED',
    revoked_at = CURRENT_TIMESTAMP,
    valid_to = CASE
        WHEN a.valid_from < CURRENT_TIMESTAMP AND (a.valid_to IS NULL OR a.valid_to > CURRENT_TIMESTAMP)
            THEN CURRENT_TIMESTAMP
        ELSE a.valid_to
    END
FROM roles r_waiter
WHERE a.role_id = r_waiter.id
  AND r_waiter.code = 'WAITER'
  AND a.status = 'ACTIVE';

-- 4. Remove role_permissions of WAITER and deactivate the WAITER role
DELETE FROM role_permissions
WHERE role_id IN (SELECT id FROM roles WHERE code = 'WAITER');

UPDATE roles
SET active = FALSE
WHERE code = 'WAITER';

-- 5. Remove retired permissions (FLOOR_VIEW_OWN, ORDER_VIEW_OWN, TABLE_ASSIGN, BILL_REQUEST)
DELETE FROM role_permissions
WHERE permission_id IN (
    SELECT id FROM permissions
    WHERE code IN ('FLOOR_VIEW_OWN', 'ORDER_VIEW_OWN', 'TABLE_ASSIGN', 'BILL_REQUEST')
);

DELETE FROM permissions
WHERE code IN ('FLOOR_VIEW_OWN', 'ORDER_VIEW_OWN', 'TABLE_ASSIGN', 'BILL_REQUEST');

-- 6. Revoke/delete refresh tokens belonging to WAITER accounts
DELETE FROM refresh_tokens rt
USING staffs s
WHERE rt.staff_id = s.id
  AND s.role = 'WAITER';

-- 7. Retire WAITER accounts cleanly (preserving audit_logs FK & append-only trigger)
--    StaffServiceImpl hides rows with deleted_at IS NOT NULL from /admin/staff.
ALTER TABLE staffs DROP CONSTRAINT IF EXISTS staffs_role_check;

UPDATE staffs
SET status = 'RESIGNED',
    deleted_at = COALESCE(deleted_at, CURRENT_TIMESTAMP),
    role = 'CASHIER',
    code = LEFT(code, 10) || '_R' || id,
    username = username || '_retired_' || id,
    branch_id = COALESCE(branch_id, (SELECT id FROM branches ORDER BY id LIMIT 1)),
    updated_at = CURRENT_TIMESTAMP
WHERE role = 'WAITER';

ALTER TABLE staffs ADD CONSTRAINT staffs_role_check
    CHECK (role IN ('OWNER', 'BRANCH_MANAGER', 'CASHIER', 'KITCHEN'));

-- 8. Standardize display names of active station/admin accounts
UPDATE staffs SET full_name = 'Quản trị chuỗi', updated_at = CURRENT_TIMESTAMP
WHERE username = 'admin' AND deleted_at IS NULL;

UPDATE staffs SET full_name = 'Quản lý CN01', updated_at = CURRENT_TIMESTAMP
WHERE username = 'quanly' AND deleted_at IS NULL;

UPDATE staffs SET full_name = 'POS Quầy CN01', updated_at = CURRENT_TIMESTAMP
WHERE username = 'thungan' AND deleted_at IS NULL;

UPDATE staffs SET full_name = 'KDS Bếp & Bar CN01', updated_at = CURRENT_TIMESTAMP
WHERE username = 'daubep' AND deleted_at IS NULL;

UPDATE staffs SET full_name = 'Quản lý CN02', updated_at = CURRENT_TIMESTAMP
WHERE username = 'quanly2' AND deleted_at IS NULL;

UPDATE staffs SET full_name = 'POS Quầy CN02', updated_at = CURRENT_TIMESTAMP
WHERE username = 'thungan2' AND deleted_at IS NULL;

UPDATE staffs SET full_name = 'KDS Bếp & Bar CN04', updated_at = CURRENT_TIMESTAMP
WHERE username = 'nguyenvannam' AND role = 'KITCHEN' AND deleted_at IS NULL;

UPDATE staffs SET full_name = 'Quản lý CN04 · Nguyễn Xuân Đạt', updated_at = CURRENT_TIMESTAMP
WHERE username = 'nguyenxuandat' AND role = 'BRANCH_MANAGER' AND deleted_at IS NULL;
