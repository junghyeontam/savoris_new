-- V37: Remove operational TAKEAWAY_VIEW from ACCOUNTANT.
-- Accountant reconciles takeaway revenue through Invoices (/payments) and Reports (/reports), not operational order screens.

delete from role_permissions rp
using roles r, permissions p
where rp.role_id = r.id
  and rp.permission_id = p.id
  and r.code = 'ACCOUNTANT'
  and p.code = 'TAKEAWAY_VIEW';
