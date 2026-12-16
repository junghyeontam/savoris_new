-- V48: Remove retired inter-branch stock transfers, write-only PO receipts,
-- AI assistant support handoff remnants, and dead unmapped columns.

-- 1. Drop FK & column on inventory_batches before dropping stock_transfers
ALTER TABLE inventory_batches DROP CONSTRAINT IF EXISTS fk_inventory_batches_transfer;
ALTER TABLE inventory_batches DROP COLUMN IF EXISTS stock_transfer_id;

-- 2. Drop 3 unused/retired tables
DROP TABLE IF EXISTS stock_transfer_items;
DROP TABLE IF EXISTS stock_transfers;
DROP TABLE IF EXISTS purchase_order_receipts;

-- 3. Drop 6 dead/retired columns on active tables
ALTER TABLE orders DROP COLUMN IF EXISTS bill_requested_at;
ALTER TABLE orders DROP COLUMN IF EXISTS bill_requested_by;
ALTER TABLE orders DROP COLUMN IF EXISTS guest_count;
ALTER TABLE staffs DROP COLUMN IF EXISTS hourly_rate;
ALTER TABLE staffs DROP COLUMN IF EXISTS hired_at;
ALTER TABLE support_tickets DROP COLUMN IF EXISTS conversation_context;

-- 4. Remove retired ASSISTANT sender type from support_messages
DELETE FROM support_messages WHERE sender_type = 'ASSISTANT';
ALTER TABLE support_messages DROP CONSTRAINT IF EXISTS support_messages_sender_check;
ALTER TABLE support_messages ADD CONSTRAINT support_messages_sender_check
    CHECK (sender_type IN ('CUSTOMER', 'STAFF'));
