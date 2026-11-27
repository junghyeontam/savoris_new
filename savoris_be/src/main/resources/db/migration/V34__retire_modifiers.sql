-- V34: Retire menu modifiers/toppings (removed from project scope per owner decision)
-- Preserves V32 Flyway checksum while cleanly removing all modifier tables and data.

DROP TABLE IF EXISTS order_item_modifiers;
DROP TABLE IF EXISTS menu_item_modifier_groups;
DROP TABLE IF EXISTS modifier_options;
DROP TABLE IF EXISTS modifier_groups;
