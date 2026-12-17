# SAVORIS – Sơ đồ Cơ sở dữ liệu (ERD)

> **Nguồn:** Flyway migrations `V1__init.sql` → `V52__add_housekeeping_indexes.sql` (PostgreSQL).  
> **Tổng số bảng đang hoạt động:** **52 bảng nghiệp vụ** (554 cột, chia thành 9 phân hệ; đã loại bỏ các bảng/cột bị gỡ ở `V34`, `V38`, `V42`, `V43`, `V48`, `V50`, `V51`).  
> **File DBML đầy đủ cột & index (dùng cho [dbdiagram.io](https://dbdiagram.io/d)):** [`savoris_schema.dbml`](./savoris_schema.dbml)

---

## 1. Chi nhánh, Cấu hình & Phân quyền (Branch & Staff RBAC)

```mermaid
erDiagram
  branches ||--o{ branch_opening_hours : "co khung gio"
  branches ||--o{ branch_closures : "ngay dong cua"
  branches ||--o{ settings : "cau hinh"
  branches ||--o{ code_sequences : "sinh ma"
  branches ||--o{ staffs : "nhan vien chinh"
  staffs o|--o{ branches : "quan ly (manager_id)"
  staffs o|--o{ branch_closures : "tao"
  staffs o|--o{ settings : "cap nhat"
  staffs o|--o{ stored_images : "cap nhat"

  staffs ||--o{ staff_role_assignments : "duoc gan vai tro"
  roles ||--o{ staff_role_assignments : "ap dung"
  branches o|--o{ staff_role_assignments : "pham vi chi nhanh"
  roles ||--o{ role_permissions : "so huu"
  permissions ||--o{ role_permissions : "thuoc"

  staffs ||--o{ refresh_tokens : "phien dang nhap"

  branches o|--o{ audit_logs : "nhat ky"
  staffs o|--o{ audit_logs : "thuc hien"
  staffs ||--o{ idempotency_records : "chong trung lap"
```

---

## 1b. Nhân sự, Chấm công & Bảng lương HR (`V44`–`V46`)

```mermaid
erDiagram
  branches ||--o{ hr_employees : "nhan su co so"
  branches ||--o{ hr_work_shifts : "ca lam mau"
  branches ||--o{ hr_attendance_records : "diem danh"
  hr_employees ||--o{ hr_attendance_records : "cham cong"
  hr_work_shifts ||--o{ hr_attendance_records : "theo ca"
  staffs o|--o{ hr_attendance_records : "quan ly cham"
  branches ||--o{ hr_attendance_periods : "chot ky cong"
  staffs o|--o{ hr_attendance_periods : "chot / mo khoa"
```

---

## 2. Sơ đồ bàn, Đặt bàn & Phiên ăn (Floor, Reservation & Dining Session)

```mermaid
erDiagram
  branches ||--o{ areas : "chua khu vuc"
  areas ||--o{ dining_tables : "chua ban"

  branches ||--o{ reservations : "nhan dat ban"
  dining_tables o|--o{ reservations : "gan ban"
  customers o|--o{ reservations : "dat"
  staffs o|--o{ reservations : "tao"
  reservations ||--o{ reservation_status_history : "lich su trang thai"
  staffs o|--o{ reservation_status_history : "thay doi"

  branches ||--o{ reservation_waitlist : "danh sach cho"
  staffs o|--o{ reservation_waitlist : "tao"

  branches ||--o{ dining_sessions : "phien an"
  dining_tables ||--o{ dining_sessions : "phuc vu tai ban"
  reservations o|--o{ dining_sessions : "check-in tu"
  dining_sessions o|--o{ reservations : "lien ket phien"
  staffs o|--o{ dining_sessions : "mo/dong phien"
```

---

## 3. Thực đơn, Đơn hàng & Bếp/Quầy bar (Menu, Orders & Kitchen)

```mermaid
erDiagram
  menu_categories ||--o{ menu_items : "phan loai"
  branches ||--o{ branch_menu_items : "ban tai chi nhanh"
  menu_items ||--o{ branch_menu_items : "gia/tinh trang rieng"
  menu_items ||--o{ recipes : "dinh luong"
  ingredients ||--o{ recipes : "nguyen lieu"
  menu_items ||--o{ dish_reviews : "danh gia"
  customers ||--o{ dish_reviews : "viet danh gia"

  branches ||--o{ orders : "so huu don"
  dining_tables o|--o{ orders : "phuc vu ban"
  dining_sessions o|--o{ orders : "thuoc phien an"
  reservations o|--o{ orders : "tu dat ban"
  customers o|--o{ orders : "khach hang"
  promotions o|--o{ orders : "ap dung KM"
  staffs o|--o{ orders : "mo/dong/xac nhan/dong goi"

  orders ||--|{ order_items : "chi tiet mon"
  menu_items ||--o{ order_items : "snapshot mon"
  staffs o|--o{ order_items : "nau/phuc vu/bao su co/huy"
  orders ||--o{ push_subscriptions : "thong bao web takeaway"
```

---

## 4. Thanh toán, Hoàn tiền, Phê duyệt & Ca thu ngân (Payments, Refunds & Approvals)

```mermaid
erDiagram
  orders ||--o| payments : "thanh toan 1-1"
  payments ||--o{ payment_tenders : "tach phuong thuc (split tender)"
  payments ||--o{ refunds : "hoan tien"
  orders ||--o{ refunds : "don hoan"
  branches ||--o{ refunds : "chi nhanh"

  branches ||--o{ approval_requests : "pham vi duyet"
  orders o|--o{ approval_requests : "don lien quan"
  order_items o|--o{ approval_requests : "huy mon"
  payments o|--o{ approval_requests : "hoan thanh toan"
  refunds o|--o{ approval_requests : "yeu cau hoan"
  approval_requests o|--o{ refunds : "phe duyet"
  staffs ||--o{ approval_requests : "yeu cau / phe duyet"

  branches ||--o{ cash_sessions : "ca thu ngan"
  staffs ||--o{ cash_sessions : "thu ngan mo ca"
  cash_sessions o|--o{ refunds : "hoan tien trong ca"
```

> `sepay_webhook_events` lưu độc lập mã giao dịch SePay (`sepay_tx_id`) và `order_code` để chống replay webhook thanh toán ngân hàng (`V49`).

---

## 5. Khách hàng, Khuyến mãi & Chăm sóc khách hàng (CRM & Support)

```mermaid
erDiagram
  branches o|--o{ customers : "chi nhanh dang ky"
  customers ||--o{ point_transactions : "bien dong diem"
  orders o|--o{ point_transactions : "phat sinh tu don"

  promotions ||--o{ promotion_branches : "ap dung tai"
  branches ||--o{ promotion_branches : "chi nhanh ap dung"

  customers o|--o{ support_tickets : "lien ket CRM"
  branches o|--o{ support_tickets : "chi nhanh xu ly"
  staffs o|--o{ support_tickets : "phu trach / giai quyet"
  support_tickets ||--o{ support_messages : "tin nhan"
  staffs o|--o{ support_messages : "nhan vien phan hoi"
```

---

## 6. Kho, Nhập hàng & Giá vốn (Inventory, Supply & Costing)

```mermaid
erDiagram
  branches ||--o{ branch_inventories : "ton kho"
  ingredients ||--o{ branch_inventories : "so du & gia von BQ"

  branches ||--o{ inventory_batches : "lo hang FEFO"
  ingredients ||--o{ inventory_batches : "nguyen lieu"
  purchase_orders o|--o{ inventory_batches : "nhap tu PO"

  branches ||--o{ stock_movements : "xuat/nhap kho"
  ingredients ||--o{ stock_movements : "nguyen lieu"
  orders o|--o{ stock_movements : "tru kho theo don"
  purchase_orders o|--o{ stock_movements : "nhap kho PO"

  suppliers ||--o{ purchase_orders : "cung cap"
  branches ||--o{ purchase_orders : "dat mua"
  purchase_orders ||--|{ purchase_order_items : "chi tiet PO"
  ingredients ||--o{ purchase_order_items : "nguyen lieu"
  purchase_orders ||--o{ supplier_payments : "thanh toan cong no NCC"
  suppliers ||--o{ supplier_payments : "nha cung cap"
```

---

## Ghi chú thiết kế quan trọng

- **Phân quyền (RBAC):** `staff_role_assignments` + `roles` + `permissions` + `role_permissions` là nguồn quyền chính thức; các cột `staffs.role` và `staffs.branch_id` giữ lại cho tương thích ngược. Hiện có **4 vai trò đang hoạt động** sau `V45`: `OWNER`, `BRANCH_MANAGER`, `CASHIER`, `KITCHEN` (`WAITER`, `HOST`, `BAR`, `ACCOUNTANT` có `active = false`).
- **Tách biệt Tài khoản trạm vs Nhân sự HR:** `staffs` phục vụ đăng nhập hệ thống/máy trạm; `hr_employees`, `hr_work_shifts`, `hr_attendance_records`, `hr_attendance_periods` quản lý nhân sự thực tế, chấm công và bảng lương (`V44`–`V46`).
- **Snapshot giao dịch & tiền tệ:** `order_items` lưu `item_name`, `unit_price`, `unit_cost_snapshot`; `hr_attendance_records` lưu snapshot ca và mức lương; mọi cột tiền tệ dùng `numeric` (`BigDecimal`).
- **Audit bất biến:** `audit_logs` có trigger `audit_logs_no_update` chặn `UPDATE`/`DELETE`.
- **Các bảng đã gỡ bỏ:** `modifier_groups`, `modifier_options`, `menu_item_modifier_groups`, `order_item_modifiers` (`V34`); `stock_counts`, `stock_count_items`, `deliveries`, `notifications`, `site_config` (`V38`); `shifts`, `staff_shifts` (`V42`); `purchase_order_receipts`, `stock_transfers`, `stock_transfer_items` (`V48`).
- **Dọn cột & tối ưu index (`V50`–`V52`):** `V50` gỡ `stock_movements.related_branch_id`, `branches.open_time`/`close_time`, `roles.system_role`, xóa 2 index trùng và bổ sung 8 index cho các khóa ngoại truy vấn nóng. `V51` quy đổi 2 đơn `DELIVERY` lịch sử sang `TAKEAWAY`, khóa `orders.type` chỉ còn `DINE_IN`/`TAKEAWAY`, gỡ `staff_role_assignments.scope_id` và khóa `scope_type` chỉ còn `GLOBAL`/`BRANCH`. `V52` bổ sung 3 index thời gian cho dọn dẹp tự động `refresh_tokens` (`expires_at`, `revoked_at`) và `idempotency_records` (`created_at`).
