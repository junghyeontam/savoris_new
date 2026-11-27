-- SEC-002: V18 set every staff password to one publicly known value. V18 is applied and immutable, so this
-- migration does not touch it: it flags every account still holding exactly that hash, and the application then
-- lets such an account do nothing but change its password (see PasswordChangeGate). No account is locked and no
-- password is rewritten here.

alter table staffs add column must_change_password boolean not null default false;
alter table staffs add column password_changed_at timestamp(6);

update staffs
set must_change_password = true
where password_hash = '$2b$10$Q.hyJr/iwUpfBuGNrd/HceOx7tQgscvMRZC33ZxdReCje6nISF0p.';
