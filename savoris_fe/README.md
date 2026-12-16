# SAVORIS — Website khách hàng & Giao diện quản trị/vận hành

Ứng dụng frontend React 19 + TypeScript + Vite 8 của hệ thống SAVORIS, gọi Backend Spring Boot qua `/api/v1` (khi dev, Vite tự proxy sang `http://127.0.0.1:8080`).

> Xem hướng dẫn cài đặt đầy đủ, tài khoản mẫu, biến môi trường và quy trình database tại [README.md ở thư mục gốc](../README.md).

## Chạy nhanh trên máy local

```powershell
# Khuyến nghị: từ thư mục gốc chạy cả DB + Backend + Frontend
cd ..
powershell -ExecutionPolicy Bypass -File .\start-local.ps1

# Hoặc chạy riêng Frontend dev server (http://localhost:5173)
npm install
npm run dev
```

Tài khoản mẫu và mật khẩu phát triển (`Savoris@Dev2026`): xem [mục Tài khoản mẫu](../README.md#5-tài-khoản-mẫu).

## Cổng truy cập & 4 vai trò chính

- **Khách hàng:** Trang chủ (`/`), thực đơn chi nhánh (`/thuc-don`), đặt bàn (`/dat-ban`), mang về (`/mang-ve`), hỗ trợ khách hàng (`/ho-tro`), tài khoản hội viên (`/tai-khoan`).
- **Nhân viên HR:** Cổng nhân viên (`/nhan-vien`) xem lịch sử chấm công & thu nhập dự kiến.
- **Quản trị & Vận hành (`/nha-hang/dang-nhap` → `/admin/*`):**

| Vai trò | Vào thẳng | Phạm vi & Chức năng chính |
|---|---|---|
| Quản trị chuỗi (`OWNER`) | `/admin/overview` | Toàn chuỗi: chi nhánh, nhân sự & mở khóa kỳ công, thực đơn & giá, khuyến mãi, đánh giá món, khách hàng & hội viên, xem kho toàn chuỗi & xuất Excel, báo cáo, cài đặt hệ thống, nhật ký |
| Quản lý cơ sở (`BRANCH_MANAGER`) | `/admin/overview` | Trong chi nhánh: đơn hàng, đặt bàn, sơ đồ bàn, bếp, phê duyệt 2 cấp, kho & nhập hàng, nhân sự & chấm công, khách hàng, báo cáo chi nhánh |
| Máy POS Quầy (`CASHIER`) | `/admin/pos` | Trong chi nhánh: POS gọi món/bưng món/hủy món, thu tiền & ca thu ngân, đặt bàn & waitlist, mang về, khách hàng, hỗ trợ KH |
| Màn hình Bếp & Bar (`KITCHEN`) | `/admin/kitchen` | KDS bếp/bar tại chi nhánh, nhận nấu → xong, báo sự cố, bật/tắt còn món |

## Lệnh kiểm tra & build

```powershell
npm run lint        # oxlint
npm run typecheck   # tsc --noEmit
npm test            # vitest
npm run build       # tsc -b + vite build -> dist/
```

Build production xuất ra `dist/` (triển khai Vercel qua [vercel.json](vercel.json) với `VITE_API_BASE_URL` trỏ tới backend).
