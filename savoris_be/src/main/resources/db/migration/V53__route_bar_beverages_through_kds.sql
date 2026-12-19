-- V53: Route BAR station items (beverages and bar-prepared desserts) through the KDS Bar queue
-- instead of auto-completing as counter ready-made items.

UPDATE menu_items
SET needs_kitchen = true,
    updated_at = CURRENT_TIMESTAMP
WHERE station = 'BAR'
  AND needs_kitchen = false
  AND deleted_at IS NULL;

-- Move any currently open, unserved BAR items that skipped KDS because needs_kitchen=false
-- (and had no recipe stock deducted up front) back into the active KDS PENDING queue.
UPDATE order_items oi
SET needs_kitchen = true,
    status = 'PENDING',
    ready_at = NULL,
    updated_at = CURRENT_TIMESTAMP
FROM orders o
WHERE o.id = oi.order_id
  AND o.status IN ('OPEN', 'AWAITING_PAYMENT')
  AND oi.station = 'BAR'
  AND oi.needs_kitchen = false
  AND oi.status = 'READY'
  AND oi.served_by IS NULL
  AND NOT EXISTS (
      SELECT 1
      FROM stock_movements sm
      WHERE sm.order_id = o.id
        AND sm.type = 'SALE_DEDUCT'
        AND EXISTS (
            SELECT 1
            FROM recipes r
            WHERE r.menu_item_id = oi.menu_item_id
              AND r.ingredient_id = sm.ingredient_id
        )
  );
