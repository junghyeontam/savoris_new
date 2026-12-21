-- Remove Bar KDS workflow: beverages/drinks are served directly at the counter and never appear on the Kitchen screen.
UPDATE menu_items
SET needs_kitchen = FALSE
WHERE station = 'BAR' AND needs_kitchen = TRUE;

UPDATE order_items
SET needs_kitchen = FALSE,
    status = 'READY',
    ready_at = COALESCE(ready_at, NOW())
WHERE station = 'BAR'
  AND status IN ('PENDING', 'COOKING');
