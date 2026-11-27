# SAVORIS

Hệ thống quản lý chuỗi nhà hàng SAVORIS: website khách hàng, đặt bàn, mang đi (takeaway), POS, bếp, kho, báo cáo và phân quyền theo vai trò/chi nhánh.

| Thành phần | Thư mục | Công nghệ |
|---|---|---|
| Backend API | [savoris_be](savoris_be) | Spring Boot 4.1, Java 17, PostgreSQL 16, Flyway (37 migration) |
| Frontend | [savoris_fe](savoris_fe) | React 19, TypeScript, Vite |
| Database mẫu | [database](database) | `seed/savoris_dev_seed.sql` (đã ẩn danh) + script khôi phục |
| Tài liệu nâng cấp | [docs/upgrade](docs/upgrade) | Phân quyền, ERD, API, tiến độ |

> Repo này là **monorepo**: `savoris_be` và `savoris_fe` là thư mục thường (không phải submodule). Lịch sử cũ của hai repo riêng nằm ở `xdat310/savoris_be` và `xdat310/savoris-fe`.

## 1. Yêu cầu môi trường (Windows 10/11)

| Công cụ | Phiên bản | Ghi chú |
|---|---|---|
| Git | bất kỳ | Git for Windows kèm sẵn `openssl` (dùng tạo khóa JWT) |
| Java JDK | **17+** | `java -version` |
| Node.js | **20+** (đã thử trên 24) | `node -v`, npm đi kèm |
| Docker Desktop | bất kỳ | chạy PostgreSQL 16 (`docker compose`) |
| Maven | không cần cài | dùng `savoris_be/mvnw.cmd` |

Không cần cài PostgreSQL trực tiếp; nếu muốn dùng PostgreSQL có sẵn, đặt `DB_HOST/DB_PORT/DB_USERNAME/DB_PASSWORD` trong `.env` và tự tạo database rỗng `savoris`, rồi nạp seed bằng `psql -f database/seed/savoris_dev_seed.sql`.

## 2. Clone và chạy (3 lệnh)

```powershell
git clone https://github.com/junghyeontam/savoris_new.git
cd savoris_new
powershell -ExecutionPolicy Bypass -File .\start-local.ps1
```

Lần đầu `start-local.ps1` tự động:

1. Tạo `.env` từ `.env.example` với mật khẩu DB ngẫu nhiên (file này **không** được commit).
2. Tạo khóa JWT riêng của máy bạn trong `.local-run/` (**không** được commit).
3. Bật PostgreSQL bằng `docker compose up -d db`.
4. Tạo database `savoris` và nạp dữ liệu mẫu **chỉ khi database còn rỗng** (không bao giờ xóa/ghi đè database đã có dữ liệu).
5. Build backend (`mvnw`), chạy backend tại `http://localhost:8080`, cài `npm ci` và chạy frontend tại `http://localhost:5173`.

Kết quả:

- Website: <http://localhost:5173>
- Đăng nhập nhân viên: <http://localhost:5173/nha-hang/dang-nhap>
- Swagger: <http://localhost:8080/api/v1/swagger-ui/index.html>

Dừng backend/frontend: `.\stop-local.ps1` (PostgreSQL vẫn chạy, dữ liệu giữ nguyên).
Build lại backend sau khi pull code mới: `.\start-local.ps1 -Rebuild` (khi backend đang dừng).

## 3. Pull code mới

```powershell
git pull origin main
.\stop-local.ps1
.\start-local.ps1 -Rebuild
```

Migration mới (Flyway) tự chạy khi backend khởi động; database hiện có không bị xóa.

## 4. Tài khoản mẫu

Mật khẩu dùng chung cho **mọi** tài khoản mẫu (chỉ dành cho máy phát triển): `Savoris@Dev2026`

