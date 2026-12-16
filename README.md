# SAVORIS

Hệ thống quản lý chuỗi nhà hàng SAVORIS: website khách hàng, đặt bàn, đặt món mang về (takeaway), POS & thu ngân, màn hình bếp (KDS), kho & nhập hàng đơn giản (giá vốn bình quân + xuất Excel), nhân sự & chấm công (kèm Cổng nhân viên riêng), khuyến mãi, khách hàng & hội viên, báo cáo và phân quyền theo **vai trò + phạm vi chi nhánh**.

| Thành phần | Thư mục | Công nghệ |
|---|---|---|
| Backend API | [savoris_be](savoris_be) | Spring Boot 4.1, Java 17, Spring Security (JWT RS256), JPA/Hibernate, Flyway |
| Frontend | [savoris_fe](savoris_fe) | React 19, TypeScript 6, Vite 8, React Router 7, Vitest |
| Cơ sở dữ liệu | [database](database) | PostgreSQL 16 (Docker), seed ẩn danh + script khôi phục/xuất |
| Tài liệu | [docs](docs) | Phân quyền, ERD, API, chính sách endpoint, tiến độ nâng cấp |

> Repo này là **monorepo**: `savoris_be` và `savoris_fe` là thư mục thường (không phải submodule).

## Mục lục

