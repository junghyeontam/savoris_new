-- V50: Package 1 schema cleanup (retired stock transfer column/types, legacy branch timestamps, unused roles.system_role)
-- and add missing indexes on hot foreign keys + drop 2 duplicate Hibernate-named indexes.

-- 1. Remove retired inter-branch stock transfer remnants from stock_movements
UPDATE stock_movements
SET type = 'ADJUSTMENT',
    note = COALESCE(note || ' [migrated from ' || type || ']', 'Migrated from ' || type)
WHERE type IN ('TRANSFER_IN', 'TRANSFER_OUT');

ALTER TABLE stock_movements DROP CONSTRAINT IF EXISTS fk_stock_movements_related_branch_id;
ALTER TABLE stock_movements DROP COLUMN IF EXISTS related_branch_id;

ALTER TABLE stock_movements DROP CONSTRAINT IF EXISTS stock_movements_type_check;
ALTER TABLE stock_movements ADD CONSTRAINT stock_movements_type_check
    CHECK (type IN ('IMPORT', 'EXPORT_USAGE', 'EXPORT_KITCHEN', 'WASTE', 'ADJUSTMENT'));

-- 2. Remove legacy timestamp columns on branches (superseded by branch_opening_hours)
ALTER TABLE branches DROP COLUMN IF EXISTS open_time;
ALTER TABLE branches DROP COLUMN IF EXISTS close_time;

-- 3. Remove unused roles.system_role flag
ALTER TABLE roles DROP COLUMN IF EXISTS system_role;

-- 4. Drop 2 duplicate auto-named indexes (already covered by idx_audit_logs_branch_time & idx_reservations_branch_time)
DROP INDEX IF EXISTS idxkeniqbigney008bn9mabcdmw4;
DROP INDEX IF EXISTS idxp0ldv3p1evo4wnsbxfyv05415;

-- 5. Add leading indexes on hot foreign keys for query & join performance
CREATE INDEX IF NOT EXISTS idx_order_items_menu_item_id ON order_items (menu_item_id);
CREATE INDEX IF NOT EXISTS idx_reservations_customer_id ON reservations (customer_id);
CREATE INDEX IF NOT EXISTS idx_approval_requests_order_id ON approval_requests (order_id);
CREATE INDEX IF NOT EXISTS idx_refunds_order_id ON refunds (order_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_order_id ON stock_movements (order_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_ingredient_id ON stock_movements (ingredient_id);
CREATE INDEX IF NOT EXISTS idx_point_transactions_order_id ON point_transactions (order_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_staff_id ON audit_logs (staff_id);
