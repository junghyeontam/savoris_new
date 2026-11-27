alter table audit_logs add column request_id varchar(100);
create index idx_audit_logs_request_id on audit_logs (request_id) where request_id is not null;