| Vai trò | Tên đăng nhập |
|---|---|
| Chủ chuỗi (OWNER) | `admin` |
| Kế toán | `ketoan` |
| Quản lý chi nhánh | `quanly`, `quanly2` |
| Lễ tân | `letan` |
| Phục vụ | `phucvu` |
| Thu ngân | `thungan`, `thungan2` |
| Bếp | `daubep` |
| Pha chế | `phache` |

Khách hàng mẫu (đăng nhập `/tai-khoan`): số điện thoại `0910000001`, `0910000002`, cùng mật khẩu trên.
Dữ liệu cá nhân trong seed đã được thay bằng dữ liệu giả; token đăng nhập, nhật ký kiểm toán và phiếu hỗ trợ không nằm trong seed.

## 5. Cơ sở dữ liệu

- Loại: **PostgreSQL 16**, schema do **Flyway** quản lý (`savoris_be/src/main/resources/db/migration`, V1–V37).
- File dữ liệu mẫu: [database/seed/savoris_dev_seed.sql](database/seed/savoris_dev_seed.sql) — gồm cấu trúc bảng, khóa chính/ngoại, chỉ mục, vai trò, quyền, chi nhánh, bàn, thực đơn, khuyến mãi, đơn mẫu và `flyway_schema_history`.
- Khôi phục thủ công vào database trống (an toàn, bỏ qua nếu database đã có bảng):

  ```powershell
  .\database\restore-db.ps1                      # vào DB_NAME trong .env (mặc định savoris)
  .\database\restore-db.ps1 -DbName savoris_dev2 # hoặc một database mới khác
  ```

- Tạo lại seed từ database đang chạy của bạn (chỉ đọc DB gốc, ẩn danh trên bản sao tạm, quy tắc ở [database/sanitize.sql](database/sanitize.sql)):

  ```powershell
  .\database\export-seed.ps1
  ```

- Ảnh món ăn là file tĩnh trong `savoris_fe/public/images` (đường dẫn tương đối `/images/...`), nên không nằm trong DB. Ảnh tải lên qua chức năng upload dùng Cloudinary khi đặt `CLOUDINARY_URL` trong `.env`; nếu để trống, hệ thống tắt upload ảnh món và giữ mã QR ngân hàng trong database.

## 6. Cấu hình

Toàn bộ biến môi trường được mô tả trong [.env.example](.env.example). Backend đọc: `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, `JWT_PRIVATE_KEY_PATH`, `JWT_PUBLIC_KEY_PATH`, `CORS_ALLOWED_ORIGINS`, `CLOUDINARY_URL`, `SEPAY_API_KEY`… (xem `savoris_be/src/main/resources/application.yml`). Frontend gọi `/api/v1` qua proxy Vite tới `http://127.0.0.1:8080`; khi triển khai riêng, đặt `VITE_API_BASE_URL`.

**Bảo mật:** không commit `.env`, `*.pem`, `_keys_backup/`, `.local-run/`. Khóa JWT của mỗi thành viên khác nhau (sinh tự động); đổi khóa chỉ làm phiên đăng nhập hết hạn.

## 7. Kiểm thử

```powershell
# Backend (chạy trên schema riêng savoris_test của DB local, không đụng schema public)
cd savoris_be
$env:DB_USERNAME="savoris"; $env:DB_PASSWORD="<mật khẩu trong .env>"
.\mvnw.cmd test

# Frontend
cd savoris_fe
npm ci
npm test            # vitest
npm run build       # tsc + vite build
npm run lint
```

## 8. Xử lý sự cố

| Triệu chứng | Cách xử lý |
|---|---|
| `Docker is not running` | Mở Docker Desktop rồi chạy lại |
| Cổng 5432/8080/5173 bận | Tắt chương trình đang dùng cổng, hoặc đổi `DB_PORT`/`BACKEND_PORT` trong `.env` |
| Backend không lên | Xem `.local-run/backend.err.log` và `backend.out.log` |
| Quên mật khẩu DB | Xem `.env`; muốn tạo DB mới hoàn toàn: `docker compose down -v` (xóa dữ liệu Docker **của dự án này**) rồi chạy lại `start-local.ps1` |
