-- V42: Remove staff work shifts & attendance tracking (accounts represent branch role stations, not personal timesheets)
-- Note: Cashier till sessions (cash_sessions) remain intact.

delete from role_permissions
where permission_id in (select id from permissions where code = 'SHIFT_MANAGE');

delete from permissions
where code = 'SHIFT_MANAGE';

drop table if exists staff_shifts;
drop table if exists shifts;
