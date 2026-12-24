# SAVORIS

Hệ thống quản lý chuỗi nhà hàng **SAVORIS** — nền tảng vận hành hợp nhất cho chuỗi nhà hàng nhiều chi nhánh: website khách hàng, đặt bàn trực tuyến & danh sách chờ, đặt món mang về (Web Takeaway + VietQR/SePay), lưu lịch sử khách chưa đăng nhập (`localStorage`) & đồng bộ trạng thái realtime (SSE), POS tại bàn & thu ngân, màn hình bếp (KDS realtime), kho nguyên liệu theo lô FEFO & giá vốn bình quân gia quyền, nhân sự & chấm công (kèm Cổng nhân viên độc lập), CRM khách hàng & hội viên, khuyến mãi, báo cáo quản trị, nhật ký kiểm toán bất biến và phân quyền theo **vai trò + phạm vi dữ liệu (`GLOBAL` / `BRANCH`)**.

| Thành phần | Thư mục | Công nghệ chính |
|---|---|---|
| Backend API | [savoris_be](savoris_be) | Spring Boot 4.1.1, Java 25, Spring Security (JWT RS256 3 miền), JPA/Hibernate (`validate`), Flyway (`V1–V57`), SSE & Web Push |
| Frontend SPA | [savoris_fe](savoris_fe) | React 19.2, TypeScript 6.0, Vite 8.3, React Router 7.18, Vitest 5, Playwright, Oxlint |
| Cơ sở dữ liệu | [database](database) | PostgreSQL 16 (Docker), seed ẩn danh (`savoris_dev_seed.sql`) + script khôi phục / xuất / ẩn danh |
| Tài liệu kỹ thuật | [docs](docs) | Từ điển dữ liệu, ERD, DBML, ma trận phân quyền, chính sách endpoint, nhật ký nâng cấp |

> Repo này là **monorepo duy nhất**: `savoris_be` và `savoris_fe` là thư mục thường (không phải Git submodule).

## Mục lục

