-- V33: Customer account authentication & dish reviews/ratings (additive)

ALTER TABLE customers
    ADD COLUMN IF NOT EXISTS password_hash VARCHAR(255),
    ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMP;

CREATE TABLE IF NOT EXISTS dish_reviews (
    id                SERIAL PRIMARY KEY,
    menu_item_id      INT           NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
    customer_id       INT           NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    rating            SMALLINT      NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment           VARCHAR(1000),
    verified_purchase BOOLEAN       NOT NULL DEFAULT FALSE,
    hidden            BOOLEAN       NOT NULL DEFAULT FALSE,
    moderated_by      INT           REFERENCES staffs(id),
    created_at        TIMESTAMP     NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMP     NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_dish_reviews_customer_dish UNIQUE (menu_item_id, customer_id)
);

CREATE INDEX IF NOT EXISTS idx_dish_reviews_menu_visible
    ON dish_reviews (menu_item_id, hidden, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_dish_reviews_customer
    ON dish_reviews (customer_id);
