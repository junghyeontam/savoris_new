-- V38: Drop unused/retired tables and dead columns (preserves V1-V37 checksums and all active data)

-- 1. Drop FK & dead column on stock_movements before dropping stock_counts
ALTER TABLE stock_movements DROP CONSTRAINT IF EXISTS fk_stock_movements_stock_count_id;
ALTER TABLE stock_movements DROP COLUMN IF EXISTS stock_count_id;

-- 2. Drop 5 completely unused tables
DROP TABLE IF EXISTS stock_count_items;
DROP TABLE IF EXISTS stock_counts;
DROP TABLE IF EXISTS deliveries;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS site_config;

-- 3. Drop 11 dead/retired columns on active tables
ALTER TABLE dining_tables DROP COLUMN IF EXISTS qr_token;
ALTER TABLE order_items DROP COLUMN IF EXISTS ordered_by_guest;
ALTER TABLE order_items DROP COLUMN IF EXISTS void_resolution;
ALTER TABLE orders DROP COLUMN IF EXISTS delivery_address;
ALTER TABLE orders DROP COLUMN IF EXISTS delivery_phone;
ALTER TABLE orders DROP COLUMN IF EXISTS delivery_fee;
ALTER TABLE ingredients DROP COLUMN IF EXISTS lead_time_days;
ALTER TABLE ingredients DROP COLUMN IF EXISTS safety_days;
ALTER TABLE approval_requests DROP COLUMN IF EXISTS decided_on_behalf_of;
ALTER TABLE refresh_tokens DROP COLUMN IF EXISTS device_info;
ALTER TABLE refresh_tokens DROP COLUMN IF EXISTS ip_address;
