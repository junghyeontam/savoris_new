-- V43: Remove per-table waiter assignment (branch waiter station accounts serve all tables in their branch)
DROP INDEX IF EXISTS idx_dining_tables_waiter;
ALTER TABLE dining_tables DROP COLUMN IF EXISTS assigned_waiter_id;
