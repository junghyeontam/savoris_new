-- Consolidate staff roles from 8 to 5 (OWNER, BRANCH_MANAGER, CASHIER, WAITER, KITCHEN):
--   - CASHIER absorbs HOST (Thu ngân & Lễ tân)
--   - KITCHEN absorbs BAR (Bếp & Quầy bar)
--   - OWNER absorbs ACCOUNTANT (Kế toán removed)

-- 1. Grant HOST permissions to CASHIER
insert into role_permissions (role_id, permission_id)
select r.id, p.id
from roles r
join permissions p on p.code in ('RESERVATION_VIEW', 'RESERVATION_MANAGE', 'FLOOR_MANAGE', 'TABLE_ASSIGN')
where r.code = 'CASHIER'
on conflict do nothing;

-- 2. Update role display names
update roles set display_name = 'Thu ngân & Lễ tân' where code = 'CASHIER';
update roles set display_name = 'Bếp & Quầy bar' where code = 'KITCHEN';

-- 3. Migrate staff_role_assignments safely (preserving valid_to > valid_from check)
-- 3a. HOST -> CASHIER: revoke HOST assignment if an active CASHIER assignment already exists in same scope
update staff_role_assignments a
set status = 'REVOKED',
    revoked_at = current_timestamp,
    valid_to = case
        when a.valid_from < current_timestamp and (a.valid_to is null or a.valid_to > current_timestamp)
            then current_timestamp
        else a.valid_to
    end
from roles r_host, roles r_cashier
where a.role_id = r_host.id
  and r_host.code = 'HOST'
  and r_cashier.code = 'CASHIER'
  and a.status = 'ACTIVE'
  and exists (
      select 1 from staff_role_assignments ex
      where ex.staff_id = a.staff_id
        and ex.role_id = r_cashier.id
        and ex.status = 'ACTIVE'
        and ex.scope_type = a.scope_type
        and ex.branch_id is not distinct from a.branch_id
  );

update staff_role_assignments a
set role_id = (select id from roles where code = 'CASHIER')
from roles r_host
where a.role_id = r_host.id
  and r_host.code = 'HOST';

-- 3b. BAR -> KITCHEN: revoke BAR assignment if an active KITCHEN assignment already exists in same scope
update staff_role_assignments a
set status = 'REVOKED',
    revoked_at = current_timestamp,
    valid_to = case
        when a.valid_from < current_timestamp and (a.valid_to is null or a.valid_to > current_timestamp)
            then current_timestamp
        else a.valid_to
    end
from roles r_bar, roles r_kitchen
where a.role_id = r_bar.id
  and r_bar.code = 'BAR'
  and r_kitchen.code = 'KITCHEN'
  and a.status = 'ACTIVE'
  and exists (
      select 1 from staff_role_assignments ex
      where ex.staff_id = a.staff_id
        and ex.role_id = r_kitchen.id
        and ex.status = 'ACTIVE'
        and ex.scope_type = a.scope_type
        and ex.branch_id is not distinct from a.branch_id
  );

update staff_role_assignments a
set role_id = (select id from roles where code = 'KITCHEN')
from roles r_bar
where a.role_id = r_bar.id
  and r_bar.code = 'BAR';

-- 3c. ACCOUNTANT: revoke all active assignments
update staff_role_assignments a
set status = 'REVOKED',
    revoked_at = current_timestamp,
    valid_to = case
        when a.valid_from < current_timestamp and (a.valid_to is null or a.valid_to > current_timestamp)
            then current_timestamp
        else a.valid_to
    end
from roles r_acc
where a.role_id = r_acc.id
  and r_acc.code = 'ACCOUNTANT'
  and a.status = 'ACTIVE';

-- 4. Revoke refresh tokens of any ACCOUNTANT staff
update refresh_tokens rt
set revoked_at = current_timestamp
from staffs s
where rt.staff_id = s.id
  and s.role = 'ACCOUNTANT'
  and rt.revoked_at is null;

-- 5. Migrate staffs table and update staffs_role_check
alter table staffs drop constraint if exists staffs_role_check;

update staffs set role = 'CASHIER' where role = 'HOST';
update staffs set role = 'KITCHEN' where role = 'BAR';
update staffs
set status = 'RESIGNED',
    role = 'KITCHEN',
    branch_id = coalesce(branch_id, (select id from branches order by id limit 1)),
    updated_at = current_timestamp
where role = 'ACCOUNTANT';

alter table staffs add constraint staffs_role_check
    check (role in ('OWNER', 'BRANCH_MANAGER', 'CASHIER', 'WAITER', 'KITCHEN'));

-- 6. Deactivate retired roles and remove their role_permissions (keep roles rows for FK integrity on historical assignments)
delete from role_permissions
where role_id in (select id from roles where code in ('HOST', 'BAR', 'ACCOUNTANT'));

update roles
set active = false
where code in ('HOST', 'BAR', 'ACCOUNTANT');
