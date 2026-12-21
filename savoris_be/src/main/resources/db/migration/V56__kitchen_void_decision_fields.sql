-- V56: Track kitchen confirmation/rejection of cashier void requests on order_items (additive)

alter table order_items add column if not exists void_decided_by integer references staffs (id);
alter table order_items add column if not exists void_decided_at timestamp(6);
alter table order_items add column if not exists void_decision varchar(20);
alter table order_items add column if not exists void_reject_reason varchar(255);
