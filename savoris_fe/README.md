# Savoris — website và giao diện nhân viên

## Website công khai không phụ thuộc backend

Trang chủ, trang giới thiệu chi nhánh, thực đơn giới thiệu và thư viện ảnh được render trực tiếp từ frontend. Không gọi API CMS hoặc API đăng nhập khi mở các trang này.

- Nội dung, ảnh, thông tin và đường dẫn chi nhánh: `src/content/website.ts`.
- Ảnh đóng gói cùng website: `public/images/` (dùng đường dẫn `/images/ten-anh.webp`).
- Thành phần giao diện và responsive: `src/components/site/RestaurantWebsite.tsx` và `restaurant-website.css`.
- Khi sửa nội dung hoặc ảnh, build/deploy lại frontend. Các màn hình CMS backend cũ không cập nhật những trang tĩnh này.

Chỉ cần `npm run dev` để xem website giới thiệu trên máy; backend có thể tắt. Đặt bàn, đơn hàng, thực đơn đang bán và đăng nhập vẫn dùng API để lấy dữ liệu thực. Trang thực đơn giới thiệu không phải bảng giá hoặc tồn kho trực tiếp.

Trợ lí alibibee trả lời các hướng dẫn phổ biến ngay trên frontend qua `src/components/site/assistant-knowledge.ts`, dùng chung thông tin chi nhánh và món giới thiệu trong `website.ts`. Hỗ trợ tiếng Việt có/không dấu, nhớ chi nhánh trong cuộc trò chuyện và dẫn khách tới đúng trang thao tác. Không xác nhận giá, giờ mở cửa, tình trạng bàn hoặc thực hiện đặt/hủy đơn trong chat.

Câu hỏi ngoài phạm vi hướng dẫn vẫn thử `POST /public/ai/chat` với lịch sử 10 tin nhắn gần nhất; thời gian chờ tối đa 8 giây. Backend main hiện chưa có endpoint này. Nếu API thiếu, trợ lý chuyển về hướng dẫn và ngừng gọi lại endpoint đó trong vòng đời component. Nếu API gặp lỗi khác, khách vẫn dùng được các câu hỏi phổ biến. Nhãn “AI” chỉ xuất hiện với câu trả lời nhận từ API; hướng dẫn có sẵn được ghi rõ là “Hướng dẫn Savoris”. Không lưu cuộc trò chuyện vào trình duyệt và không đặt khóa dịch vụ AI vào frontend. Liên kết chuyển tiếp nhân viên trong chat đã bỏ vì backend main cũng chưa có API support-tickets; không hiển thị lời hứa kết nối nhân viên khi chưa hỗ trợ.

Build bằng `npm run build`; Vercel dùng thư mục đầu ra `dist`. Ảnh WebP và font đều nằm trong bản build. Giữ `VITE_API_BASE_URL` trỏ tới backend triển khai nếu cần các chức năng đặt bàn/đặt món trên Vercel; biến này không ảnh hưởng tới ảnh và nội dung giới thiệu.

React + Vite + TypeScript. Gọi backend Spring Boot qua `/api/v1` (Vite tự chuyển tiếp sang `http://localhost:8080`, nên không vướng CORS khi chạy dev).

## Chạy

```bash
# 1. Backend (thư mục cạnh repo này), cần PostgreSQL đang chạy
cd ../savoris_be && ./mvnw spring-boot:run

# 2. Frontend (repo này)
npm install
npm run dev          # http://localhost:5173
```

Tài khoản demo (database trống sẽ tự có dữ liệu mẫu): `owner` / `Owner@123`; `manager1..9`, `cashier1..9`, `chef1..9`, `waiter1..9` / `Staff@123`. Màn hình đăng nhập có nút điền nhanh.

## Màn hình theo vai trò

| Vai trò | Vào thẳng | Làm gì |
|---|---|---|
| Thu ngân, phục vụ | Bán hàng | Sơ đồ bàn, gọi món từ bảng phấn, gọi thêm / huỷ món, mã khuyến mãi, tích điểm theo SĐT, thu tiền mặt và tiền thối |
| Đầu bếp | Bếp | Hàng đợi món (gọi trước làm trước), nhận nấu → xong → bưng, báo hết món, tải bếp |
| Quản lý chi nhánh | Quản lý | Nhân viên, ca làm & bảng công, giá riêng / hết món, đặt bàn, sức chứa bếp; thêm Bán hàng, Bếp, Kho |
| Kho | Kho & nhập hàng | Tồn kho, nguyên liệu sắp hết, phiếu nhập |
| Chủ chuỗi | Toàn chuỗi | 9 chi nhánh trên một bảng, menu chung, khuyến mãi, VAT; chọn chi nhánh để xem mọi màn hình khác |

Mọi vai trò có "Ca của tôi" để chấm công vào/ra.

## Lệnh khác

```bash
npm run build      # kiểm tra kiểu + build production vào dist/
npm run lint
npm run gen:api    # sinh lại src/api/types.ts từ Swagger của backend đang chạy
```
