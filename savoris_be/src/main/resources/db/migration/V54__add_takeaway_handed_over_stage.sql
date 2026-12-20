-- V54: Add HANDED_OVER takeaway stage for customer receipt confirmation and auto-completion (additive)

alter table orders add column if not exists handed_over_by integer references staffs (id);
alter table orders add column if not exists handed_over_at timestamp(6);
alter table orders add column if not exists customer_confirmed_at timestamp(6);

alter table orders drop constraint if exists orders_takeaway_stage_check;
alter table orders add constraint orders_takeaway_stage_check check (
    takeaway_stage is null or takeaway_stage in (
        'PENDING', 'CONFIRMED', 'PREPARING', 'PACKING',
        'READY_FOR_PICKUP', 'HANDED_OVER', 'COMPLETED', 'CANCELLED', 'REJECTED'
    )
);

create index if not exists idx_orders_handed_over_auto_complete
    on orders (takeaway_stage, handed_over_at)
    where status = 'OPEN' and takeaway_stage = 'HANDED_OVER';