1. [Yêu cầu môi trường (Windows 10/11)](#1-yêu-cầu-môi-trường-windows-1011)
2. [Clone và chạy nhanh](#2-clone-và-chạy-nhanh)
3. [Cập nhật code mới](#3-cập-nhật-code-mới)
4. [Vai trò, phân quyền & 3 miền xác thực](#4-vai-trò-phân-quyền--3-miền-xác-thực)
5. [Tài khoản mẫu](#5-tài-khoản-mẫu)
6. [Kiến trúc Cơ sở dữ liệu (PostgreSQL 16 — Flyway V1–V57)](#6-kiến-trúc-cơ-sở-dữ-liệu-postgresql-16--flyway-v1v57)
7. [Các phân hệ nghiệp vụ & Luồng vận hành chính](#7-các-phân-hệ-nghiệp-vụ--luồng-vận-hành-chính)
8. [Hướng dẫn sử dụng theo từng vai trò](#8-hướng-dẫn-sử-dụng-theo-từng-vai-trò)
9. [Cấu trúc mã nguồn & Tài liệu dự án](#9-cấu-trúc-mã-nguồn--tài-liệu-dự-án)
10. [Cấu hình & Biến môi trường](#10-cấu-hình--biến-môi-trường)
11. [Kiểm thử](#11-kiểm-thử)
12. [Triển khai](#12-triển-khai)
13. [Xử lý sự cố](#13-xử-lý-sự-cố)

---

## 1. Yêu cầu môi trường (Windows 10/11)

| Công cụ | Phiên bản | Ghi chú |
|---|---|---|
| Git | Bất kỳ | Git for Windows kèm sẵn `openssl` (tạo cặp khóa RSA JWT cục bộ) |
| Java JDK | **25+** (đã chạy trên JDK 25) | Kiểm tra bằng `java -version` |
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
6. Khi backend khởi động, **Flyway** tự động chạy các migration từ phiên bản seed (`V37`) nối tiếp lên **`V57`**.

Địa chỉ truy cập sau khi khởi động:

| Cổng / Giao diện | URL |
|---|---|
| Website khách hàng (Trang chủ, Chi nhánh, Đặt bàn, Mang về) | <http://localhost:5173> |
| Tài khoản khách hàng, Hội viên & Lịch sử thiết bị (`localStorage`) | <http://localhost:5173/tai-khoan> |
| Hộp thư hỗ trợ khách hàng | <http://localhost:5173/ho-tro> |
| Cổng nhân viên HR (xem công & thu nhập dự kiến) | <http://localhost:5173/nhan-vien> |
| Đăng nhập Nhân viên vận hành / Quản trị | <http://localhost:5173/nha-hang/dang-nhap> |
| Cổng riêng theo vai trò (sau đăng nhập) | `/admin/*` (`OWNER`), `/quanly/*` (`BRANCH_MANAGER`), `/thungan/*` (`CASHIER`), `/bep/*` (`KITCHEN`) |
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
> Chuỗi nâng cấp tới **V57** đã chuẩn hóa toàn bộ hệ thống:
> - **4 vai trò vận hành & URL riêng từng vai trò** (`OWNER` → `/admin/*`, `BRANCH_MANAGER` → `/quanly/*`, `CASHIER` → `/thungan/*`, `KITCHEN` → `/bep/*`) cùng phân quyền RBAC chặt chẽ theo phạm vi `GLOBAL` / `BRANCH` (`V45`, `V51`), đồng bộ thay đổi vai trò tức thì qua `StaffRoleAssignmentRepository`.
> - **Tinh gọn Bếp & Hủy món 2 chiều (`V56`, `V57`)**: gỡ bỏ trạm Bar (đồ uống tự sẵn sàng tại quầy, không hiện trên Màn hình Bếp); Bếp bấm `Ra món` trực tiếp (`PENDING → READY`); khi thu ngân báo hủy món bếp trước lúc ra món, món chuyển `VOID_REQUESTED` để Bếp xác nhận/từ chối và bắn realtime về POS.
> - **Web Takeaway & Khách hàng realtime (`V54`)**: đặt mang về online chỉ dùng `BANK_TRANSFER` (VietQR/SePay, hết hạn thanh toán 15 phút), giai đoạn `HANDED_OVER` chờ khách tự xác nhận đã nhận hàng (hoặc tự hoàn tất sau 2 giờ), lưu lịch sử `localStorage` cho khách chưa đăng nhập và đẩy SSE realtime từ Thu ngân/Bếp lên màn hình khách hàng.
> - **Thanh toán & Kiểm toán (`V49`, `V55`)**: mỗi thu ngân chỉ mở 1 ca két tại một thời điểm, bỏ phương thức thẻ và giảm thủ công (chỉ còn Tiền mặt & Chuyển khoản/VietQR + Mã giảm giá + Đổi điểm + Quản lý duyệt hoàn tiền `REFUND`), chống replay webhook SePay qua `sepay_webhook_events`, phân vùng `audit_logs` theo tháng (`V55`).
> - **Tự động hóa vận hành nền (`V52`)**: tự động chuyển `EXPIRED` cho `reservation_waitlist` quá hạn kèm SSE + audit log, xóa ngay `push_subscriptions` khi đơn kết thúc, và chạy `DataHousekeepingJob` định kỳ 6 giờ.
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
| Quản trị chuỗi | `OWNER` | Toàn chuỗi (`GLOBAL` / `CHAIN_SCOPE`) | `/admin/overview` | Quản lý chi nhánh, nhân sự, xem HR & mở khóa kỳ công (`HR_VIEW`, `HR_PERIOD_UNLOCK`), thực đơn & giá chuỗi, khuyến mãi, đánh giá món, khách hàng & hội viên toàn chuỗi (`CUSTOMER_MANAGE`), xem kho toàn chuỗi & xuất Excel, báo cáo, cài đặt (VAT, phí dịch vụ, VietQR), kiểm toán |
| Quản lý cơ sở | `BRANCH_MANAGER` | Chi nhánh được giao (`BRANCH`) | `/quanly/overview` | Điều hành chi nhánh: nhân sự & chấm công (`HR_MANAGE`), kho & nhập hàng (`STOCK_MANAGE`), duyệt hoàn tiền 2 cấp (`REFUND`), sơ đồ bàn & di chuyển bàn giữa các khu vực, đơn hàng, đặt bàn, KDS, bật/tắt còn món, khách hàng & hỗ trợ CN, báo cáo chi nhánh |
| Máy POS Quầy | `CASHIER` | Chi nhánh được giao (`BRANCH`) | `/thungan/pos` | Mở/bán đơn tại bàn (`DINE_IN`) & mang về (`TAKEAWAY`), bưng món (`SERVE`), gửi yêu cầu hủy món (`VOID_REQUEST` sang Bếp), thu tiền (Tiền mặt / Chuyển khoản VietQR / Split Tender), áp mã giảm giá & đổi điểm, tách hóa đơn, gửi yêu cầu hoàn tiền, mở & chốt ca thu ngân, đặt bàn, danh sách chờ (`waitlist`), xếp bàn & hỗ trợ KH |
| Màn hình Bếp | `KITCHEN` | Trạm Bếp tại chi nhánh (`BRANCH`) | `/bep/kitchen` | KDS hiển thị các món chế biến tại bếp (`KITCHEN_WORK`, không hiển thị đồ uống), bấm `Ra món` trực tiếp, xác nhận/từ chối yêu cầu hủy món từ POS, báo sự cố nguyên liệu, bật/tắt còn món realtime tại chi nhánh — không xem giá bán hay doanh thu |

Các vai trò cũ đã ngừng hoạt động (`roles.active = false`, giữ lịch sử đối soát):

| Vai trò cũ | Xử lý |
|---|---|
| `HOST` (Lễ tân) | Gộp vào `CASHIER` (`V39`) |
| `BAR` (Pha chế) | Gộp chung màn hình KDS với `KITCHEN` (`V39`) |
| `ACCOUNTANT` (Kế toán) | Gỡ bỏ; quyền đối soát tài chính & HR thuộc `OWNER`, tài khoản cũ chuyển `RESIGNED` (`V39`) |
| `WAITER` (Phục vụ) | Gộp `ORDER_TAKE`, `SERVE`, `VOID_REQUEST` sang `CASHIER`, tài khoản cũ chuyển `RESIGNED` (`V45`) |

### Nguyên tắc bảo mật & toàn vẹn dữ liệu
- **Phê duyệt tách nhiệm vụ (Separation of Duties):** Yêu cầu hoàn tiền (`REFUND`) đi qua `approval_requests` (quản lý cơ sở duyệt); hệ thống cấm tự phê duyệt yêu cầu do chính mình tạo. Yêu cầu hủy món bếp trước lúc ra món đi qua xác nhận trực tiếp 2 chiều giữa POS và Bếp (`VOID_REQUESTED`).
- **Tính tiền & Snapshot tại Backend:** Toàn bộ giá món, VAT, phí dịch vụ, điểm thưởng, đơn giá nhân công dùng `BigDecimal` / `NUMERIC`; mọi giao dịch lưu snapshot giá/tên/thuế/hệ số lương tại thời điểm phát sinh.
- **Idempotency & Audit Log bất biến:** Giao dịch tiền tệ và thanh toán hỗ trợ header `Idempotency-Key` (`idempotency_records`); bảng `audit_logs` được bảo vệ bởi DB trigger `append-only` (cấm `UPDATE`/`DELETE`).

Chi tiết phân quyền xem thêm tại: [04_ROLE_PERMISSION_MATRIX.md](docs/upgrade/04_ROLE_PERMISSION_MATRIX.md), [09_ENDPOINT_POLICY.md](docs/upgrade/09_ENDPOINT_POLICY.md), [BAO_CAO_PHAN_QUYEN_VA_LUONG_NGHIEP_VU.md](docs/upgrade/BAO_CAO_PHAN_QUYEN_VA_LUONG_NGHIEP_VU.md).

---

## 5. Tài khoản mẫu

Mật khẩu dùng chung cho **toàn bộ** tài khoản mẫu trên môi trường phát triển: `Savoris@Dev2026`

Danh sách tài khoản sẵn có trong seed sau khi backend chạy migration tới **V57**:

| Vai trò | Tên đăng nhập | Chi nhánh | Trạng thái |
|---|---|---|---|
| Quản trị chuỗi (`OWNER`) | `admin` | Toàn chuỗi (`GLOBAL`) | Hoạt động |
| Quản lý cơ sở (`BRANCH_MANAGER`) | `quanly` | CN01 – Hoàn Kiếm | Hoạt động |
| Quản lý cơ sở (`BRANCH_MANAGER`) | `quanly2` | CN02 – Cầu Giấy | Hoạt động |
| Máy POS Quầy (`CASHIER`) | `thungan`, `letan` | CN01 – Hoàn Kiếm | Hoạt động |
| Máy POS Quầy (`CASHIER`) | `thungan2` | CN02 – Cầu Giấy | Hoạt động |
| Màn hình Bếp (`KITCHEN`) | `daubep`, `phache` | CN01 – Hoàn Kiếm | Hoạt động |

- `ketoan` (`V39`) và `phucvu` (`V45`) đã chuyển sang trạng thái `RESIGNED` và **không thể đăng nhập**.
- **Khách hàng mẫu** (đăng nhập tại `/tai-khoan`): SĐT `0910000001`, `0910000002` (cùng mật khẩu phát triển ở trên).
- Dữ liệu seed đã được ẩn danh hóa qua [database/sanitize.sql](database/sanitize.sql); token phiên, nhật ký kiểm toán và phiếu hỗ trợ không nằm trong seed.

**Khởi tạo trên database trống hoàn toàn (không dùng seed):** đặt `BOOTSTRAP_ENABLED=true` và `BOOTSTRAP_PASSWORD=<mật khẩu tối thiểu 12 ký tự>` khi khởi động backend; `BootstrapDataSeeder` sẽ tự tạo 4 chi nhánh mẫu `CN01`–`CN04` và 4 tài khoản đại diện 4 vai trò (`admin`, `quanly`, `thungan`, `daubep`). Hãy đổi mật khẩu ngay sau lần đăng nhập đầu tiên.

---

## 6. Kiến trúc Cơ sở dữ liệu (PostgreSQL 16 — Flyway V1–V57)

- **Hệ quản trị:** PostgreSQL 16. Schema thuộc quyền quản lý duy nhất của **Flyway** tại [`savoris_be/src/main/resources/db/migration`](savoris_be/src/main/resources/db/migration) (**V1–V57**). Hibernate cấu hình `ddl-auto: validate`, không tự ý chỉnh sửa schema.
- **Quy mô hiện tại (`V57`):** **52 bảng nghiệp vụ đang hoạt động** (gồm **51** bảng thường + **1** bảng cha phân vùng `audit_logs` theo tháng từ `V55` với 37 phân vùng con, cộng thêm `flyway_schema_history` là 90 bảng vật lý trong schema `public`; integration test dùng schema riêng `savoris_test`).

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

### Thay đổi schema gần đây (Flyway `V38–V57`)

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
| [V53](savoris_be/src/main/resources/db/migration/V53__route_bar_beverages_through_kds.sql) | Định tuyến đồ uống qua trạm Bar KDS (đã được cập nhật lại ở `V57`) |
| [V54](savoris_be/src/main/resources/db/migration/V54__add_takeaway_handed_over_stage.sql) | Bổ sung giai đoạn `HANDED_OVER`, cột `handed_over_by`/`handed_over_at`/`customer_confirmed_at` cho quy trình khách xác nhận đã nhận đơn mang về |
| [V55](savoris_be/src/main/resources/db/migration/V55__partition_audit_logs_monthly.sql) | Phân vùng `audit_logs` theo tháng (`RANGE` trên `created_at`), giữ nguyên dữ liệu, FK, index và trigger bất biến `append-only` |
| [V56](savoris_be/src/main/resources/db/migration/V56__kitchen_void_decision_fields.sql) | Thêm `void_decided_by`, `void_decided_at`, `void_decision`, `void_reject_reason` vào `order_items` phục vụ Bếp xác nhận/từ chối hủy món từ POS |
| [V57](savoris_be/src/main/resources/db/migration/V57__disable_bar_station_for_beverages.sql) | Tắt trạm Bar trên KDS: chuyển đồ uống sang `needs_kitchen = FALSE` (lấy sẵn tại quầy, không hiển thị trên Màn hình Bếp) |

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

1. **Website Khách hàng, Đặt bàn, Hàng chờ (`Waitlist`) & Lịch sử không cần đăng nhập:**
   - Duyệt thực đơn theo từng chi nhánh, xem giờ mở cửa theo ngày/lịch đóng cửa đặc biệt, đặt bàn trực tuyến có tính sức chứa khung giờ (`reservation_slot_minutes`, `reservation_capacity`).
   - Khách chưa đăng nhập vẫn xem lại được lịch đặt bàn và đơn mang về đã đặt nhờ lưu an toàn trong `localStorage` (`savoris.guest.reservations.v1`, `savoris.guest.orders.v1`), kèm API tra cứu khớp chính xác SĐT (`GET /reservations/guest/{id}?phone=...`) và đồng bộ trạng thái realtime qua SSE (`/reservations/guest/{id}/events`, `/customer/me/events`).
   - Hàng chờ khách vãng lai (`reservation_waitlist`) hỗ trợ gọi khách khi có bàn trống và tự động chuyển `EXPIRED` sau 240 phút (mặc định `WAITLIST_EXPIRE_MINUTES=240`) kèm phát sự kiện SSE và ghi `audit_logs`.
2. **Đặt món Mang về (`Web Takeaway`) & Thanh toán VietQR/SePay:**
   - Luồng chi tiết tại [TAKEAWAY_ORDER.md](docs/TAKEAWAY_ORDER.md): kiểm tra trạng thái mở cửa, công suất bếp (`kitchen_capacity`) và tài khoản ngân hàng chi nhánh; đơn mang về trực tuyến chỉ dùng `BANK_TRANSFER` (VietQR/SePay) với thời hạn giữ thanh toán mặc định 15 phút.
   - Hỗ trợ webhook SePay tự động gạch nợ (`sepay_webhook_events` đảm bảo idempotent theo `sepay_tx_id`) hoặc thu ngân xác nhận tay tại quầy.
   - Khách hàng theo dõi trạng thái đơn trực tiếp qua SSE (`/public/takeaway-orders/{token}/events`) tại `/don-mang-ve/:token`, tự bấm xác nhận đã nhận hàng ở bước `HANDED_OVER` (hoặc hệ thống tự hoàn tất sau 2 giờ), và nhận thông báo Web Push (VAPID); bản ghi `push_subscriptions` được tự động xóa ngay khi đơn chuyển trạng thái kết thúc (`COMPLETED`/`CANCELLED`).
3. **POS Tại bàn, Sơ đồ bàn & Màn hình Bếp (`KDS`):**
   - Sơ đồ bàn phân theo khu vực (`areas`), hỗ trợ ghép/tách/đổi bàn kể cả di chuyển bàn giữa các khu vực, khóa thao tác gọi món khi chi nhánh đóng cửa hoặc hết hạn lịch mở cửa.
   - Màn hình Bếp chỉ hiển thị món chế biến (`KITCHEN`, bỏ trạm Bar và đồ uống); Bếp bấm `Ra món` trực tiếp (`PENDING → READY`). Khi thu ngân báo hủy món bếp trước khi ra món, món chuyển `VOID_REQUESTED` để Bếp xác nhận/từ chối và bắn thông báo realtime (SSE + `BroadcastChannel`) về POS; món lấy sẵn/đồ uống/đã `READY` được hủy trực tiếp.
   - Khi Bếp hoặc Quản lý bật/tắt trạng thái còn món tại chi nhánh (`branch_menu_items`), cập nhật được đẩy live tức thì sang POS và website khách hàng.
4. **Thu ngân, Ca két tiền & Duyệt hoàn tiền 2 cấp:**
   - Quy trình mở/chốt ca thu ngân (`cash_sessions`) có đối soát tiền mặt đầu ca – thu/chi/hoàn tiền trong ca – tiền bàn giao thực tế.
   - Hỗ trợ thanh toán gộp nhiều phương thức (`payment_tenders`: tiền mặt, chuyển khoản/VietQR), áp mã giảm giá và đổi điểm hội viên (đã gỡ bỏ giảm thủ công và thanh toán thẻ).
   - Yêu cầu hoàn tiền (`REFUND`) đi qua hàng đợi phê duyệt 2 cấp (`approval_requests`) để Quản lý cơ sở duyệt, không cho phép tự duyệt.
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

## 8. Hướng dẫn sử dụng theo từng vai trò

### 8.1. Khách hàng (Website công khai — không bắt buộc đăng nhập)
1. **Xem chi nhánh, thực đơn & đánh giá:** Truy cập <http://localhost:5173>, chọn chi nhánh để xem giờ mở cửa thực tế, thực đơn riêng của chi nhánh (trạng thái còn món/hết món cập nhật live) và đánh giá món ăn.
2. **Đặt bàn trực tuyến (`/dat-ban`):**
   - Chọn chi nhánh, ngày, khung giờ còn trống, số khách và nhập tên + SĐT.
   - Sau khi gửi, hệ thống trả về mã đặt bàn `DB-xx`. Nếu **chưa đăng nhập**, lịch đặt tự động lưu vào `localStorage` của trình duyệt để xem lại tại `/tai-khoan#lich-su-thiet-bi` và tự cập nhật trạng thái realtime (`Chờ xác nhận → Đã xác nhận / Từ chối / Đã xếp bàn`) khi thu ngân/quản lý xử lý.
3. **Đặt món mang về (`/mang-ve`):**
   - Chọn chi nhánh đang mở nhận mang về và đã cấu hình tài khoản ngân hàng (`VietQR`).
   - Thêm món vào giỏ, chọn nhận ngay hoặc hẹn giờ lấy, nhập mã giảm giá (nếu có) hoặc đổi điểm (nếu đã đăng nhập hội viên).
   - Quét mã **VietQR** chuyển khoản trong **15 phút** (đúng số tiền & nội dung chuyển khoản là mã đơn) rồi bấm **`Tôi đã chuyển khoản`** (hoặc hệ thống tự gạch nợ nếu bật SePay webhook).
   - Theo dõi tiến độ đơn realtime tại `/don-mang-ve/:token` (`Chờ thanh toán → Chờ xác nhận → Đang chế biến → Sẵn sàng nhận món → Đã bàn giao`). Khi nhận hàng xong, bấm **`Đã nhận được hàng`** để hoàn tất đơn và mở chức năng đánh giá món.
4. **Tài khoản hội viên (`/tai-khoan`) & Hỗ trợ (`/ho-tro`):**
   - Đăng ký/đăng nhập bằng SĐT để tích điểm theo hạng thành viên, xem toàn bộ lịch sử đặt bàn & đơn hàng (kể cả đơn dùng tại bàn đã gắn SĐT), hủy đơn/đặt bàn trước khi xử lý, và gửi đánh giá món ăn đã mua.

### 8.2. Thu ngân / Máy POS Quầy (`CASHIER` → `/thungan/pos`)
1. **Mở ca thu ngân:** Vào **`Thanh toán`** → bấm **`Mở ca`**, nhập tiền mặt đầu ca trước khi tạo đơn hoặc thu tiền.
2. **Phục vụ tại bàn (`POS`):**
   - Chọn bàn **Trống** trên sơ đồ → **`+ Gọi thêm món`** (đồ ăn gửi sang Màn hình Bếp; đồ uống tự sẵn sàng tại quầy).
   - Khi Bếp bấm **`Ra món`**, POS nhận thông báo realtime kèm âm báo; bấm xác nhận bưng món (`SERVED`).
   - **Hủy món:** Món làm sẵn/đồ uống/đã `READY` được hủy trực tiếp. Món bếp đang `PENDING` hoặc `COOKING` khi thu ngân báo hủy sẽ chuyển sang **`Chờ bếp xác nhận hủy`** (`VOID_REQUESTED`) và tạm khóa thanh toán cho tới khi Bếp bấm **Xác nhận hủy** hoặc **Từ chối**.
3. **Tiếp nhận đặt bàn & Hàng chờ (`Đặt bàn & Hàng chờ`):**
   - Nhận thông báo realtime khi có khách đặt bàn mới; bấm **`Xác nhận`** / **`Từ chối`** (kèm lý do) / **`Khách đã đến`** / **`Xếp bàn`** để mở phiên ăn tại bàn.
4. **Xử lý đơn mang về (`Đơn hàng & Mang về`):**
   - Khi có đơn mang về mới, hệ thống phát cảnh báo; kiểm tra tiền vào tài khoản rồi bấm **`Xác nhận đã chuyển khoản`** để đẩy món sang Bếp (hoặc **`Từ chối đơn`** kèm lý do).
   - Sau khi Bếp ra đủ món, bấm **`Đóng gói & Sẵn sàng`** → **`Bàn giao cho khách`** (`HANDED_OVER`); bước `Hoàn thành` do khách tự xác nhận trên web (hoặc tự động sau 2 giờ).
5. **Thanh toán & Chốt ca (`Thanh toán`):**
   - Chọn hóa đơn → gắn SĐT hội viên để tích/đổi điểm hoặc nhập mã giảm giá → chọn **`Tiền mặt`**, **`Chuyển khoản / VietQR`** hoặc **`Chia nhiều phương thức`** → bấm **`Thu ... đ`**.
   - Nếu cần hoàn tiền đơn đã thu: tạo yêu cầu hoàn tiền để Quản lý cơ sở duyệt; cuối ca bấm **`Chốt ca`** và nhập tiền mặt thực tế đếm được.

### 8.3. Màn hình Bếp (`KITCHEN` → `/bep/kitchen`)
1. **Theo dõi phiếu món (`KDS`):** Chỉ hiển thị các món cần chế biến tại bếp (không hiển thị đồ uống); món mới vào tự động phát âm báo.
2. **Ra món & Báo sự cố:** Bấm **`✓ Ra món`** để báo hoàn thành món và bắn thông báo realtime về POS; nếu thiếu nguyên liệu/chậm, bấm **`Báo sự cố`** hoặc mở **`Báo hết món`** để tắt tạm món tại chi nhánh.
3. **Xử lý yêu cầu hủy món từ Thu ngân:** Khi thấy cảnh báo vàng **`YÊU CẦU HỦY`**, bấm **`✓ Xác nhận hủy`** (trừ khỏi bill, hoàn kho nếu cần) hoặc **`✕ Từ chối`** (chọn/nhập lý do) để trả thông báo realtime về máy POS.

### 8.4. Quản lý cơ sở (`BRANCH_MANAGER` → `/quanly/overview`)
- Điều hành toàn bộ hoạt động tại chi nhánh được giao: theo dõi **Tổng quan**, cấu hình **Sơ đồ bàn & Khu vực**, quản lý **Thực đơn chi nhánh** (giá riêng & còn/hết món), **Kho & Nhập hàng 1 bước** (`Nhập kho ngay`), **Nhân sự & Chấm công** (tạo hồ sơ NV, điểm danh, bật Cổng nhân viên `/nhan-vien`, chốt kỳ công), **Duyệt yêu cầu hoàn tiền (`REFUND`)**, xử lý **Hỗ trợ khách hàng** và xem **Nhật ký hoạt động** của chi nhánh.

### 8.5. Quản trị chuỗi (`OWNER` → `/admin/overview`)
- Giám sát doanh thu, công suất bếp, tồn kho (có **Xuất Excel**) và **Báo cáo lợi nhuận** toàn chuỗi hoặc lọc từng chi nhánh.
- Quản lý **Chi nhánh** (thêm/sửa/tắt mở chi nhánh), **Giờ mở cửa & lịch đóng cửa**, **Thực đơn gốc & Định lượng (`Recipes`)**, **Mã giảm giá**, **Kiểm duyệt đánh giá**, **Tài khoản & Phân quyền** (tạo/khóa tài khoản và đổi vai trò/phạm vi áp dụng tức thì), **Cài đặt hệ thống** (VAT, phí dịch vụ, tài khoản ngân hàng VietQR từng chi nhánh) và **Nhật ký hoạt động** toàn chuỗi.

### 8.6. Cổng nhân viên HR (`/nhan-vien`)
- Nhân viên phục vụ/bếp/tạp vụ được Quản lý bật quyền cổng có thể đăng nhập bằng mã nhân viên hoặc SĐT + mật khẩu riêng để tự xem lịch sử chấm công, số công/tăng ca và thu nhập dự kiến theo từng kỳ lương.

---

## 9. Cấu trúc mã nguồn & Tài liệu dự án

```text
savoris_new/
├─ savoris_be/                                # Backend Spring Boot 4.1 (Java 25)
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
│  │  └─ db/migration/                        # Flyway V1–V57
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

## 10. Cấu hình & Biến môi trường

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
| `TAKEAWAY_PAYMENT_TIMEOUT_MINUTES` | Vận hành | Thời hạn tự hủy đơn mang về chưa thanh toán (mặc định `15` phút) |
| `WAITLIST_EXPIRE_MINUTES` | Vận hành | Thời hạn tự chuyển `EXPIRED` cho hàng chờ walk-in quá giờ (mặc định `240` phút) |
| `HOUSEKEEPING_INTERVAL_MS`, `HOUSEKEEPING_INITIAL_DELAY_MS` | Housekeeping | Chu kỳ và độ trễ khởi động job dọn dữ liệu (mặc định `21600000` ms = 6 giờ / `120000` ms) |
| `HOUSEKEEPING_REVOKED_TOKEN_DAYS`, `HOUSEKEEPING_IDEMPOTENCY_DAYS`, `HOUSEKEEPING_TERMINAL_PUSH_HOURS` | Housekeeping | Thời gian lưu giữ token đã thu hồi (`7` ngày), idempotency (`7` ngày), push subscription đơn kết thúc (`24` giờ) |
| `VITE_API_BASE_URL` | Frontend | URL backend khi build/deploy production (dev dùng Vite proxy `/api/v1` → `127.0.0.1:8080`) |

> [!CAUTION]
> Tuyệt đối không commit `.env`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.jks`, `_keys_backup/`, `.local-run/`. Trên môi trường server thật, mọi mật khẩu, khóa RSA và API key phải được truyền qua biến môi trường hoặc secret manager của hạ tầng triển khai.

---

## 11. Kiểm thử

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

> [!NOTE]
> Toàn bộ backend integration tests (`mvnw.cmd -B test`) chạy trên PostgreSQL thật ở schema cô lập `savoris_test`; frontend kiểm tra toàn diện qua `oxlint`, `tsc --noEmit`, `vitest run` và `vite build`.

---

## 12. Triển khai

- **Backend:** Đóng gói bằng [savoris_be/Dockerfile](savoris_be/Dockerfile) (build context `savoris_be/`, Java 25, múi giờ `Asia/Ho_Chi_Minh`) hoặc [savoris_be/Procfile](savoris_be/Procfile). Cần cung cấp `PORT`, `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, `JWT_PRIVATE_KEY_PATH`, `JWT_PUBLIC_KEY_PATH`, `CORS_ALLOWED_ORIGINS` (và `SEPAY_API_KEY` / `CLOUDINARY_URL` nếu kích hoạt). Flyway tự động migrate khi ứng dụng khởi động.
- **Frontend:** Triển khai tĩnh hoặc trên Vercel (thư mục output `dist/`, cấu hình rewrite SPA tại [savoris_fe/vercel.json](savoris_fe/vercel.json)); đặt biến môi trường build `VITE_API_BASE_URL` trỏ về URL backend `/api/v1` (hoặc gốc API theo cấu hình client).

---

## 13. Xử lý sự cố

| Triệu chứng | Nguyên nhân & Cách xử lý |
|---|---|
| `Docker is not running` | Mở Docker Desktop trước khi chạy `.\start-local.ps1` |
| Xung đột cổng `5432`, `5433`, `8080`, `5173` | Dừng tiến trình đang chiếm cổng hoặc cập nhật `DB_PORT` / `BACKEND_PORT` trong `.env` |
| Backend không khởi động | Kiểm tra chi tiết tại `.local-run/backend.err.log` và `.local-run/backend.out.log` |
| Test backend báo lỗi `28P01 password authentication failed` | Chưa nạp `.env` hoặc sai `DB_PORT` trong `TEST_DB_URL`: chạy đúng chuỗi lệnh ở [mục 11](#11-kiểm-thử) |
| Báo thiếu quyền hoặc lỗi dữ liệu sau khi `git pull` | Chạy `.\start-local.ps1 -Rebuild` để áp dụng Flyway migration mới, sau đó đăng xuất & đăng nhập lại |
| Quên mật khẩu DB hoặc cần dựng lại DB Docker sạch hoàn toàn | Xem mật khẩu trong `.env`; hoặc chạy `docker compose down -v` *(lưu ý: lệnh này xóa dữ liệu volume Docker của dự án local)* rồi chạy lại `.\start-local.ps1` |
