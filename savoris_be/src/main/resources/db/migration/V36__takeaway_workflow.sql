-- V36: Takeaway order workflow lifecycle, pickup scheduling, idempotency, and takeaway RBAC permissions (additive)

alter table orders add column if not exists pickup_at timestamp(6);
alter table orders add column if not exists takeaway_stage varchar(30);
alter table orders add column if not exists confirmed_by integer references staffs (id);
alter table orders add column if not exists confirmed_at timestamp(6);
alter table orders add column if not exists packed_by integer references staffs (id);
alter table orders add column if not exists packed_at timestamp(6);
alter table orders add column if not exists ready_for_pickup_at timestamp(6);
alter table orders add column if not exists order_source varchar(20) not null default 'POS';
alter table orders add column if not exists idempotency_key varchar(100);

alter table orders drop constraint if exists orders_takeaway_stage_check;
alter table orders add constraint orders_takeaway_stage_check check (
    takeaway_stage is null or takeaway_stage in (
        'PENDING', 'CONFIRMED', 'PREPARING', 'PACKING',
        'READY_FOR_PICKUP', 'COMPLETED', 'CANCELLED', 'REJECTED'
    )
);

alter table orders drop constraint if exists orders_order_source_check;
alter table orders add constraint orders_order_source_check check (
    order_source in ('POS', 'WEB_TAKEAWAY')
);

create unique index if not exists uq_orders_web_idempotency
    on orders (branch_id, idempotency_key)
    where idempotency_key is not null;

create index if not exists idx_orders_branch_type_status
    on orders (branch_id, type, status, opened_at);

-- Backfill existing takeaway orders safely
update orders
set order_source = 'WEB_TAKEAWAY'
where public_token is not null and order_source = 'POS';

update orders
set takeaway_stage = case
    when status = 'AWAITING_PAYMENT' then 'PENDING'
    when status = 'OPEN' then 'CONFIRMED'
    when status = 'COMPLETED' then 'COMPLETED'
    when status = 'CANCELLED' then 'CANCELLED'
    else 'PENDING'
end
where type = 'TAKEAWAY' and takeaway_stage is null;

-- Add least-privilege permissions for takeaway order operations
insert into permissions (code, description) values
    ('TAKEAWAY_VIEW', 'View takeaway orders and preparation/payment progress within assigned scope'),
    ('TAKEAWAY_MANAGE', 'Accept, confirm, reject, pack, and mark takeaway orders ready for pickup')
on conflict (code) do nothing;

insert into role_permissions (role_id, permission_id)
select r.id, p.id
from (values
    ('OWNER', 'TAKEAWAY_VIEW'),
    ('BRANCH_MANAGER', 'TAKEAWAY_VIEW'),
    ('BRANCH_MANAGER', 'TAKEAWAY_MANAGE'),
    ('HOST', 'TAKEAWAY_VIEW'),
    ('HOST', 'TAKEAWAY_MANAGE'),
    ('WAITER', 'TAKEAWAY_VIEW'),
    ('CASHIER', 'TAKEAWAY_VIEW'),
    ('CASHIER', 'TAKEAWAY_MANAGE'),
    ('ACCOUNTANT', 'TAKEAWAY_VIEW')
) as grant_map(role_code, permission_code)
join roles r on r.code = grant_map.role_code
join permissions p on p.code = grant_map.permission_code
on conflict (role_id, permission_id) do nothing;
