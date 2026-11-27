-- Phase 5 – Loyalty tiers on customers (derived from cumulative total_spent, additive + backfilled).

alter table customers add column tier varchar(20) not null default 'BRONZE';
alter table customers add constraint customers_tier_check
    check (tier in ('BRONZE', 'SILVER', 'GOLD', 'PLATINUM'));

update customers set tier = case
    when total_spent >= 10000000 then 'PLATINUM'
    when total_spent >= 5000000 then 'GOLD'
    when total_spent >= 1000000 then 'SILVER'
    else 'BRONZE'
end;