1. [Yêu cầu môi trường](#1-yêu-cầu-môi-trường-windows-1011)
2. [Clone và chạy](#2-clone-và-chạy)
3. [Cập nhật code mới](#3-cập-nhật-code-mới)
4. [Vai trò và phân quyền](#4-vai-trò-và-phân-quyền)
5. [Tài khoản mẫu](#5-tài-khoản-mẫu)
6. [Cơ sở dữ liệu](#6-cơ-sở-dữ-liệu)
7. [Cấu trúc mã nguồn](#7-cấu-trúc-mã-nguồn)
8. [Cấu hình](#8-cấu-hình)
9. [Kiểm thử](#9-kiểm-thử)
10. [Triển khai](#10-triển-khai)
11. [Xử lý sự cố](#11-xử-lý-sự-cố)

## 1. Yêu cầu môi trường (Windows 10/11)

| Công cụ | Phiên bản | Ghi chú |
|---|---|---|
| Git | bất kỳ | Git for Windows kèm sẵn `openssl` (dùng để tạo khóa JWT) |
| Java JDK | **17+** (đã chạy trên 25) | `java -version` |
| Node.js | **20+** (đã chạy trên 24) | `node -v`, npm đi kèm |
| Docker Desktop | bất kỳ | chạy PostgreSQL 16 bằng `docker compose` |
| Maven | không cần cài | dùng `savoris_be/mvnw.cmd` |

Không cần cài PostgreSQL trực tiếp. Nếu muốn dùng PostgreSQL có sẵn: đặt `DB_HOST`/`DB_PORT`/`DB_USERNAME`/`DB_PASSWORD` trong `.env`, tự tạo database rỗng `savoris`, rồi nạp seed bằng `psql -f database/seed/savoris_dev_seed.sql`.

## 2. Clone và chạy

```powershell
git clone https://github.com/junghyeontam/savoris_new.git
cd savoris_new
powershell -ExecutionPolicy Bypass -File .\start-local.ps1
```

Lần đầu, `start-local.ps1` tự động:

1. Tạo `.env` từ `.env.example` với mật khẩu DB ngẫu nhiên (file này **không** được commit).
2. Tạo cặp khóa JWT riêng của máy trong `.local-run/` (**không** được commit).
3. Bật PostgreSQL bằng `docker compose up -d db` (container `savoris-postgres`).
4. Tạo database `savoris` và nạp dữ liệu mẫu **chỉ khi database còn rỗng** (không bao giờ xóa/ghi đè database đã có dữ liệu).
5. Build backend (`mvnw`), chạy backend tại `http://localhost:8080`; cài `npm ci` và chạy frontend tại `http://localhost:5173`.
6. Khi backend khởi động, Flyway tự chạy các migration còn thiếu (seed đang ở V37 → tự nâng lên **V47**, xem [mục 6](#6-cơ-sở-dữ-liệu)).

Địa chỉ sau khi chạy:

| Trang | URL |
|---|---|
| Website khách hàng | <http://localhost:5173> |
| Đăng nhập nhân viên / vận hành | <http://localhost:5173/nha-hang/dang-nhap> |
| Cổng nhân viên HR (xem công & lương) | <http://localhost:5173/nhan-vien> |
| Tài khoản khách hàng & hội viên | <http://localhost:5173/tai-khoan> |
| Swagger UI | <http://localhost:8080/api/v1/swagger-ui/index.html> |

- Dừng backend/frontend: `.\stop-local.ps1` (PostgreSQL vẫn chạy, dữ liệu giữ nguyên).
- Log chạy: `.local-run/backend.out.log`, `backend.err.log`, `frontend.out.log`.

## 3. Cập nhật code mới

```powershell
git pull origin main
.\stop-local.ps1
powershell -ExecutionPolicy Bypass -File .\start-local.ps1 -Rebuild
```

Migration mới (Flyway) tự chạy khi backend khởi động. Database hiện có **không bị xóa**; các migration chỉ bổ sung/chuyển đổi dữ liệu.

> [!IMPORTANT]
> Bản cập nhật mới gộp vai trò hệ thống xuống **4 vai trò** (V45), bổ sung phân hệ **Nhân sự & Chấm công** (V44–V46) và cấp cho `OWNER` quyền quản lý **Khách hàng & Hội viên** (V47). Sau khi pull, người dùng đang đăng nhập nên **đăng xuất và đăng nhập lại** (hoặc tải lại trang `/admin`) để nhận quyền mới.

## 4. Vai trò và phân quyền

Hệ thống dùng **4 vai trò vận hành/quản trị** (từ V45). Quyền được kiểm tra ở backend theo *permission + phạm vi chi nhánh* (`RolePermissions`, `BranchAccessGuard`); frontend chỉ ẩn/hiện giao diện.

| Vai trò | Mã | Phạm vi | Trang chính | Việc chính |
|---|---|---|---|---|
| Quản trị chuỗi | `OWNER` | Toàn chuỗi (`CHAIN_SCOPE`) | `/admin/overview` | Chi nhánh, nhân sự & mở khóa kỳ công (`HR_VIEW`, `HR_PERIOD_UNLOCK`), thực đơn & giá chuỗi, khuyến mãi, đánh giá món, khách hàng & hội viên toàn chuỗi/chi nhánh (`CUSTOMER_MANAGE`), xem kho toàn chuỗi & xuất Excel, báo cáo, cài đặt (VAT, phí dịch vụ, VietQR), kiểm toán (23 quyền) |
| Quản lý cơ sở | `BRANCH_MANAGER` | Chi nhánh được giao | `/admin/overview` | Vận hành chi nhánh, nhân sự & chấm công (`HR_MANAGE`), kho & nhập hàng (`STOCK_MANAGE`), phê duyệt 2 cấp (giảm giá/hoàn tiền/hủy món), đơn hàng, đặt bàn, sơ đồ bàn, khách hàng CN, báo cáo chi nhánh (27 quyền) |
| Máy POS Quầy | `CASHIER` | Chi nhánh được giao | `/admin/pos` | Mở/bán đơn tại bàn & mang về, bưng món (`SERVE`), gửi yêu cầu hủy món (`VOID_REQUEST`), thu tiền (tiền mặt/thẻ/VietQR/split tender), mở/chốt ca thu ngân, đặt bàn, waitlist, xếp bàn, khách hàng & hỗ trợ KH (19 quyền) |
| Màn hình Bếp & Bar | `KITCHEN` | Trạm bếp + bar tại chi nhánh | `/admin/kitchen` | KDS chung lọc Tất cả/Bếp/Bar (`KITCHEN_WORK`), nhận chế biến, báo xong, báo sự cố, bật/tắt còn món tại chi nhánh (4 quyền) |

Các vai trò cũ đã ngừng dùng (giữ bản ghi lịch sử, `roles.active = false`):

| Vai trò cũ | Xử lý |
|---|---|
| `HOST` (Lễ tân) | gộp vào `CASHIER` (V39) |
| `BAR` (Pha chế) | gộp vào `KITCHEN` (V39) |
| `ACCOUNTANT` (Kế toán) | gỡ bỏ; quyền xem tài chính & nhân sự thuộc `OWNER`. Tài khoản kế toán cũ chuyển sang `RESIGNED` (V39) |
| `WAITER` (Phục vụ) | gộp nghiệp vụ gọi món/bưng món/hủy món vào `CASHIER` (V45); tài khoản phục vụ cũ chuyển sang `RESIGNED` và thu hồi phiên |

- **Tài khoản máy trạm (`staffs`) vs Nhân viên thực (`hr_employees`):** Từ V44, chấm công & tính lương của nhân viên dùng module HR độc lập (`/admin/hr` và Cổng nhân viên `/nhan-vien` đăng nhập bằng mã NV/SĐT + mật khẩu riêng), tách biệt hoàn toàn với tài khoản máy trạm (`POS`, `KDS`) và ca thu ngân (`cash_sessions`).

Chi tiết: [04_ROLE_PERMISSION_MATRIX.md](docs/upgrade/04_ROLE_PERMISSION_MATRIX.md), [09_ENDPOINT_POLICY.md](docs/upgrade/09_ENDPOINT_POLICY.md), [BAO_CAO_PHAN_QUYEN_VA_LUONG_NGHIEP_VU.md](docs/upgrade/BAO_CAO_PHAN_QUYEN_VA_LUONG_NGHIEP_VU.md).

## 5. Tài khoản mẫu

Mật khẩu dùng chung cho **mọi** tài khoản mẫu (chỉ dành cho máy phát triển): `Savoris@Dev2026`

Trạng thái sau khi backend đã chạy migration tới **V47**:

| Vai trò | Tên đăng nhập | Chi nhánh | Trạng thái |
|---|---|---|---|
| Quản trị chuỗi (`OWNER`) | `admin` | Toàn chuỗi | Hoạt động |
| Quản lý cơ sở (`BRANCH_MANAGER`) | `quanly` | CN01 – Hoàn Kiếm | Hoạt động |
| Quản lý cơ sở (`BRANCH_MANAGER`) | `quanly2` | CN02 – Cầu Giấy | Hoạt động |
| Máy POS Quầy (`CASHIER`) | `thungan`, `letan` | CN01 | Hoạt động |
| Máy POS Quầy (`CASHIER`) | `thungan2` | CN02 | Hoạt động |
| Màn hình Bếp & Bar (`KITCHEN`) | `daubep`, `phache` | CN01 | Hoạt động |

- `ketoan` (V39) và `phucvu` (V45) đã chuyển sang `RESIGNED` và **không đăng nhập được** nữa.
- Khách hàng mẫu (đăng nhập tại `/tai-khoan`): số điện thoại `0910000001`, `0910000002`, cùng mật khẩu trên.
- Dữ liệu cá nhân trong seed đã được thay bằng dữ liệu giả; token đăng nhập, nhật ký kiểm toán và phiếu hỗ trợ không nằm trong seed.

**Database trống hoàn toàn (không dùng seed):** đặt `BOOTSTRAP_ENABLED=true` và `BOOTSTRAP_PASSWORD=<mật khẩu tối thiểu 12 ký tự>` khi chạy backend để tạo 4 chi nhánh CN01–CN04 và 4 tài khoản đại diện 4 vai trò: `admin`, `quanly`, `thungan`, `daubep`. Đổi mật khẩu sau lần đăng nhập đầu.

## 6. Cơ sở dữ liệu

- Loại: **PostgreSQL 16**. Schema do **Flyway** quản lý tại [`savoris_be/src/main/resources/db/migration`](savoris_be/src/main/resources/db/migration) (**V1–V47**). Hibernate chỉ `validate`, không tự sửa schema.
- Seed mẫu: [database/seed/savoris_dev_seed.sql](database/seed/savoris_dev_seed.sql) — cấu trúc bảng, khóa, chỉ mục, vai trò, quyền, chi nhánh, bàn, thực đơn, khuyến mãi, đơn mẫu và `flyway_schema_history` tới **V37**. Các migration **V38–V47** tự chạy ở lần khởi động backend đầu tiên.
- Nguyên tắc: mọi thay đổi schema là **migration Flyway bổ sung**; không sửa migration đã phát hành, không `clean` database ứng dụng. Tiền dùng `numeric`/`BigDecimal`; đơn hàng và bảng công lưu snapshot dữ liệu tại thời điểm phát sinh.

### Thay đổi CSDL gần đây (V38–V47)

| Migration | Nội dung |
|---|---|
| [V38](savoris_be/src/main/resources/db/migration/V38__drop_unused_tables_and_columns.sql) | Xóa 5 bảng không dùng (`stock_counts`, `stock_count_items`, `deliveries`, `notifications`, `site_config`) và các cột dư thừa |
| [V39](savoris_be/src/main/resources/db/migration/V39__consolidate_roles.sql) | Gộp vai trò 8 → 5 (`HOST → CASHIER`, `BAR → KITCHEN`, gỡ `ACCOUNTANT`) |
| [V40](savoris_be/src/main/resources/db/migration/V40__sync_branch_manager_assignments.sql) | Đồng bộ `staffs.branch_id/role` với `branches.manager_id` |
| [V41](savoris_be/src/main/resources/db/migration/V41__sync_branches_data_and_managers.sql) | Đồng bộ thông tin CN01–CN04 (Hoàn Kiếm, Cầu Giấy, Tây Hồ, Long Biên – Hà Nội) và quản lý chi nhánh |
| [V42](savoris_be/src/main/resources/db/migration/V42__remove_staff_shifts.sql) | Gỡ bỏ bảng `staff_shifts`/`shifts` cũ và quyền `SHIFT_MANAGE` (giữ nguyên `cash_sessions`) |
| [V43](savoris_be/src/main/resources/db/migration/V43__drop_table_waiter_assignment.sql) | Xóa `dining_tables.assigned_waiter_id` (tài khoản quầy chi nhánh phục vụ toàn bộ bàn trong chi nhánh) |
| [V44](savoris_be/src/main/resources/db/migration/V44__add_hr_employees_and_attendance.sql) | Tạo phân hệ Nhân sự & Chấm công (`hr_employees`, `hr_work_shifts`, `hr_attendance_records`, `hr_attendance_periods`), cấp `HR_VIEW`/`HR_MANAGE`/`HR_PERIOD_UNLOCK`, seed ca mẫu `Ca Sáng` |
| [V45](savoris_be/src/main/resources/db/migration/V45__consolidate_4_roles_and_cleanup.sql) | Gộp tiếp xuống **4 vai trò** (`OWNER`, `BRANCH_MANAGER`, `CASHIER`, `KITCHEN`), chuyển `ORDER_TAKE`/`SERVE`/`VOID_REQUEST` sang `CASHIER`, vô hiệu hóa `WAITER` |
| [V46](savoris_be/src/main/resources/db/migration/V46__hr_payroll_snapshot_and_vnd_rounding.sql) | Bổ sung `shift_work_units_snapshot` vào `hr_attendance_records` và làm tròn tiền công VND về đồng |
| [V47](savoris_be/src/main/resources/db/migration/V47__customer_branch_and_owner_access.sql) | Thêm `customers.registered_branch_id` + backfill từ đơn hàng/đặt bàn sớm nhất; cấp quyền `CUSTOMER_MANAGE` cho `OWNER` |

### Script database

```powershell
# Khôi phục seed vào database trống (bỏ qua nếu database đã có bảng)
.\database\restore-db.ps1                       # vào DB_NAME trong .env (mặc định savoris)
.\database\restore-db.ps1 -DbName savoris_dev2  # hoặc một database mới khác

# Xuất seed mới từ database đang chạy (chỉ đọc DB gốc, ẩn danh trên bản sao tạm theo database/sanitize.sql)
.\database\export-seed.ps1
```

> [!TIP]
> Sau khi backend đã chạy tới V47 trên máy bạn, có thể chạy `.\database\export-seed.ps1` nếu muốn cập nhật file seed trong repo lên luôn schema V47.

Ảnh món ăn là file tĩnh trong `savoris_fe/public/images` (đường dẫn `/images/...`), không nằm trong DB. Upload ảnh dùng Cloudinary khi đặt `CLOUDINARY_URL`; để trống thì tắt upload ảnh món và mã QR ngân hàng được lưu trong database.

## 7. Cấu trúc mã nguồn

```text
savoris_new/
├─ savoris_be/                      Backend Spring Boot
│  ├─ src/main/java/com/savoris/
│  │  ├─ controller/                REST API (/api/v1/...): auth, branches, orders, payments, kitchen,
│  │  │                             reservations, waitlist, inventory, purchasing, hr, employee-portal,
│  │  │                             customers, promotions, reports, settings, audit...
│  │  ├─ service/ + service/impl/   Nghiệp vụ, transaction, tính tiền, tồn kho BQ, chấm công, audit
│  │  ├─ security/                  JWT, PasswordPolicy, RolePermissions, BranchAccessGuard, HR portal auth
│  │  ├─ entity/ repository/ dto/   JPA entity, Spring Data repository, request/response
│  │  ├─ constant/                  Enum + validator SĐT Việt Nam (@VietnamesePhone, PhoneNumbers)
│  │  ├─ payment/                   SePay (webhook tự xác nhận chuyển khoản), VietQR
│  │  ├─ live/ notification/        SSE cập nhật thời gian thực, Web Push
│  │  └─ configuration/ exception/  Cấu hình, bootstrap dữ liệu, xử lý lỗi/validation
│  ├─ src/main/resources/db/migration/   Flyway V1–V47
│  ├─ src/test/java/com/savoris/    Integration test (PostgreSQL thật, schema savoris_test)
│  └─ docs/postman/                 Postman collection
├─ savoris_fe/                      Frontend React
│  └─ src/
│     ├─ pages/                     Website khách, đặt bàn, mang về, tài khoản KH (/tai-khoan),
│     │                             cổng nhân viên (/nhan-vien), POS, Kho & nhập hàng (Stock/StockImport)...
│     ├─ admin/                     Trang quản trị /admin/* (tổng quan, đơn, thu ngân, sơ đồ bàn, bếp,
│     │                             nhân sự & chấm công HrPage, khách hàng CustomersAdminPage, chi nhánh, báo cáo...)
│     ├─ components/                Website, trợ lý, UI dùng chung (Dialog, Toast nổi góc trên phải...)
│     ├─ api/                       Client gọi /api/v1 + kiểu dữ liệu
│     └─ lib/                       Phân quyền giao diện (access.ts), định dạng, SĐT, nhập số
├─ database/                        Seed + restore/export/sanitize
├─ docs/                            Tài liệu nghiệp vụ & nâng cấp
├─ docker-compose.yml               PostgreSQL 16 cho máy local
└─ start-local.ps1 / stop-local.ps1 Chạy/dừng toàn bộ hệ thống
```

Một số điểm nghiệp vụ & luồng chính trong bản hiện tại:

- **Kho & Cung ứng đơn giản hóa:** 3 tab gọn (`Tồn kho`, `Nhập hàng`, `Lịch sử xuất / nhập`), khai báo nguyên liệu / nhập Excel qua modal, nhập hàng 1 bước tính giá vốn bình quân (`POST /purchase-orders/direct-receive`), báo hủy và kiểm kho inline. **Admin (`OWNER`)** xem được tồn kho, phiếu nhập, lịch sử toàn chuỗi hoặc lọc theo từng chi nhánh và **xuất Excel** trực tiếp trên cả 3 tab.
- **Khách hàng & Hội viên (`CUSTOMER_MANAGE`):**
  - Tạo tài khoản từ `/admin/customers` bắt buộc mật khẩu hợp lệ (`PasswordPolicy` + BCrypt); quầy POS vẫn tạo nhanh hồ sơ tích điểm cho khách vãng lai mà không chặn thanh toán, và quản trị có thể bấm **Đặt mật khẩu / Đổi mật khẩu** bổ sung sau.
  - **`OWNER`** xem và quản lý khách hàng trên **Toàn chuỗi** hoặc lọc theo từng chi nhánh (theo chi nhánh đăng ký hoặc nơi khách đã phát sinh đơn/đặt bàn), đầy đủ Tạo / Sửa / Đổi mật khẩu / Xóa. Chặn xóa cứng (`409 INVALID_STATE`) nếu khách đã có đơn hàng, đặt bàn, điểm thưởng hoặc phiếu hỗ trợ để bảo toàn lịch sử đối soát.
- **Nhân sự, Chấm công & Cổng nhân viên:** Quản lý hồ sơ nhân viên (`PER_SHIFT` / `HOURLY`), ca làm mẫu, điểm danh hằng ngày, chốt/mở khóa kỳ công theo tháng và cho phép nhân viên đăng nhập tại `/nhan-vien` để tự xem bảng công và thu nhập dự kiến.
- **Thông báo UI:** Hệ thống `Toast` hiển thị nổi ở góc trên bên phải có nút đóng `×`, không đẩy lệch bố cục trang.
- **Chuẩn hóa & an toàn dữ liệu:** Kiểm tra SĐT Việt Nam (`@VietnamesePhone`, `lib/phone.ts`), validation `@Valid` trả về `VALIDATION_ERROR`, phân tách hoàn tiền split tender, kích hoạt lại khuyến mãi có audit append-only.

## 8. Cấu hình

Biến môi trường mô tả trong [.env.example](.env.example) và [application.yml](savoris_be/src/main/resources/application.yml):

| Biến | Ý nghĩa |
|---|---|
| `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | Kết nối PostgreSQL (`start-local.ps1` tự ghép `DB_URL` từ `DB_HOST`/`DB_PORT`/`DB_NAME`) |
| `JWT_PRIVATE_KEY_PATH`, `JWT_PUBLIC_KEY_PATH` | Khóa ký JWT dạng `file:/...` (local: `.local-run/`) |
| `CORS_ALLOWED_ORIGINS` | Origin frontend được gọi API |
| `CLOUDINARY_URL` | Upload ảnh (để trống = tắt) |
| `SEPAY_API_KEY` | Webhook SePay tự xác nhận chuyển khoản (để trống = thu ngân xác nhận tay) |
| `BOOTSTRAP_ENABLED`, `BOOTSTRAP_PASSWORD` | Tạo dữ liệu tối thiểu cho database trống (`BOOTSTRAP_PASSWORD` >= 12 ký tự) |
| `TAKEAWAY_PAYMENT_TIMEOUT_MINUTES` | Hủy đơn mang về chưa thanh toán (mặc định 30 phút) |
| `VITE_API_BASE_URL` | (Frontend) URL backend khi triển khai riêng; khi dev, Vite proxy `/api/v1` tới `http://127.0.0.1:8080` |

> [!CAUTION]
> Không commit `.env`, `*.pem`, `*.key`, `_keys_backup/`, `.local-run/`. Khóa JWT của mỗi máy khác nhau (sinh tự động); đổi khóa chỉ làm phiên đăng nhập hết hạn. Trên server, secret lấy từ biến môi trường/secret manager.

## 9. Kiểm thử

Backend chạy integration test trên **schema riêng `savoris_test`** của database local (Flyway xóa và dựng lại schema này mỗi lần chạy, **không đụng schema `public`**).

```powershell
# Backend: nạp .env và trỏ test tới đúng cổng PostgreSQL
. .\database\_common.ps1; Import-DotEnv
$env:TEST_DB_URL = "jdbc:postgresql://localhost:$($env:DB_PORT)/$($env:DB_NAME)?currentSchema=savoris_test"
cd savoris_be
.\mvnw.cmd -B test

# Frontend
cd ..\savoris_fe
npm ci
npm run lint        # oxlint
npm run typecheck   # tsc --noEmit
npm test            # vitest
npm run build       # tsc -b + vite build
```

Kết quả kiểm thử gần nhất (16/12/2026):
- **Backend:** **185 test, 0 lỗi, 1 bỏ qua** (`PeakLoadTest`, chủ đích).
- **Frontend:** **38 file / 140 test pass**, `oxlint` 0 lỗi, `typecheck` 0 lỗi, `vite build` thành công.

## 10. Triển khai

- **Backend:** [savoris_be/Dockerfile](savoris_be/Dockerfile) (build context `savoris_be/`, Java 17, múi giờ `Asia/Ho_Chi_Minh`) hoặc `Procfile`. Cung cấp `PORT`, `DB_*`, `JWT_*_KEY_PATH`, `CORS_ALLOWED_ORIGINS` qua biến môi trường. Flyway tự migrate khi khởi động.
- **Frontend:** Vercel, thư mục đầu ra `dist`, rewrite SPA trong [vercel.json](savoris_fe/vercel.json); đặt `VITE_API_BASE_URL` trỏ tới backend.

## 11. Xử lý sự cố

| Triệu chứng | Cách xử lý |
|---|---|
| `Docker is not running` | Mở Docker Desktop rồi chạy lại |
| Cổng 5432/8080/5173 bận | Tắt chương trình đang dùng cổng, hoặc đổi `DB_PORT`/`BACKEND_PORT` trong `.env` |
| Backend không lên | Xem `.local-run/backend.err.log` và `backend.out.log` |
| Test backend lỗi `password authentication failed` | Chưa nạp `.env` hoặc sai cổng: làm đúng các lệnh ở [mục 9](#9-kiểm-thử) (đặt `TEST_DB_URL`) |
| Đăng nhập báo thiếu quyền sau khi pull | Đăng xuất và đăng nhập lại để nhận vai trò/quyền mới |
| Quên mật khẩu DB | Xem `.env`; muốn tạo DB mới hoàn toàn: `docker compose down -v` (xóa dữ liệu Docker **của dự án này**) rồi chạy lại `start-local.ps1` |
