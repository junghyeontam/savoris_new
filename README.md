# SAVORIS

Hệ thống quản lý chuỗi nhà hàng **SAVORIS** — nền tảng vận hành hợp nhất cho chuỗi nhà hàng nhiều chi nhánh: website khách hàng, đặt bàn trực tuyến & danh sách chờ, đặt món mang về (Web Takeaway), POS tại bàn & thu ngân, màn hình bếp/bar (KDS realtime), kho nguyên liệu theo lô FEFO & giá vốn bình quân gia quyền, nhân sự & chấm công (kèm Cổng nhân viên độc lập), CRM khách hàng & hội viên, khuyến mãi, báo cáo quản trị, nhật ký kiểm toán bất biến và phân quyền theo **vai trò + phạm vi dữ liệu (`GLOBAL` / `BRANCH`)**.

| Thành phần | Thư mục | Công nghệ chính |
|---|---|---|
| Backend API | [savoris_be](savoris_be) | Spring Boot 4.1.1, Java 17, Spring Security (JWT RS256 3 miền), JPA/Hibernate (`validate`), Flyway (`V1–V52`), SSE & Web Push |
| Frontend SPA | [savoris_fe](savoris_fe) | React 19.2, TypeScript 6.0, Vite 8.3, React Router 7.18, Vitest 5, Playwright, Oxlint |
| Cơ sở dữ liệu | [database](database) | PostgreSQL 16 (Docker), seed ẩn danh (`savoris_dev_seed.sql`) + script khôi phục / xuất / ẩn danh |
| Tài liệu kỹ thuật | [docs](docs) | Từ điển dữ liệu (`V52`), ERD, DBML, ma trận phân quyền, chính sách endpoint, nhật ký nâng cấp |

> Repo này là **monorepo duy nhất**: `savoris_be` và `savoris_fe` là thư mục thường (không phải Git submodule).

## Mục lục

