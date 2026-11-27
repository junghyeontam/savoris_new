# Database Design Audit

## Hiện trạng

Schema được quản lý bằng Flyway V1–V23. Baseline schema test PostgreSQL 16: 38 table, 79 FK, 30 unique constraint, 256 check constraint và 99 index.

Nhóm bảng hiện có:

- Organization/staff: `branches`, `areas`, `dining_tables`, `staffs`, `shifts`, `staff_shifts`.
- Menu/order: `menu_categories`, `menu_items`, `branch_menu_items`, `orders`, `order_items`, `recipes`.
- Payment/customer: `payments`, `customers`, `point_transactions`, `promotions`, `promotion_branches`.
- Inventory/supply: `ingredients`, `branch_inventories`, `stock_movements`, `stock_counts`, `suppliers`, `purchase_orders`.
- Platform: `refresh_tokens`, `audit_logs`, `notifications`, `push_subscriptions`, `settings`, `approval_requests`, `cash_sessions`.

## Thiết kế additive đề xuất

Phase 1 thêm role/permission/assignment mà không xóa `staffs.role`; backfill assignment từ role + branch hiện tại, chạy dual-read có kiểm thử, sau đó mới deprecate cột cũ ở phase riêng.

Các phase sau ưu tiên:

- `regions`, `branch_operating_hours`, `branch_holidays`.
- `dining_sessions`, `dining_session_tables`, reservation status/table history.
- `invoices`, `invoice_items`, `payment_allocations`, `refunds`, cash movements.
- unit conversion, inventory batch/reservation/transaction, recipe version snapshot.
- purchase request/receipt và stock transfer state history.
- customer identity/address/loyalty account/voucher usage/review/support ticket.

Quy tắc: tiền dùng numeric/BigDecimal; transaction snapshot không phụ thuộc giá hiện tại; mutation nhạy cảm có optimistic/pessimistic locking hoặc unique/idempotency key phù hợp; lịch sử append-only; soft delete chỉ ở master data; không clean schema ứng dụng.
