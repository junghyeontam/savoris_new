-- Anonymises a COPY of the SAVORIS database before it is published as the shared dev seed.
-- Run only against the temporary database created by database/export-seed.ps1 (never the real one).
-- psql variable required: dev_password  (the shared development password for every seeded account)
\set ON_ERROR_STOP on
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1) Drop runtime/session data and anything holding tokens, request bodies or personal conversations.
TRUNCATE refresh_tokens, idempotency_records, audit_logs, support_messages, support_tickets
    RESTART IDENTITY;
DO $$
BEGIN
    IF to_regclass('public.push_subscriptions') IS NOT NULL THEN EXECUTE 'TRUNCATE push_subscriptions RESTART IDENTITY'; END IF;
    IF to_regclass('public.notifications') IS NOT NULL THEN EXECUTE 'TRUNCATE notifications RESTART IDENTITY'; END IF;
END $$;

-- 2) Replace every credential with the documented shared dev password (bcrypt, accepted by Spring Security).
UPDATE staffs
   SET password_hash = crypt(:'dev_password', gen_salt('bf', 10)),
       must_change_password = false,
       password_changed_at = now(),
       last_login_at = NULL;
UPDATE customers SET password_hash = crypt(:'dev_password', gen_salt('bf', 10)), last_login_at = NULL;

-- 3) Anonymise personal data.
UPDATE staffs
   SET email = username || '@savoris.local',
       phone = '0900000' || lpad(id::text, 3, '0'),
       full_name = CASE WHEN username ~ '^(admin|ketoan|quanly|letan|phucvu|thungan|daubep|phache)$' THEN full_name
                        ELSE 'Nhân viên ' || username END;
UPDATE customers
   SET full_name = 'Khách hàng ' || id,
       phone = '0910000' || lpad(id::text, 3, '0'),
       email = NULL;
UPDATE orders
   SET guest_name = CASE WHEN guest_name IS NULL OR guest_name = '' THEN guest_name ELSE 'Khách lẻ' END,
       guest_phone = CASE WHEN guest_phone IS NULL OR guest_phone = '' THEN guest_phone ELSE '0920000000' END,
       note = NULL,
       public_token = encode(gen_random_bytes(16), 'hex');
-- Delivery columns were dropped in V38; only anonymise them on older schemas that still have them.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'delivery_phone') THEN
        EXECUTE $q$UPDATE orders
            SET delivery_phone = CASE WHEN delivery_phone IS NULL OR delivery_phone = '' THEN delivery_phone ELSE '0920000000' END,
                delivery_address = CASE WHEN delivery_address IS NULL OR delivery_address = '' THEN delivery_address ELSE 'Địa chỉ mẫu' END$q$;
    END IF;
END $$;
UPDATE reservations
   SET customer_name = 'Khách đặt bàn ' || id,
       customer_phone = '0930000' || lpad(id::text, 3, '0'),
       note = NULL;
UPDATE cash_sessions SET note = NULL;

-- 4) The extension was only needed for hashing.
DROP EXTENSION pgcrypto;
