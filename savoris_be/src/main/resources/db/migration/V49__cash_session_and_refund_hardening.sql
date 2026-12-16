-- Harden cash sessions, refund session attribution, and SePay webhook replay tracking
CREATE UNIQUE INDEX IF NOT EXISTS uq_cash_sessions_open_cashier
    ON cash_sessions (cashier_id) WHERE closed_at IS NULL;

ALTER TABLE refunds
    ADD COLUMN IF NOT EXISTS cash_session_id INTEGER REFERENCES cash_sessions(id);

CREATE INDEX IF NOT EXISTS idx_refunds_cash_session
    ON refunds (cash_session_id);

CREATE TABLE IF NOT EXISTS sepay_webhook_events (
    id BIGSERIAL PRIMARY KEY,
    sepay_tx_id BIGINT NOT NULL UNIQUE,
    reference_code VARCHAR(100),
    order_code VARCHAR(50),
    transfer_amount NUMERIC(14, 0) NOT NULL,
    outcome VARCHAR(40) NOT NULL,
    received_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
