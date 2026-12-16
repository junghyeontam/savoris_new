-- Add registered_branch_id to track which branch created/owns a customer profile
-- and grant OWNER (Quản trị chuỗi) CUSTOMER_MANAGE access for chain-wide & per-branch customer CRUD.

ALTER TABLE customers
    ADD COLUMN IF NOT EXISTS registered_branch_id INTEGER REFERENCES branches(id);

CREATE INDEX IF NOT EXISTS idx_customers_registered_branch
    ON customers(registered_branch_id);

-- Backfill registered_branch_id from earliest order, then earliest reservation
UPDATE customers c
SET registered_branch_id = COALESCE(
    (
        SELECT o.branch_id
        FROM orders o
        WHERE o.customer_id = c.id OR o.guest_phone = c.phone
        ORDER BY o.opened_at ASC, o.id ASC
        LIMIT 1
    ),
    (
        SELECT r.branch_id
        FROM reservations r
        WHERE r.customer_id = c.id OR r.customer_phone = c.phone
        ORDER BY r.reserved_at ASC, r.id ASC
        LIMIT 1
    )
)
WHERE c.registered_branch_id IS NULL;

-- Grant CUSTOMER_MANAGE to OWNER role
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code = 'CUSTOMER_MANAGE'
WHERE r.code = 'OWNER'
ON CONFLICT DO NOTHING;
