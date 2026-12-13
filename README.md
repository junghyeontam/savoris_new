# SAVORIS

Hệ thống quản lý chuỗi nhà hàng SAVORIS: website khách hàng, đặt bàn, đặt món mang về (takeaway), POS & thu ngân, màn hình bếp (KDS), kho & mua hàng, khuyến mãi, hội viên, báo cáo và phân quyền theo **vai trò + phạm vi chi nhánh**.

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
6. Khi backend khởi động, Flyway tự chạy các migration còn thiếu (seed đang ở V37 → tự nâng lên **V41**, xem [mục 6](#6-cơ-sở-dữ-liệu)).

Địa chỉ sau khi chạy:

| Trang | URL |
|---|---|
| Website khách hàng | <http://localhost:5173> |
| Đăng nhập nhân viên | <http://localhost:5173/nha-hang/dang-nhap> |
| Tài khoản khách hàng | <http://localhost:5173/tai-khoan> |
| Swagger UI | <http://localhost:8080/api/v1/swagger-ui/index.html> |

- Dừng backend/frontend: `.\stop-local.ps1` (PostgreSQL vẫn chạy, dữ liệu giữ nguyên).
- Log chạy: `.local-run/backend.out.log`, `backend.err.log`, `frontend.out.log`.

## 3. Cập nhật code mới

```powershell
git pull origin main
.\stop-local.ps1
.\start-local.ps1 -Rebuild
```

Migration mới (Flyway) tự chạy khi backend khởi động. Database hiện có **không bị xóa**; các migration chỉ bổ sung/chuyển đổi dữ liệu.

> [!IMPORTANT]
> Bản cập nhật gần nhất gộp vai trò từ 8 xuống 5 (V39). Sau khi pull, người dùng đang đăng nhập với vai trò cũ nên **đăng xuất và đăng nhập lại** để nhận quyền mới.

## 4. Vai trò và phân quyền

Hệ thống dùng **5 vai trò** (từ V39). Quyền được kiểm tra ở backend theo *permission + phạm vi chi nhánh* (`RolePermissions`, `BranchAccessGuard`); frontend chỉ ẩn/hiện giao diện.

| Vai trò | Mã | Phạm vi | Trang chính | Việc chính |
|---|---|---|---|---|
| Chủ chuỗi | `OWNER` | Toàn chuỗi | `/admin/overview` | Mọi chức năng: chi nhánh, nhân sự, thực đơn chuỗi, khuyến mãi, báo cáo, cài đặt, kiểm toán, duyệt yêu cầu |
| Quản lý chi nhánh | `BRANCH_MANAGER` | Chi nhánh được giao | `/admin/overview` | Vận hành chi nhánh, nhân sự & ca, kho, duyệt giảm giá/hoàn tiền/hủy món, báo cáo chi nhánh |
| Thu ngân & Lễ tân | `CASHIER` | Chi nhánh được giao | `/admin/billing` | Thu tiền (tiền mặt, thẻ, chuyển khoản/VietQR, split tender), mở/chốt ca, đơn mang về, **đặt bàn, waitlist, check-in, xếp bàn** |
| Phục vụ | `WAITER` | Bàn được phân công | `/phuc-vu` | Mở đơn tại bàn, gọi món, bưng món, yêu cầu thanh toán/hủy món, đóng gói & bàn giao đơn mang về |
| Bếp & Quầy bar | `KITCHEN` | Trạm bếp + bar tại chi nhánh | `/admin/kitchen` | KDS chung (lọc Tất cả/Bếp/Bar), nhận chế biến, báo xong, báo sự cố, bật/tắt còn món |

Các vai trò cũ đã ngừng dùng (giữ bản ghi để không vỡ khóa ngoại lịch sử, `roles.active = false`):

| Vai trò cũ | Chuyển thành |
|---|---|
| `HOST` (Lễ tân) | gộp vào `CASHIER` |
| `BAR` (Pha chế) | gộp vào `KITCHEN` |
| `ACCOUNTANT` (Kế toán) | gỡ bỏ; quyền xem tài chính thuộc `OWNER`. Tài khoản kế toán cũ chuyển sang `RESIGNED` và bị thu hồi phiên đăng nhập |

Chi tiết: [04_ROLE_PERMISSION_MATRIX.md](docs/upgrade/04_ROLE_PERMISSION_MATRIX.md), [09_ENDPOINT_POLICY.md](docs/upgrade/09_ENDPOINT_POLICY.md), [BAO_CAO_PHAN_QUYEN_VA_LUONG_NGHIEP_VU.md](docs/upgrade/BAO_CAO_PHAN_QUYEN_VA_LUONG_NGHIEP_VU.md).

## 5. Tài khoản mẫu

Mật khẩu dùng chung cho **mọi** tài khoản mẫu (chỉ dành cho máy phát triển): `Savoris@Dev2026`

Trạng thái sau khi backend đã chạy migration tới V41:

| Vai trò | Tên đăng nhập | Chi nhánh |
|---|---|---|
| Chủ chuỗi (`OWNER`) | `admin` | Toàn chuỗi |
| Quản lý chi nhánh (`BRANCH_MANAGER`) | `quanly` | CN01 – Hoàn Kiếm |
| Quản lý chi nhánh (`BRANCH_MANAGER`) | `quanly2` | CN02 – Cầu Giấy |
| Thu ngân & Lễ tân (`CASHIER`) | `thungan`, `letan` | CN01 |
| Thu ngân & Lễ tân (`CASHIER`) | `thungan2` | CN02 |
| Phục vụ (`WAITER`) | `phucvu` | CN01 |
| Bếp & Quầy bar (`KITCHEN`) | `daubep`, `phache` | CN01 |

- `ketoan` (Kế toán cũ) đã bị vô hiệu (`RESIGNED`) và **không đăng nhập được** nữa.
- Khách hàng mẫu (đăng nhập tại `/tai-khoan`): số điện thoại `0910000001`, `0910000002`, cùng mật khẩu trên.
- Dữ liệu cá nhân trong seed đã được thay bằng dữ liệu giả; token đăng nhập, nhật ký kiểm toán và phiếu hỗ trợ không nằm trong seed.

**Database trống hoàn toàn (không dùng seed):** đặt `BOOTSTRAP_ENABLED=true` và `BOOTSTRAP_PASSWORD=<mật khẩu>` khi chạy backend để tạo chi nhánh CN01–CN04 và 5 tài khoản `admin`, `quanly`, `thungan`, `phucvu`, `daubep`. Đổi mật khẩu sau lần đăng nhập đầu.

## 6. Cơ sở dữ liệu

- Loại: **PostgreSQL 16**. Schema do **Flyway** quản lý tại [`savoris_be/src/main/resources/db/migration`](savoris_be/src/main/resources/db/migration) (**V1–V41**). Hibernate chỉ `validate`, không tự sửa schema.
- Seed mẫu: [database/seed/savoris_dev_seed.sql](database/seed/savoris_dev_seed.sql) — cấu trúc bảng, khóa, chỉ mục, vai trò, quyền, chi nhánh, bàn, thực đơn, khuyến mãi, đơn mẫu và `flyway_schema_history` tới **V37**. Các migration V38–V41 tự chạy ở lần khởi động backend đầu tiên.
- Nguyên tắc: mọi thay đổi schema là **migration Flyway bổ sung**; không sửa migration đã phát hành, không `clean` database ứng dụng. Tiền dùng `numeric`/`BigDecimal`; đơn hàng lưu snapshot tên/giá/thuế món.

### Thay đổi CSDL gần đây (V38–V41)

| Migration | Nội dung |
|---|---|
| [V38](savoris_be/src/main/resources/db/migration/V38__drop_unused_tables_and_columns.sql) | Xóa 5 bảng không dùng: `stock_counts`, `stock_count_items`, `deliveries`, `notifications`, `site_config`. Xóa cột chết: `dining_tables.qr_token`, `order_items.ordered_by_guest`, `order_items.void_resolution`, `orders.delivery_address/delivery_phone/delivery_fee`, `ingredients.lead_time_days/safety_days`, `approval_requests.decided_on_behalf_of`, `refresh_tokens.device_info/ip_address`, `stock_movements.stock_count_id` |
| [V39](savoris_be/src/main/resources/db/migration/V39__consolidate_roles.sql) | Gộp vai trò 8 → 5: `HOST → CASHIER` (CASHIER được thêm quyền đặt bàn/xếp bàn), `BAR → KITCHEN`, gỡ `ACCOUNTANT`. Chuyển `staff_role_assignments` an toàn (thu hồi bản trùng), cập nhật ràng buộc `staffs_role_check`, vô hiệu vai trò cũ |
| [V40](savoris_be/src/main/resources/db/migration/V40__sync_branch_manager_assignments.sql) | Đồng bộ `staffs.branch_id/role` với `branches.manager_id`, thu hồi/bổ sung phân công `LEGACY_PRIMARY` của quản lý chi nhánh |
| [V41](savoris_be/src/main/resources/db/migration/V41__sync_branches_data_and_managers.sql) | Điền thông tin thật cho CN01–CN04 (Hoàn Kiếm, Cầu Giấy, Tây Hồ, Long Biên – Hà Nội) **chỉ khi còn là dữ liệu mặc định**; đồng bộ hai chiều quản lý ↔ chi nhánh |

Mã nguồn tương ứng: đã xóa `DeliveryEntity`, `NotificationEntity`, `StockCountEntity`, `StockCountItemEntity` và enum `DeliveryStatus`, `NotificationType`, `StockCountStatus`, `VoidResolution`.

### Script database

```powershell
# Khôi phục seed vào database trống (bỏ qua nếu database đã có bảng)
.\database\restore-db.ps1                       # vào DB_NAME trong .env (mặc định savoris)
.\database\restore-db.ps1 -DbName savoris_dev2  # hoặc một database mới khác

# Xuất seed mới từ database đang chạy (chỉ đọc DB gốc, ẩn danh trên bản sao tạm theo database/sanitize.sql)
.\database\export-seed.ps1
```

> [!TIP]
> Sau khi backend đã chạy tới V41 trên máy bạn, có thể chạy `export-seed.ps1` để seed trong repo phản ánh luôn schema mới (bỏ bước migration V38–V41 ở máy khác).

Ảnh món ăn là file tĩnh trong `savoris_fe/public/images` (đường dẫn `/images/...`), không nằm trong DB. Upload ảnh dùng Cloudinary khi đặt `CLOUDINARY_URL`; để trống thì tắt upload ảnh món và mã QR ngân hàng được lưu trong database.

## 7. Cấu trúc mã nguồn

```text
savoris_new/
├─ savoris_be/                      Backend Spring Boot
│  ├─ src/main/java/com/savoris/
│  │  ├─ controller/                REST API (/api/v1/...): auth, branches, orders, payments, kitchen,
│  │  │                             reservations, waitlist, inventory, purchasing, promotions, reports...
│  │  ├─ service/ + service/impl/   Nghiệp vụ, transaction, tính tiền, audit
│  │  ├─ security/                  JWT, RolePermissions, BranchAccessGuard, phân công vai trò
│  │  ├─ entity/ repository/ dto/   JPA entity, Spring Data repository, request/response
│  │  ├─ constant/                  Enum + validator SĐT Việt Nam (@VietnamesePhone, PhoneNumbers)
│  │  ├─ payment/                   SePay (webhook tự xác nhận chuyển khoản), VietQR
│  │  ├─ live/ notification/        SSE cập nhật thời gian thực, Web Push
│  │  └─ configuration/ exception/  Cấu hình, bootstrap dữ liệu, xử lý lỗi/validation
│  ├─ src/main/resources/db/migration/   Flyway V1–V41
│  ├─ src/test/java/com/savoris/    Integration test (PostgreSQL thật, schema savoris_test)
│  └─ docs/postman/                 Postman collection
├─ savoris_fe/                      Frontend React
│  └─ src/
│     ├─ pages/                     Website khách, đặt bàn, mang về, tài khoản, POS, bếp, kho...
│     ├─ admin/                     Trang quản trị /admin/* (tổng quan, đơn, thu ngân, sơ đồ bàn,
│     │                             bếp, chi nhánh, nhân sự, khuyến mãi, báo cáo, kiểm toán...)
│     ├─ components/                Website, trợ lý, UI dùng chung (Dialog, Toast...)
│     ├─ api/                       Client gọi /api/v1 + kiểu dữ liệu
│     └─ lib/                       Phân quyền giao diện (access.ts), định dạng, SĐT, nhập số
├─ database/                        Seed + restore/export/sanitize
├─ docs/                            Tài liệu nghiệp vụ & nâng cấp
├─ docker-compose.yml               PostgreSQL 16 cho máy local
└─ start-local.ps1 / stop-local.ps1 Chạy/dừng toàn bộ hệ thống
```

Một số điểm nghiệp vụ đáng chú ý trong bản hiện tại:

- **Số điện thoại Việt Nam** được kiểm tra và chuẩn hóa ở cả backend (`@VietnamesePhone`) và frontend (`lib/phone.ts`) cho khách hàng, nhân viên, chi nhánh, đặt bàn, đơn mang về.
- **Validation request** (`@Valid`) trên các controller; lỗi trả về dạng `VALIDATION_ERROR` kèm danh sách trường.
- **Chi nhánh**: gán/gỡ quản lý (`DELETE /branches/{id}/manager`), không cho sửa chi nhánh đã đóng.
- **Hoàn tiền split tender**: hoàn phần tiền mặt trước, phần còn lại theo phương thức khác.
- **Khuyến mãi**: kích hoạt lại mã (`PUT /promotions/{id}/activate`) có audit.
- **Đơn hàng**: chặn mở đơn trên bàn đang bảo trì, kiểm tra khoảng ngày lọc hợp lệ.

## 8. Cấu hình

Biến môi trường mô tả trong [.env.example](.env.example) và [application.yml](savoris_be/src/main/resources/application.yml):

| Biến | Ý nghĩa |
|---|---|
| `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | Kết nối PostgreSQL (`start-local.ps1` tự ghép `DB_URL` từ `DB_HOST`/`DB_PORT`/`DB_NAME`) |
| `JWT_PRIVATE_KEY_PATH`, `JWT_PUBLIC_KEY_PATH` | Khóa ký JWT dạng `file:/...` (local: `.local-run/`) |
| `CORS_ALLOWED_ORIGINS` | Origin frontend được gọi API |
| `CLOUDINARY_URL` | Upload ảnh (để trống = tắt) |
| `SEPAY_API_KEY` | Webhook SePay tự xác nhận chuyển khoản (để trống = thu ngân xác nhận tay) |
| `BOOTSTRAP_ENABLED`, `BOOTSTRAP_PASSWORD` | Tạo dữ liệu tối thiểu cho database trống |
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

Kết quả gần nhất (13/12/2026): backend **172 test, 0 lỗi, 1 bỏ qua** (`PeakLoadTest`, chủ đích); frontend **34 file / 132 test pass**, typecheck và build thành công.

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
