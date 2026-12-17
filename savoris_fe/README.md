# SAVORIS — Website khách hàng & Giao diện quản trị/vận hành

Ứng dụng frontend **React 19.2 + TypeScript 6.0 + Vite 8.3** của hệ thống SAVORIS, giao tiếp với Backend Spring Boot qua `/api/v1` (trên môi trường dev, Vite tự proxy `/api/v1` sang `http://127.0.0.1:8080`).

> Xem hướng dẫn cài đặt đầy đủ, kiến trúc CSDL `V52`, biến môi trường và quy trình database tại [README.md ở thư mục gốc](../README.md).

## Chạy nhanh trên máy local

```powershell
# Khuyến nghị: từ thư mục gốc chạy đồng bộ PostgreSQL + Backend + Frontend
cd ..
powershell -ExecutionPolicy Bypass -File .\start-local.ps1

# Hoặc chạy riêng Frontend dev server (http://localhost:5173)
npm ci
npm run dev
```

Tài khoản mẫu và mật khẩu phát triển (`Savoris@Dev2026`): xem [mục Tài khoản mẫu](../README.md#5-tài-khoản-mẫu).

## Cổng truy cập & 4 vai trò chính

- **Khách hàng:** Trang chủ (`/`), thực đơn chi nhánh (`/thuc-don`), chi tiết chi nhánh (`/chi-nhanh/:slug`), đặt bàn (`/dat-ban`), đặt món mang về (`/mang-ve` & `/don-mang-ve/:token`), hỗ trợ khách hàng (`/ho-tro`), tài khoản hội viên (`/tai-khoan`).
- **Nhân viên HR:** Cổng nhân viên (`/nhan-vien`) xem lịch sử chấm công & thu nhập dự kiến (tự động khóa khi nhân viên nghỉ việc).
- **Quản trị & Vận hành (`/nha-hang/dang-nhap` → `/admin/*`):**

| Vai trò | Trang mặc định | Phạm vi & Chức năng chính |
|---|---|---|
| Quản trị chuỗi (`OWNER`) | `/admin/overview` | Toàn chuỗi: chi nhánh, nhân sự & mở khóa kỳ công HR, thực đơn & giá, khuyến mãi, đánh giá món, khách hàng & hội viên, xem kho toàn chuỗi & xuất Excel, báo cáo, cài đặt hệ thống (VAT, VietQR), nhật ký kiểm toán |
| Quản lý cơ sở (`BRANCH_MANAGER`) | `/admin/overview` | Chi nhánh: đơn hàng, đặt bàn & waitlist, sơ đồ bàn (bao gồm chuyển bàn giữa các khu vực), KDS, phê duyệt 2 cấp, kho & nhập hàng FEFO/giá vốn BQ, nhân sự & chấm công, khách hàng, báo cáo |
| Máy POS Quầy (`CASHIER`) | `/admin/pos` | Chi nhánh: POS gọi món tại bàn/mang về, bưng món, yêu cầu hủy món, thu tiền (tiền mặt/thẻ/VietQR/split tender) & mở/chốt ca thu ngân, đặt bàn & waitlist, hỗ trợ KH |
| Màn hình Bếp & Bar (`KITCHEN`) | `/admin/kitchen` | KDS bếp/bar tại chi nhánh, nhận chế biến → xong, báo sự cố, bật/tắt còn món (đồng bộ realtime qua SSE tới POS và website khách) |

## Lệnh kiểm tra & build

```powershell
npm run lint        # oxlint
npm run typecheck   # tsc --noEmit -p tsconfig.app.json
npm test            # vitest run
npm run test:e2e    # playwright test
npm run build       # tsc -b && vite build -> dist/
```

Build production xuất ra `dist/` (triển khai Vercel qua [vercel.json](vercel.json) với `VITE_API_BASE_URL` trỏ tới backend).
