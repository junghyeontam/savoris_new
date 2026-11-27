-- Guests no longer order from a QR code on the table: staff take every order. The token column stays (no data is
-- dropped), it just is not required for new tables any more.
alter table dining_tables alter column qr_token drop not null;