1. [Yêu cầu môi trường (Windows 10/11)](#1-yêu-cầu-môi-trường-windows-1011)
2. [Clone và chạy nhanh](#2-clone-và-chạy-nhanh)
3. [Cập nhật code mới](#3-cập-nhật-code-mới)
4. [Vai trò, phân quyền & 3 miền xác thực](#4-vai-trò-phân-quyền--3-miền-xác-thực)
5. [Tài khoản mẫu](#5-tài-khoản-mẫu)
6. [Kiến trúc Cơ sở dữ liệu (PostgreSQL 16 — Flyway V1–V52)](#6-kiến-trúc-cơ-sở-dữ-liệu-postgresql-16--flyway-v1v52)
7. [Các phân hệ nghiệp vụ & Luồng vận hành chính](#7-các-phân-hệ-nghiệp-vụ--luồng-vận-hành-chính)
8. [Cấu trúc mã nguồn & Tài liệu dự án](#8-cấu-trúc-mã-nguồn--tài-liệu-dự-án)
9. [Cấu hình & Biến môi trường](#9-cấu-hình--biến-môi-trường)
10. [Kiểm thử](#10-kiểm-thử)
11. [Triển khai](#11-triển-khai)
12. [Xử lý sự cố](#12-xử-lý-sự-cố)

---

## 1. Yêu cầu môi trường (Windows 10/11)

| Công cụ | Phiên bản | Ghi chú |
|---|---|---|
| Git | Bất kỳ | Git for Windows kèm sẵn `openssl` (tạo cặp khóa RSA JWT cục bộ) |
| Java JDK | **17+** (đã chạy trên JDK 17 & 25) | Kiểm tra bằng `java -version` |
| Node.js | **20+** (đã chạy trên Node 24) | Kiểm tra bằng `node -v` (`npm` đi kèm) |
| Docker Desktop | Bất kỳ | Chạy PostgreSQL 16 qua `docker compose` |
| Maven | Không cần cài | Dùng Maven Wrapper `savoris_be/mvnw.cmd` |

Không cần cài PostgreSQL trực tiếp trên Windows. Nếu muốn dùng PostgreSQL cài sẵn ngoài Docker: cấu hình `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USERNAME`, `DB_PASSWORD` trong `.env`, tạo sẵn database rỗng `savoris`, rồi nạp seed bằng `psql -f database/seed/savoris_dev_seed.sql`.

---

## 2. Clone và chạy nhanh

```powershell
git clone https://github.com/junghyeontam/savoris_new.git
cd savoris_new
powershell -ExecutionPolicy Bypass -File .\start-local.ps1
```

Ở lần chạy đầu tiên trên máy mới, [start-local.ps1](start-local.ps1) tự động thực hiện tuần tự:

1. Tạo `.env` từ [.env.example](.env.example) với mật khẩu database sinh ngẫu nhiên (file `.env` được git-ignore, **không** commit).
2. Sinh cặp khóa RSA-2048 (`jwt-private.pem`, `jwt-public.pem`) riêng cho máy trong `.local-run/` (được git-ignore, **không** commit).
3. Khởi động PostgreSQL 16 qua `docker compose up -d db` (container mặc định `savoris-postgres`).
4. Tạo database `savoris` và nạp [database/seed/savoris_dev_seed.sql](database/seed/savoris_dev_seed.sql) **chỉ khi database đang rỗng** (không bao giờ xóa hoặc ghi đè dữ liệu hiện có).
5. Build backend bằng `mvnw.cmd`, khởi chạy API tại `http://localhost:8080/api/v1`; cài dependency `npm ci` và khởi chạy Vite dev server tại `http://localhost:5173`.
6. Khi backend khởi động, **Flyway** tự động chạy các migration từ phiên bản seed (`V37`) nối tiếp lên **`V52`**.

Địa chỉ truy cập sau khi khởi động:

| Cổng / Giao diện | URL |
|---|---|
| Website khách hàng (Trang chủ, Chi nhánh, Đặt bàn, Mang về) | <http://localhost:5173> |
| Tài khoản khách hàng & Hội viên | <http://localhost:5173/tai-khoan> |
| Hộp thư hỗ trợ khách hàng | <http://localhost:5173/ho-tro> |
| Cổng nhân viên HR (xem công & thu nhập dự kiến) | <http://localhost:5173/nhan-vien> |
| Đăng nhập Nhân viên vận hành / Quản trị (`/admin/*`) | <http://localhost:5173/nha-hang/dang-nhap> |
| Tài liệu OpenAPI / Swagger UI | <http://localhost:8080/api/v1/swagger-ui/index.html> |

- Dừng backend & frontend: `.\stop-local.ps1` (PostgreSQL vẫn chạy để giữ nguyên dữ liệu).
- Log vận hành local: `.local-run/backend.out.log`, `.local-run/backend.err.log`, `.local-run/frontend.out.log`, `.local-run/frontend.err.log`.

---

## 3. Cập nhật code mới

```powershell
git pull origin main
.\stop-local.ps1
powershell -ExecutionPolicy Bypass -File .\start-local.ps1 -Rebuild
```

Các migration Flyway mới tự chạy khi backend khởi động. Dữ liệu hiện có **không bị xóa**; mọi thay đổi schema đều đi qua migration bổ sung.

> [!IMPORTANT]
> Chuỗi nâng cấp tới **V52** đã chuẩn hóa toàn bộ hệ thống:
> - **4 vai trò vận hành** (`OWNER`, `BRANCH_MANAGER`, `CASHIER`, `KITCHEN`) cùng phân quyền RBAC chặt chẽ theo phạm vi `GLOBAL` / `BRANCH` (`V45`, `V51`).
> - **Phân hệ Nhân sự & Cổng nhân viên HR** độc lập (`V44`, `V46`), tự động khóa truy cập cổng `/nhan-vien` và thu hồi phiên ngay khi nhân viên nghỉ việc.
> - **Siết ca thu ngân, hoàn tiền & SePay** (`V49`): mỗi thu ngân chỉ mở 1 ca két tại một thời điểm, hoàn tiền gắn về `cash_session_id`, chống replay webhook SePay qua `sepay_webhook_events`.
> - **Chuẩn hóa loại đơn & dọn sạch schema** (`V48`, `V50`, `V51`): gỡ bỏ hoàn toàn chuyển kho liên chi nhánh và loại đơn `DELIVERY` cũ (chỉ giữ `DINE_IN` và `TAKEAWAY`), xóa các cột/index dư thừa và bổ sung hot FK index.
> - **Tự động hóa vận hành nền (`V52`)**: tự động chuyển `EXPIRED` cho danh sách chờ bàn (`reservation_waitlist`) quá hạn kèm SSE + audit log, xóa ngay `push_subscriptions` khi đơn mang về kết thúc, và chạy `DataHousekeepingJob` định kỳ 6 giờ dọn token hết hạn/idempotency/push dư thừa.
>
> Sau khi pull code mới, nhân viên đang đăng nhập nên **đăng xuất và đăng nhập lại** để làm mới tập quyền trong token.

---

## 4. Vai trò, phân quyền & 3 miền xác thực

Hệ thống tách biệt hoàn toàn **3 miền JWT RS256 độc lập** để tránh nhầm lẫn ngữ cảnh bảo mật:
1. **Miền Vận hành & Quản trị (`staffs` + `staff_role_assignments`):** Đăng nhập tại `/nha-hang/dang-nhap`, gán vai trò theo phạm vi `GLOBAL` (chuỗi) hoặc `BRANCH` (chi nhánh).
2. **Miền Khách hàng & Hội viên (`customers`):** Token `CUSTOMER_ACCESS` tại `/tai-khoan` để xem lịch sử đơn, điểm tích lũy, đặt bàn và đánh giá món ăn.
3. **Miền Cổng nhân viên HR (`hr_employees`):** Token `EMPLOYEE_ACCESS` tại `/nhan-vien` (đăng nhập bằng mã nhân viên/SĐT + mật khẩu riêng) để tự xem bảng công và thu nhập dự kiến; tự động thu hồi quyền truy cập ngay khi hồ sơ chuyển trạng thái nghỉ việc.

### 4 vai trò vận hành hiện hành

Quyền hạn được kiểm tra Authoritative tại Backend qua `RolePermissions`, `BranchAccessGuard` và `PermissionsAllowedAspect` (frontend chỉ định hình giao diện theo `src/lib/access.ts`):

| Vai trò | Mã (`StaffRole`) | Phạm vi | Trang mặc định | Nhiệm vụ & Quyền hạn chính |
|---|---|---|---|---|
| Quản trị chuỗi | `OWNER` | Toàn chuỗi (`GLOBAL` / `CHAIN_SCOPE`) | `/admin/overview` | Quản lý chi nhánh, nhân sự, xem HR & mở khóa kỳ công (`HR_VIEW`, `HR_PERIOD_UNLOCK`), thực đơn & giá chuỗi, khuyến mãi, đánh giá món, khách hàng & hội viên toàn chuỗi (`CUSTOMER_MANAGE`), xem kho toàn chuỗi & xuất Excel, báo cáo, cài đặt (VAT, phí dịch vụ, VietQR), kiểm toán (**23 quyền**) |
| Quản lý cơ sở | `BRANCH_MANAGER` | Chi nhánh được giao (`BRANCH`) | `/admin/overview` | Điều hành chi nhánh: nhân sự & chấm công (`HR_MANAGE`), kho & nhập hàng (`STOCK_MANAGE`), phê duyệt 2 cấp (giảm giá/hoàn tiền/hủy món), sơ đồ bàn & di chuyển bàn giữa các khu vực, đơn hàng, đặt bàn, KDS, bật/tắt còn món, khách hàng & hỗ trợ CN, báo cáo chi nhánh (**27 quyền**) |
| Máy POS Quầy | `CASHIER` | Chi nhánh được giao (`BRANCH`) | `/admin/pos` | Mở/bán đơn tại bàn (`DINE_IN`) & mang về (`TAKEAWAY`), bưng món (`SERVE`), gửi yêu cầu hủy món (`VOID_REQUEST`), thu tiền đa phương thức (Tiền mặt / Thẻ / VietQR / Split Tender), mở & chốt ca thu ngân, đặt bàn, danh sách chờ (`waitlist`), xếp bàn, tích điểm khách hàng & xử lý hỗ trợ (**19 quyền**) |
| Màn hình Bếp & Bar | `KITCHEN` | Trạm Bếp + Bar tại chi nhánh (`BRANCH`) | `/admin/kitchen` | KDS chung lọc theo `Tất cả / Bếp / Bar` (`KITCHEN_WORK`), nhận chế biến → báo xong, báo sự cố nguyên liệu, bật/tắt còn món realtime tại chi nhánh — không xem giá bán hay doanh thu (**4 quyền**) |

Các vai trò cũ đã ngừng hoạt động (`roles.active = false`, giữ lịch sử đối soát):

| Vai trò cũ | Xử lý |
|---|---|
| `HOST` (Lễ tân) | Gộp vào `CASHIER` (`V39`) |
| `BAR` (Pha chế) | Gộp chung màn hình KDS với `KITCHEN` (`V39`) |
| `ACCOUNTANT` (Kế toán) | Gỡ bỏ; quyền đối soát tài chính & HR thuộc `OWNER`, tài khoản cũ chuyển `RESIGNED` (`V39`) |
| `WAITER` (Phục vụ) | Gộp `ORDER_TAKE`, `SERVE`, `VOID_REQUEST` sang `CASHIER`, tài khoản cũ chuyển `RESIGNED` (`V45`) |

### Nguyên tắc bảo mật & toàn vẹn dữ liệu
- **Phê duyệt tách nhiệm vụ (Separation of Duties):** Các thao tác nhạy cảm (hủy món đã báo bếp, giảm giá vượt ngưỡng chi nhánh, hoàn tiền) đi qua `approval_requests`; hệ thống cấm tự phê duyệt yêu cầu do chính mình tạo.
- **Tính tiền & Snapshot tại Backend:** Toàn bộ giá món, VAT, phí dịch vụ, điểm thưởng, đơn giá nhân công dùng `BigDecimal` / `NUMERIC`; mọi giao dịch lưu snapshot giá/tên/thuế/hệ số lương tại thời điểm phát sinh.
- **Idempotency & Audit Log bất biến:** Giao dịch tiền tệ và thanh toán hỗ trợ header `Idempotency-Key` (`idempotency_records`); bảng `audit_logs` được bảo vệ bởi DB trigger `append-only` (cấm `UPDATE`/`DELETE`).

Chi tiết phân quyền xem thêm tại: [04_ROLE_PERMISSION_MATRIX.md](docs/upgrade/04_ROLE_PERMISSION_MATRIX.md), [09_ENDPOINT_POLICY.md](docs/upgrade/09_ENDPOINT_POLICY.md), [BAO_CAO_PHAN_QUYEN_VA_LUONG_NGHIEP_VU.md](docs/upgrade/BAO_CAO_PHAN_QUYEN_VA_LUONG_NGHIEP_VU.md).

---

## 5. Tài khoản mẫu

Mật khẩu dùng chung cho **toàn bộ** tài khoản mẫu trên môi trường phát triển: `Savoris@Dev2026`

Danh sách tài khoản sẵn có trong seed sau khi backend chạy migration tới **V52**:

| Vai trò | Tên đăng nhập | Chi nhánh | Trạng thái |
|---|---|---|---|
| Quản trị chuỗi (`OWNER`) | `admin` | Toàn chuỗi (`GLOBAL`) | Hoạt động |
| Quản lý cơ sở (`BRANCH_MANAGER`) | `quanly` | CN01 – Hoàn Kiếm | Hoạt động |
| Quản lý cơ sở (`BRANCH_MANAGER`) | `quanly2` | CN02 – Cầu Giấy | Hoạt động |
| Máy POS Quầy (`CASHIER`) | `thungan`, `letan` | CN01 – Hoàn Kiếm | Hoạt động |
| Máy POS Quầy (`CASHIER`) | `thungan2` | CN02 – Cầu Giấy | Hoạt động |
| Màn hình Bếp & Bar (`KITCHEN`) | `daubep`, `phache` | CN01 – Hoàn Kiếm | Hoạt động |

- `ketoan` (`V39`) và `phucvu` (`V45`) đã chuyển sang trạng thái `RESIGNED` và **không thể đăng nhập**.
- **Khách hàng mẫu** (đăng nhập tại `/tai-khoan`): SĐT `0910000001`, `0910000002` (cùng mật khẩu phát triển ở trên).
- Dữ liệu seed đã được ẩn danh hóa qua [database/sanitize.sql](database/sanitize.sql); token phiên, nhật ký kiểm toán và phiếu hỗ trợ không nằm trong seed.

**Khởi tạo trên database trống hoàn toàn (không dùng seed):** đặt `BOOTSTRAP_ENABLED=true` và `BOOTSTRAP_PASSWORD=<mật khẩu tối thiểu 12 ký tự>` khi khởi động backend; `BootstrapDataSeeder` sẽ tự tạo 4 chi nhánh mẫu `CN01`–`CN04` và 4 tài khoản đại diện 4 vai trò (`admin`, `quanly`, `thungan`, `daubep`). Hãy đổi mật khẩu ngay sau lần đăng nhập đầu tiên.

---

## 6. Kiến trúc Cơ sở dữ liệu (PostgreSQL 16 — Flyway V1–V52)

- **Hệ quản trị:** PostgreSQL 16. Schema thuộc quyền quản lý duy nhất của **Flyway** tại [`savoris_be/src/main/resources/db/migration`](savoris_be/src/main/resources/db/migration) (**V1–V52**). Hibernate cấu hình `ddl-auto: validate`, không tự ý chỉnh sửa schema.
- **Quy mô hiện tại (`V52`):** **52 bảng nghiệp vụ đang hoạt động** với **554 cột**, tổ chức thành **9 phân hệ** (+ `flyway_schema_history`; integration test dùng schema riêng `savoris_test`).

### Tổng quan 9 phân hệ CSDL

| # | Phân hệ | Số bảng | Danh sách bảng |
|---|---|---|---|
| 1 | Chi nhánh & Cấu hình hệ thống | 6 | `branches`, `branch_opening_hours`, `branch_closures`, `settings`, `code_sequences`, `stored_images` |
| 2 | Tài khoản vận hành, RBAC & Kiểm toán | 8 | `staffs`, `roles`, `permissions`, `role_permissions`, `staff_role_assignments`, `refresh_tokens`, `audit_logs`, `idempotency_records` |
| 3 | Nhân sự, Chấm công & Bảng lương HR | 4 | `hr_employees`, `hr_work_shifts`, `hr_attendance_records`, `hr_attendance_periods` |
| 4 | Sơ đồ bàn, Đặt bàn & Phiên ăn | 6 | `areas`, `dining_tables`, `reservations`, `reservation_status_history`, `reservation_waitlist`, `dining_sessions` |
| 5 | Thực đơn, Định lượng & Đánh giá | 5 | `menu_categories`, `menu_items`, `branch_menu_items`, `recipes`, `dish_reviews` |
| 6 | Đơn hàng, Bếp & Phê duyệt | 4 | `orders`, `order_items`, `push_subscriptions`, `approval_requests` |
| 7 | Thanh toán, Hoàn tiền, Webhook & Ca thu ngân | 5 | `payments`, `payment_tenders`, `refunds`, `cash_sessions`, `sepay_webhook_events` |
| 8 | Khách hàng, Khuyến mãi & CSKH | 6 | `customers`, `point_transactions`, `promotions`, `promotion_branches`, `support_tickets`, `support_messages` |
| 9 | Kho (FEFO/Giá vốn BQ), Nhập hàng & Công nợ NCC | 8 | `ingredients`, `branch_inventories`, `inventory_batches`, `stock_movements`, `suppliers`, `purchase_orders`, `purchase_order_items`, `supplier_payments` |

Tài liệu thiết kế CSDL chi tiết (đã đồng bộ tới `V52`):
- [Từ điển Dữ liệu (Data Dictionary)](docs/database/savoris_data_dictionary.md)
- [Sơ đồ thực thể kết hợp (ERD Mermaid)](docs/database/savoris_erd.md)
- [Lược đồ DBML](docs/database/savoris_schema.dbml)

### Thay đổi schema gần đây (Flyway `V38–V52`)

| Migration | Nội dung chính |
|---|---|
| [V38](savoris_be/src/main/resources/db/migration/V38__drop_unused_tables_and_columns.sql) | Xóa 5 bảng không còn dùng (`stock_counts`, `stock_count_items`, `deliveries`, `notifications`, `site_config`) và các cột dư thừa |
| [V39](savoris_be/src/main/resources/db/migration/V39__consolidate_roles.sql) | Gộp vai trò 8 → 5 (`HOST → CASHIER`, `BAR → KITCHEN`, gỡ `ACCOUNTANT`) |
| [V40](savoris_be/src/main/resources/db/migration/V40__sync_branch_manager_assignments.sql) | Đồng bộ `staffs.branch_id`/`role` với `branches.manager_id` |
| [V41](savoris_be/src/main/resources/db/migration/V41__sync_branches_data_and_managers.sql) | Đồng bộ thông tin CN01–CN04 (Hoàn Kiếm, Cầu Giấy, Tây Hồ, Long Biên – Hà Nội) và quản lý chi nhánh |
| [V42](savoris_be/src/main/resources/db/migration/V42__remove_staff_shifts.sql) | Gỡ bỏ bảng `staff_shifts`/`shifts` cũ và quyền `SHIFT_MANAGE` (giữ nguyên `cash_sessions`) |
| [V43](savoris_be/src/main/resources/db/migration/V43__drop_table_waiter_assignment.sql) | Xóa `dining_tables.assigned_waiter_id` (POS quầy phục vụ toàn bộ bàn trong chi nhánh) |
| [V44](savoris_be/src/main/resources/db/migration/V44__add_hr_employees_and_attendance.sql) | Tạo phân hệ Nhân sự & Chấm công (`hr_employees`, `hr_work_shifts`, `hr_attendance_records`, `hr_attendance_periods`), cấp quyền `HR_*`, seed ca mẫu `Ca Sáng` |
| [V45](savoris_be/src/main/resources/db/migration/V45__consolidate_4_roles_and_cleanup.sql) | Chuẩn hóa xuống **4 vai trò** (`OWNER`, `BRANCH_MANAGER`, `CASHIER`, `KITCHEN`), chuyển quyền bàn sang `CASHIER`, vô hiệu hóa `WAITER` |
| [V46](savoris_be/src/main/resources/db/migration/V46__hr_payroll_snapshot_and_vnd_rounding.sql) | Bổ sung `shift_work_units_snapshot` vào `hr_attendance_records` và làm tròn tiền công VND |
| [V47](savoris_be/src/main/resources/db/migration/V47__customer_branch_and_owner_access.sql) | Thêm `customers.registered_branch_id`, backfill từ lịch sử đơn/đặt bàn sớm nhất; cấp `CUSTOMER_MANAGE` cho `OWNER` |
| [V48](savoris_be/src/main/resources/db/migration/V48__cleanup_unused_tables_and_columns.sql) | Gỡ bỏ chuyển kho liên chi nhánh (`stock_transfers`, `stock_transfer_items`), `purchase_order_receipts`, cột chết trên `orders`/`staffs`/`support_tickets` và AI sender cũ `ASSISTANT` |
| [V49](savoris_be/src/main/resources/db/migration/V49__cash_session_and_refund_hardening.sql) | Ràng buộc duy nhất 1 ca mở mỗi thu ngân (`uq_cash_sessions_open_cashier`), thêm `refunds.cash_session_id`, tạo bảng `sepay_webhook_events` chống trùng webhook |
| [V50](savoris_be/src/main/resources/db/migration/V50__cleanup_legacy_columns_and_add_hot_fk_indexes.sql) | Xóa cột chết (`stock_movements.related_branch_id`, `branches.open_time`/`close_time`, `roles.system_role`), bỏ `TRANSFER_IN`/`TRANSFER_OUT`, dọn 2 index trùng Hibernate và bổ sung 8 hot FK index |
| [V51](savoris_be/src/main/resources/db/migration/V51__retire_delivery_type_and_tighten_assignment_scopes.sql) | Chuẩn hóa dữ liệu cũ `DELIVERY` → `TAKEAWAY`, siết `orders.type` chỉ còn `DINE_IN`/`TAKEAWAY`, xóa `staff_role_assignments.scope_id` và siết phạm vi gán quyền còn `GLOBAL`/`BRANCH` |
| [V52](savoris_be/src/main/resources/db/migration/V52__add_housekeeping_indexes.sql) | Bổ sung 4 index phục vụ dọn dẹp dữ liệu hết hạn (`refresh_tokens`, `idempotency_records`, `push_subscriptions`, `reservation_waitlist`) |

### Script quản trị database

```powershell
# Khôi phục seed vào database trống (tự bỏ qua nếu database đã có bảng)
.\database\restore-db.ps1                       # Nạp vào DB_NAME trong .env (mặc định savoris)
.\database\restore-db.ps1 -DbName savoris_dev2  # Hoặc nạp vào một database mới khác

# Xuất bản seed mới từ database đang chạy (ẩn danh hóa trên bản sao tạm qua database/sanitize.sql)
.\database\export-seed.ps1
```

Ảnh món ăn được phục vụ dạng tĩnh tại `savoris_fe/public/images` (`/images/...`), không nhúng vào DB. Ảnh QR ngân hàng/upload dùng Cloudinary khi cấu hình `CLOUDINARY_URL`; nếu để trống, QR ngân hàng được lưu trong bảng `stored_images`.

---

## 7. Các phân hệ nghiệp vụ & Luồng vận hành chính

1. **Website Khách hàng, Đặt bàn & Hàng chờ (`Waitlist`):**
   - Duyệt thực đơn theo từng chi nhánh, xem giờ mở cửa theo ngày/lịch đóng cửa đặc biệt, đặt bàn trực tuyến có tính sức chứa khung giờ (`reservation_slot_minutes`, `reservation_capacity`).
   - Hàng chờ khách vãng lai (`reservation_waitlist`) hỗ trợ gọi khách khi có bàn trống và tự động chuyển `EXPIRED` sau 240 phút (mặc định `WAITLIST_EXPIRE_MINUTES=240`) kèm phát sự kiện SSE và ghi `audit_logs`.
2. **Đặt món Mang về (`Web Takeaway`) & Thanh toán Hybrid VietQR/SePay:**
   - Luồng chi tiết tại [TAKEAWAY_ORDER.md](docs/TAKEAWAY_ORDER.md): kiểm tra trạng thái mở cửa & công suất bếp (`kitchen_capacity`), tạo mã QR chuyển khoản VietQR theo đơn.
   - Hỗ trợ webhook SePay tự động gạch nợ (`sepay_webhook_events` đảm bảo idempotent theo `sepay_tx_id`) hoặc thu ngân xác nhận tay tại quầy.
   - Khách hàng theo dõi trạng thái đơn trực tiếp tại `/don-mang-ve/:token` và nhận thông báo Web Push (VAPID); bản ghi `push_subscriptions` được tự động xóa ngay khi đơn chuyển trạng thái kết thúc (`COMPLETED`/`CANCELLED`).
3. **POS Tại bàn, Sơ đồ bàn & Màn hình Bếp/Bar (`KDS`):**
   - Sơ đồ bàn phân theo khu vực (`areas`), hỗ trợ ghép/tách/đổi bàn kể cả di chuyển bàn giữa các khu vực, khóa thao tác gọi món khi chi nhánh đóng cửa hoặc hết hạn lịch mở cửa.
   - KDS phân trạm Bếp/Bar, cập nhật trạng thái món realtime qua SSE; khi Bếp hoặc Quản lý bật/tắt trạng thái còn món tại chi nhánh (`branch_menu_items`), cập nhật được đẩy live tức thì sang POS và website khách hàng.
4. **Thu ngân, Ca két tiền & Phê duyệt 2 cấp:**
   - Quy trình mở/chốt ca thu ngân (`cash_sessions`) có đối soát tiền mặt đầu ca – thu/chi/hoàn tiền trong ca – tiền bàn giao thực tế.
   - Hỗ trợ thanh toán gộp nhiều phương thức (`payment_tenders`: tiền mặt, thẻ, chuyển khoản/QR, đổi điểm).
   - Yêu cầu giảm giá vượt ngưỡng chi nhánh, hủy món đã nấu, hoặc hoàn tiền đi qua hàng đợi phê duyệt 2 cấp (`approval_requests`), không cho phép tự duyệt.
5. **Kho nguyên liệu (FEFO & Giá vốn BQ) & Nhập hàng:**
   - 3 tab vận hành gọn (`Tồn kho`, `Nhập hàng`, `Lịch sử xuất / nhập`), trừ kho tự động theo định lượng món (`recipes`) và lô hạn sử dụng gần nhất (FEFO).
   - Hỗ trợ nhập hàng trực tiếp 1 bước (`POST /purchase-orders/direct-receive`) cập nhật giá vốn bình quân gia quyền, theo dõi công nợ NCC, nhập nguyên liệu hàng loạt và xuất Excel toàn chuỗi (cho `OWNER`) hoặc theo chi nhánh.
6. **Nhân sự, Chấm công & Cổng nhân viên (`/nhan-vien`):**
   - Quản lý hồ sơ nhân viên độc lập (`hr_employees`, hình thức `PER_SHIFT` hoặc `HOURLY`), ca làm mẫu (`hr_work_shifts`), điểm danh ngày có lưu snapshot đơn giá & hệ số công (`hr_attendance_records`), chốt/mở khóa kỳ công tháng (`hr_attendance_periods`).
   - Hỗ trợ bật/tắt quyền truy cập Cổng nhân viên 1 chạm và tự động khóa tài khoản cổng + thu hồi quyền khi nhân viên nghỉ việc.
7. **CRM Hội viên, Khuyến mãi, Đánh giá, CSKH & Housekeeping nền:**
   - Quản lý hạng thành viên (`BRONZE` → `DIAMOND`), tích/tiêu điểm theo hóa đơn, áp mã khuyến mãi theo phạm vi chuỗi/chi nhánh, kiểm duyệt đánh giá món (`dish_reviews`), hộp thư CSKH (`support_tickets`/`support_messages`).
   - Các job nền tự động: `ReservationExpiryJob` (xử lý hết hạn đặt bàn `PENDING`, `NO_SHOW`, `Waitlist` quá giờ, đơn mang về quá hạn thanh toán) và `DataHousekeepingJob` (chạy định kỳ mỗi 6 giờ dọn token hết hạn/thu hồi, bản ghi idempotency hết hạn và push subscription dư thừa).

---

## 8. Cấu trúc mã nguồn & Tài liệu dự án

```text
savoris_new/
├─ savoris_be/                                # Backend Spring Boot 4.1 (Java 17)
│  ├─ src/main/java/com/savoris/
│  │  ├─ controller/                          # REST API (/api/v1/...)
│  │  ├─ service/ + service/impl/             # Nghiệp vụ, transaction, tính tiền, FEFO, chấm công, audit
│  │  ├─ security/                            # JWT RS256 3 miền, RolePermissions, BranchAccessGuard, HR portal auth
│  │  ├─ entity/ repository/ dto/             # JPA Entity, Spring Data JPA Repository, DTO Request/Response
│  │  ├─ constant/                            # Enum nghiệp vụ & chuẩn hóa SĐT Việt Nam (@VietnamesePhone)
│  │  ├─ payment/                             # VietQR & SePay webhook
│  │  ├─ live/ notification/                  # SSE LiveEvents, Web Push (VAPID), Expiry & DataHousekeepingJob
│  │  └─ configuration/ exception/            # Cấu hình hệ thống, BootstrapDataSeeder, xử lý lỗi chuẩn hóa
│  ├─ src/main/resources/
│  │  ├─ application.yml                      # Cấu hình runtime & tham số nghiệp vụ mặc định
│  │  └─ db/migration/                        # Flyway V1–V52
│  └─ src/test/java/com/savoris/              # Integration tests chạy trên PostgreSQL thật (schema savoris_test)
├─ savoris_fe/                                # Frontend React 19 + TypeScript + Vite 8
│  └─ src/
│     ├─ pages/                               # Trang công khai, Đặt bàn, Mang về, Tài khoản KH, Cổng NV, POS, Kho
│     ├─ admin/                               # 21 màn hình quản trị /admin/* (Overview, Orders, Floor, Kitchen, Billing, HR...)
│     ├─ components/                          # Header/Footer, PublicErrorBoundary, Dialog, Toast góc trên phải
│     ├─ api/                                 # HTTP client (/api/v1), SSE hooks & TypeScript contracts
│     └─ lib/                                 # Guard hiển thị theo quyền (access.ts), định dạng tiền/ngày, SĐT
├─ database/                                  # savoris_dev_seed.sql (V37) + restore-db / export-seed / sanitize
├─ docs/                                      # Tài liệu dự án
│  ├─ TAKEAWAY_ORDER.md                       # Đặc tả luồng đặt món mang về & VietQR/SePay
│  ├─ database/                               # savoris_data_dictionary.md, savoris_erd.md, savoris_schema.dbml
│  └─ upgrade/                                # 01–09 (Audit, Roadmap, RBAC Matrix, API Spec, Endpoint Policy, UPGRADE_PROGRESS.md)
├─ docker-compose.yml                         # Container PostgreSQL 16 (savoris-postgres)
└─ start-local.ps1 / stop-local.ps1           # Script khởi chạy / dừng đồng bộ môi trường local Windows
```

---

## 9. Cấu hình & Biến môi trường

Các biến môi trường được mô tả trong [.env.example](.env.example) và [application.yml](savoris_be/src/main/resources/application.yml):

| Biến | Nhóm | Ý nghĩa |
|---|---|---|
| `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | DB | Kết nối PostgreSQL (`start-local.ps1` tự ghép `DB_URL` từ `DB_HOST`, `DB_PORT`, `DB_NAME`) |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_CONTAINER` | Local | Tham số cho `docker-compose.yml`, `start-local.ps1` và các script trong `database/` |
| `BACKEND_PORT` / `PORT` | Server | Cổng backend (mặc định `8080`, context path `/api/v1`) |
| `JWT_PRIVATE_KEY_PATH`, `JWT_PUBLIC_KEY_PATH` | Bảo mật | Đường dẫn `file:/...` tới cặp khóa RSA ký/xác minh JWT |
| `JWT_ACCESS_TOKEN_EXPIRATION`, `JWT_REFRESH_TOKEN_EXPIRATION` | Bảo mật | Thời hạn token access (mặc định `3600` giây) và refresh (`604800` giây) |
| `CORS_ALLOWED_ORIGINS` | CORS | Danh sách origin frontend được phép gọi API |
| `BOOTSTRAP_ENABLED`, `BOOTSTRAP_PASSWORD` | Khởi tạo | Tự seed 4 chi nhánh & 4 tài khoản mẫu khi DB trống hoàn toàn (`>= 12` ký tự) |
| `CLOUDINARY_URL` | Media | Upload ảnh thực đơn/cửa hàng (để trống = tắt, QR ngân hàng fallback vào DB) |
| `SEPAY_API_KEY` | Thanh toán | API key xác thực webhook SePay tự gạch nợ (`Authorization: Apikey <key>`) |
| `TAKEAWAY_PAYMENT_TIMEOUT_MINUTES` | Vận hành | Thời hạn tự hủy đơn mang về chưa thanh toán (mặc định `30` phút) |
| `WAITLIST_EXPIRE_MINUTES` | Vận hành | Thời hạn tự chuyển `EXPIRED` cho hàng chờ walk-in quá giờ (mặc định `240` phút) |
| `HOUSEKEEPING_INTERVAL_MS`, `HOUSEKEEPING_INITIAL_DELAY_MS` | Housekeeping | Chu kỳ và độ trễ khởi động job dọn dữ liệu (mặc định `21600000` ms = 6 giờ / `120000` ms) |
| `HOUSEKEEPING_REVOKED_TOKEN_DAYS`, `HOUSEKEEPING_IDEMPOTENCY_DAYS`, `HOUSEKEEPING_TERMINAL_PUSH_HOURS` | Housekeeping | Thời gian lưu giữ token đã thu hồi (`7` ngày), idempotency (`7` ngày), push subscription đơn kết thúc (`24` giờ) |
| `VITE_API_BASE_URL` | Frontend | URL backend khi build/deploy production (dev dùng Vite proxy `/api/v1` → `127.0.0.1:8080`) |

> [!CAUTION]
> Tuyệt đối không commit `.env`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.jks`, `_keys_backup/`, `.local-run/`. Trên môi trường server thật, mọi mật khẩu, khóa RSA và API key phải được truyền qua biến môi trường hoặc secret manager của hạ tầng triển khai.

---

## 10. Kiểm thử

Backend chạy integration test trên **PostgreSQL thật ở schema cô lập `savoris_test`** (Flyway tự dựng và reset sạch schema `savoris_test` ở mỗi lượt test, **không bao giờ đụng vào schema `public`**).

```powershell
# 1. Backend integration tests (nạp .env để lấy đúng DB_PORT/DB_USERNAME/DB_PASSWORD)
. .\database\_common.ps1; Import-DotEnv
$env:TEST_DB_URL = "jdbc:postgresql://localhost:$($env:DB_PORT)/$($env:DB_NAME)?currentSchema=savoris_test"
cd savoris_be
.\mvnw.cmd -B test

# 2. Frontend lint, typecheck, unit/component tests & build
cd ..\savoris_fe
npm ci
npm run lint        # oxlint
npm run typecheck   # tsc --noEmit -p tsconfig.app.json
npm test            # vitest run
npm run build       # tsc -b && vite build

# 3. Frontend E2E (Playwright - cần DB/BE/FE đang chạy hoặc cấu hình sẵn)
npm run test:e2e
```

Kết quả kiểm thử xác nhận trên phiên bản **`V52`**:
- **Backend (`mvnw.cmd -B test`):** **217 test chạy, 216 pass, 0 lỗi, 0 failure, 1 skip có chủ đích (`PeakLoadTest`)**.
- **Frontend (`oxlint` + `tsc` + `vitest` + `vite build`):** **39/39 file — 150/150 test pass**, `oxlint` 0 lỗi, `typecheck` 0 lỗi, `vite build` thành công.

---

## 11. Triển khai

- **Backend:** Đóng gói bằng [savoris_be/Dockerfile](savoris_be/Dockerfile) (build context `savoris_be/`, Java 17, múi giờ `Asia/Ho_Chi_Minh`) hoặc [savoris_be/Procfile](savoris_be/Procfile). Cần cung cấp `PORT`, `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, `JWT_PRIVATE_KEY_PATH`, `JWT_PUBLIC_KEY_PATH`, `CORS_ALLOWED_ORIGINS` (và `SEPAY_API_KEY` / `CLOUDINARY_URL` nếu kích hoạt). Flyway tự động migrate khi ứng dụng khởi động.
- **Frontend:** Triển khai tĩnh hoặc trên Vercel (thư mục output `dist/`, cấu hình rewrite SPA tại [savoris_fe/vercel.json](savoris_fe/vercel.json)); đặt biến môi trường build `VITE_API_BASE_URL` trỏ về URL backend `/api/v1` (hoặc gốc API theo cấu hình client).

---

## 12. Xử lý sự cố

| Triệu chứng | Nguyên nhân & Cách xử lý |
|---|---|
| `Docker is not running` | Mở Docker Desktop trước khi chạy `.\start-local.ps1` |
| Xung đột cổng `5432`, `5433`, `8080`, `5173` | Dừng tiến trình đang chiếm cổng hoặc cập nhật `DB_PORT` / `BACKEND_PORT` trong `.env` |
| Backend không khởi động | Kiểm tra chi tiết tại `.local-run/backend.err.log` và `.local-run/backend.out.log` |
| Test backend báo lỗi `28P01 password authentication failed` | Chưa nạp `.env` hoặc sai `DB_PORT` trong `TEST_DB_URL`: chạy đúng chuỗi lệnh ở [mục 10](#10-kiểm-thử) |
| Báo thiếu quyền hoặc lỗi dữ liệu sau khi `git pull` | Chạy `.\start-local.ps1 -Rebuild` để áp dụng Flyway migration mới, sau đó đăng xuất & đăng nhập lại |
| Quên mật khẩu DB hoặc cần dựng lại DB Docker sạch hoàn toàn | Xem mật khẩu trong `.env`; hoặc chạy `docker compose down -v` *(lưu ý: lệnh này xóa dữ liệu volume Docker của dự án local)* rồi chạy lại `.\start-local.ps1` |
