-- V51: Package 2 cleanup
-- (2a) Migrate historical DELIVERY orders to TAKEAWAY (preserving all financial & payment snapshots) and restrict orders.type to DINE_IN | TAKEAWAY.
-- (2b) Drop unused staff_role_assignments.scope_id and restrict scope_type to GLOBAL | BRANCH.

-- 1. Reclassify historical DELIVERY orders to TAKEAWAY with matching takeaway_stage
UPDATE orders
SET type = 'TAKEAWAY',
    takeaway_stage = COALESCE(
        takeaway_stage,
        CASE status
            WHEN 'COMPLETED' THEN 'COMPLETED'
            WHEN 'CANCELLED' THEN 'CANCELLED'
            WHEN 'AWAITING_PAYMENT' THEN 'PENDING'
            ELSE 'CONFIRMED'
        END
    )
WHERE type = 'DELIVERY';

ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_type_check;
ALTER TABLE orders ADD CONSTRAINT orders_type_check
    CHECK (type IN ('DINE_IN', 'TAKEAWAY'));

-- 2. Tighten staff_role_assignments scope model to GLOBAL and BRANCH only
DELETE FROM staff_role_assignments
WHERE scope_type NOT IN ('GLOBAL', 'BRANCH');

ALTER TABLE staff_role_assignments DROP CONSTRAINT IF EXISTS staff_role_assignments_scope_check;
ALTER TABLE staff_role_assignments DROP COLUMN IF EXISTS scope_id;

ALTER TABLE staff_role_assignments ADD CONSTRAINT staff_role_assignments_scope_check
    CHECK (
        (scope_type = 'GLOBAL' AND branch_id IS NULL)
        OR (scope_type = 'BRANCH' AND branch_id IS NOT NULL)
    );
