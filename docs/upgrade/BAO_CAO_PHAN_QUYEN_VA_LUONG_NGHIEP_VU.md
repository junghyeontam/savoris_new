# BÁO CÁO PHÂN QUYỀN, CHỨC NĂNG THEO ROLE & LUỒNG LOGIC NGHIỆP VỤ — SAVORIS

- **Dự án:** Hệ thống quản lý chuỗi nhà hàng **SAVORIS** (`savoris_be` — Spring Boot 4 / Java 17 / PostgreSQL / Flyway `V1–V35`; `savoris_fe` — React / TypeScript / Vite)
- **Ngày tổng hợp:** 25/11/2026
- **Trạng thái kiểm thử hiện tại:**
  - **Backend:** `148` test tích hợp chạy — **148 pass / 0 fail / 0 error** (`1 skip` có chủ đích của `PeakLoadTest`)
  - **Frontend:** `tsc -b` **0 lỗi**, Vitest **23/23 file pass**, `vite build` **0 cảnh báo** (`index.js` ~334 kB sau code splitting)

---

## 1. Kiến trúc Phân quyền & Bảo mật tổng thể

Hệ thống SAVORIS áp dụng cơ chế **RBAC theo quyền chi tiết (Permission-based) + Kiểm soát phạm vi dữ liệu (Data Scope) ở Backend là nguồn sự thật duy nhất**; Frontend chỉ dùng danh sách quyền trả về từ `/auth/me` để hiển thị/ẩn giao diện tương ứng.

1. **Cách ly tuyệt đối 2 không gian xác thực (JWT Isolation):**
   - **Nhân viên (`STAFF`):** JWT ký RS256 chứa `staffId` và tập `Permission` tổng hợp từ các vai trò đang hoạt động (`staff_role_assignments`). Bị chặn hoàn toàn khi gọi `/customer/**` (`403`).
   - **Khách hàng hội viên (`CUSTOMER`):** JWT riêng có `tokenType = CUSTOMER_ACCESS`, gán `CustomerPrincipal` + `ROLE_CUSTOMER`. Bị chặn tuyệt đối ở toàn bộ API nhân viên (`403`).
   - **Khách vãng lai (`PUBLIC`):** Chỉ truy cập các endpoint công khai (`/public/**`, `/reservations/guest/**`, `/customer/auth/**`).
2. **Mô hình phạm vi dữ liệu (`BranchAccessGuard` + `Authz`):**
   - `GLOBAL` (`CHAIN_SCOPE`): Áp dụng cho **Chủ chuỗi (`OWNER`)** và **Kế toán (`ACCOUNTANT`)**.
   - `BRANCH`: Mọi nhân viên chi nhánh chỉ được xem và thao tác dữ liệu thuộc chi nhánh mình có assignment hợp lệ; quyền và chi nhánh phải đến từ **cùng một assignment** (tránh nâng quyền chéo chi nhánh).
   - `OWN` (`FLOOR_VIEW_OWN`, `ORDER_VIEW_OWN`): **Phục vụ (`WAITER`)** chỉ thấy và thao tác trên các bàn được phân công cho chính mình.
3. **Đa vai trò & Chống tự cấp quyền (`P1-AUTH-001`, `P1-AUTH-004`):**
   - Hỗ trợ gán nhiều vai trò cho 1 nhân viên theo phạm vi chi nhánh/toàn chuỗi (`staff_role_assignments`), có thời hạn hiệu lực (`valid_to`).
   - **Cấm tự cấp/thu hồi vai trò của chính mình**; Quản lý chi nhánh chỉ được gán vai trò thuộc đội chi nhánh (`HOST`, `WAITER`, `CASHIER`, `KITCHEN`, `BAR`) trong chi nhánh mình quản lý.
4. **Phân tách trách nhiệm (Separation of Duties) & Kiểm soát nhạy cảm:**
   - Hủy món đã gửi bếp, giảm giá vượt ngưỡng chi nhánh (>10%), và hoàn tiền đều đi qua bảng `approval_requests` (`PENDING → APPROVED/REJECTED → EXECUTED/FAILED`). **Cấm người tạo tự duyệt yêu cầu của chính mình.**
   - Mọi thao tác nhạy cảm đều ghi `audit_logs` kèm `request_id` (`X-Correlation-ID`).
   - Tài khoản nhân viên mới / vừa reset mật khẩu / còn mật khẩu mặc định bị `PasswordChangeGate` chặn toàn bộ API cho tới khi đổi sang mật khẩu mạnh đạt `PasswordPolicy`.
5. **Đồng bộ thời gian thực (Realtime SSE):**
   - `LiveEntityListener` + `LiveChangePublisher` chỉ phát sự kiện SSE **sau khi transaction DB commit thành công** (không bao giờ phát sự kiện cho transaction rollback) tới 4 kênh: Đặt bàn, Bếp/Bar, Duyệt yêu cầu, và Vận hành chi nhánh.

---

## 2. Chi tiết từng Role, Chức năng được phân quyền & Mức độ hoàn thành

### 2.1. Khách vãng lai (`PUBLIC` — không cần đăng nhập)
- **Giao diện:** `/`, `/thuc-don`, `/chi-nhanh/:slug`, `/chi-nhanh/:slug/thuc-don`, `/dat-ban`, `/mang-ve/:branchSlug`, `/don-mang-ve/:token`, `/ho-tro`

| Chức năng | API Backend | Logic kiểm soát | Mức độ hoàn thành |
|---|---|---|---|
| Xem trang chủ, câu chuyện, không gian, chi nhánh | Frontend editorial + `/public/branches` | Hiển thị chi nhánh `ACTIVE`, trạng thái nhận đơn mang về | **Hoàn thành (100%)** |
| Xem thực đơn & sao đánh giá từng món | `GET /public/menu`, `/public/branches/{id}/menu`, `/public/reviews/summary`, `/public/reviews/dish/{id}` | Tự ẩn món/danh mục đã ẩn mềm, ẩn món không bán ở chi nhánh, báo tạm hết / hết tồn kho | **Hoàn thành (100%)** |
| Đặt bàn trực tuyến theo khung giờ thực | `GET /reservations/guest/slots`, `POST /reservations/guest` | Khóa dòng chi nhánh chống đặt trùng chỗ cuối; kiểm tra giờ mở cửa, ngày nghỉ, sức chứa | **Hoàn thành (95%)** *(thiếu đặt cọc online & SMS tự động)* |
| Đặt món mang về & ước tính giờ nhận | `POST /public/takeaway-orders/estimate`, `POST /public/takeaway-orders`, `GET /public/takeaway-orders/{token}` | Kiểm tra tải bếp, cờ `takeawayAvailable`; tạo đơn ở `AWAITING_PAYMENT` (chưa gửi bếp); hỗ trợ VietQR/SePay + Tiền mặt tại quầy + Web Push | **Hoàn thành (100%)** |
| Gửi yêu cầu hỗ trợ & nhắn tin theo mã phiếu | `POST /public/support-tickets`, `GET/POST /public/support-tickets/{code}/messages` | Bảo vệ bằng `X-Support-Token` (chỉ lưu hash SHA-256), giới hạn tối đa 3 phiếu mở / SĐT | **Hoàn thành (95%)** *(chưa có rate limit theo IP)* |
| Trợ lý AI chat góc phải | `POST /public/ai/chat` (chưa nối LLM backend) | FE tự động chuyển chế độ tư vấn dự phòng thân thiện khi backend chưa bật LLM | **Chưa tích hợp LLM (Dự phòng ổn định)** |

---

### 2.2. Khách hàng hội viên (`CUSTOMER` — JWT `ROLE_CUSTOMER`)
- **Giao diện:** `/tai-khoan`, thanh header tài khoản, đánh giá trực tiếp trong modal chi tiết món tại `/thuc-don`

| Chức năng | API Backend | Logic kiểm soát | Mức độ hoàn thành |
|---|---|---|---|
| Đăng ký / Đăng nhập / Đổi mật khẩu / Cập nhật hồ sơ | `/customer/auth/{register,login}`, `/customer/me`, `/customer/me/password` | Đăng ký trùng SĐT cũ tự động **kế thừa toàn bộ điểm, hạng, lịch sử đặt bàn & đơn hàng**; JWT tách biệt tuyệt đối với nhân viên | **Hoàn thành (95%)** *(chưa có OTP SĐT)* |
| Theo dõi hạng thành viên & tiến độ tích điểm | `GET /customer/me` | 4 hạng `BRONZE` (×1.0) → `SILVER` (×1.1) → `GOLD` (×1.25) → `PLATINUM` (×1.5), tự động tính lại khi hoàn tất đơn / hoàn tiền | **Hoàn thành (100%)** |
| Xem lịch sử đặt bàn & lịch sử đơn hàng của mình | `GET /customer/me/reservations`, `GET /customer/me/orders` | Kiểm soát ownership tuyệt đối theo `CustomerPrincipal.customerId` | **Hoàn thành (100%)** |
| Viết / Sửa / Xóa đánh giá món ăn (1–5 sao) | `POST /customer/reviews`, `DELETE /customer/reviews/{id}` | Mỗi khách 1 đánh giá/món (gửi lại = cập nhật); tự gắn huy hiệu **`verifiedPurchase` ("Đã dùng bữa")** nếu khách có đơn `COMPLETED` chứa món đó | **Hoàn thành (100%)** |

---

### 2.3. Chủ chuỗi (`OWNER`) — Phạm vi `GLOBAL` (`CHAIN_SCOPE`)
- **Màn hình mặc định:** `/admin/overview`
- **Các mục sidebar:** `Tổng quan`, `Đặt bàn & Hàng chờ` *(chỉ xem)*, `Báo cáo & Lợi nhuận`, `Thực đơn`, `Mã giảm giá`, `Đánh giá món ăn`, `Giờ mở cửa & đặt bàn`, `Chi nhánh`, `Tài khoản & Phân quyền`, `Nhật ký hoạt động`, `Cài đặt hệ thống`
- **Nguyên tắc nghiệp vụ:** Điều hành toàn chuỗi, cấu hình chuẩn (thực đơn gốc, giá, khuyến mãi, VAT, phí dịch vụ, VietQR, chi nhánh, nhân sự), **xem giám sát mọi chi nhánh ở chế độ read-only**, nhưng **không trực tiếp thao tác bàn, bếp hay thu tiền tại quầy**.

| Nhóm chức năng | Quyền sử dụng (`Permission`) | Chức năng cụ thể & Ràng buộc | Mức độ hoàn thành |
|---|---|---|---|
| Tổng quan toàn chuỗi & theo chi nhánh | `CHAIN_SCOPE`, `DASHBOARD_VIEW` | KPI doanh thu, đơn mở, đặt bàn, tải bếp, cảnh báo bất thường theo thời gian thực | **Hoàn thành (100%)** |
| Báo cáo doanh thu, giá vốn (COGS) & lợi nhuận gộp | `REPORT_VIEW`, `REPORT_EXPORT` | Dashboard 3 tầng (4 KPI, 3 biểu đồ SVG, bảng theo ngày/giờ/món/danh mục/phương thức/lợi nhuận gộp), xuất CSV/Excel | **Hoàn thành (95%)** *(chưa tính chi phí cố định ngoài nguyên liệu)* |
| Quản lý Thực đơn gốc & Danh mục toàn chuỗi | `MENU_VIEW`, `MENU_MANAGE` (`@authz.global`), `PRICE_VIEW` | 2 tab riêng (`Món ăn` / `Danh mục`); thêm/sửa/đổi danh mục/bật tắt `takeawayAvailable`/ảnh Cloudinary/ẩn mềm (không vỡ FK đơn cũ); bật/tắt món theo từng chi nhánh; đổi giá chỉ áp dụng đơn mới | **Hoàn thành (95%)** *(thiếu combo & lịch giá theo khung giờ)* |
| Quản lý Mã giảm giá toàn chuỗi | `MENU_MANAGE` (`@authz.global`) | Tạo/tắt mã khuyến mãi toàn chuỗi (`/admin/promotions`), tự động áp dụng kiểm tra điều kiện tại quầy | **Hoàn thành (100%)** |
| Kiểm duyệt Đánh giá món ăn | `MENU_MANAGE` (`@authz.global`) | Xem toàn bộ đánh giá khách hàng, ẩn/hiện nội dung vi phạm kèm lý do, ghi audit `REVIEW_MODERATED` | **Hoàn thành (100%)** |
| Quản lý Chi nhánh & Giờ mở cửa / Chính sách đặt bàn | `BRANCH_MANAGE`, `BRANCH_SETTINGS` | Tạo/sửa/đóng chi nhánh, cấu hình nhiều khung giờ mở cửa/ngày, ngày nghỉ lễ, bước slot, sức chứa, hạn giữ chỗ & no-show | **Hoàn thành (100%)** |
| Quản lý Tài khoản & Phân quyền đa vai trò | `STAFF_VIEW`, `STAFF_MANAGE` | Tạo/khóa/reset mật khẩu mọi role, gán/thu hồi nhiều vai trò theo chi nhánh (`RoleAssignmentsModal`), cấm tự cấp quyền | **Hoàn thành (95%)** *(UI chưa có chọn ngày bắt đầu `validFrom`)* |
| Cài đặt hệ thống (VAT, Phí dịch vụ, VietQR) | `PAYMENT_SETTINGS` (`@authz.global`) | Cấu hình VAT %, Phí dịch vụ % (chỉ áp `DINE_IN`), tài khoản ngân hàng & mã QR nhận chuyển khoản từng chi nhánh, có audit | **Hoàn thành (100%)** |
| Tra cứu Nhật ký hoạt động (Audit Log) | `AUDIT_VIEW` | Tra cứu hành động toàn chuỗi/từng chi nhánh kèm `request_id`, dữ liệu trước/sau | **Hoàn thành (100%)** |
| Xem giám sát vận hành từng chi nhánh | `RESERVATION_VIEW`, `FLOOR_VIEW`, `ORDER_VIEW`, `APPROVAL_VIEW`, `KITCHEN_VIEW`, `PAYMENT_VIEW` | Xem chi tiết từng chi nhánh (`/admin/branches/:id`) ở chế độ chỉ xem (`viewOnly`) | **Hoàn thành (100%)** |

---

### 2.4. Quản lý chi nhánh (`BRANCH_MANAGER`) — Phạm vi `BRANCH`
- **Màn hình mặc định:** `/admin/overview`
- **Các mục sidebar:** `Tổng quan`, `Đặt bàn & Hàng chờ`, `Sơ đồ bàn`, `Màn hình bếp` *(chỉ xem)*, `Thanh toán` *(duyệt + hóa đơn + ca)*, `Kho & Cung ứng`, `Hỗ trợ khách hàng`, `Báo cáo & Lợi nhuận`, `Thực đơn` *(báo hết/còn món)*, `Khách hàng & Hội viên`, `Giờ mở cửa & đặt bàn`, `Tài khoản & Phân quyền`, `Nhật ký hoạt động`
- **Nguyên tắc nghiệp vụ:** Điều hành trọn vẹn 1 chi nhánh, là cấp **phê duyệt duy nhất** cho mọi yêu cầu nhạy cảm phát sinh tại chi nhánh, không sửa được thực đơn/giá chuẩn của chuỗi và không tự thu tiền thay thu ngân.

| Nhóm chức năng | Quyền sử dụng (`Permission`) | Chức năng cụ thể & Ràng buộc | Mức độ hoàn thành |
|---|---|---|---|
| Phê duyệt yêu cầu nhạy cảm | `APPROVAL_VIEW`, `APPROVAL_DECIDE` | Duyệt/từ chối: (1) Hủy món đã gửi bếp, (2) Giảm giá vượt ngưỡng >10%, (3) Hoàn tiền. Chạy 3 transaction tách biệt (`APPROVED → EXECUTED/FAILED`), cấm tự duyệt | **Hoàn thành (95%)** *(chưa mở rộng duyệt PO/điều chuyển kho)* |
| Vận hành Đặt bàn, Hàng chờ & Sơ đồ bàn | `RESERVATION_VIEW/MANAGE`, `FLOOR_VIEW/MANAGE/LAYOUT`, `TABLE_ASSIGN` | Xác nhận/từ chối/check-in/xếp bàn/no-show, quản lý Waitlist FIFO, thiết kế khu vực & bàn (`FLOOR_LAYOUT`), phân công bàn cho Phục vụ, chuyển/gộp/tách bàn | **Hoàn thành (100%)** |
| Quản lý Kho, Lô FEFO, Mua hàng & Điều chuyển kho | `STOCK_MANAGE` | Nhập/kiểm kho, giá vốn bình quân, xuất theo lô hết hạn sớm nhất (FEFO), báo hủy hao hụt (`WASTE`), PO nhận từng phần + thanh toán công nợ NCC, điều chuyển kho liên chi nhánh (`REQUESTED → APPROVED → IN_TRANSIT → RECEIVED`) | **Hoàn thành (95%)** *(chưa quy đổi nhiều đơn vị tính)* |
| Báo hết món / Mở bán lại tại chi nhánh | `MENU_VIEW`, `MENU_AVAILABILITY` | Bật/tắt `Còn món / Hết món` trực tiếp tại `/admin/menu`, đồng bộ tức thì sang web khách & POS; bị chặn `403` nếu cố thêm/sửa/xóa món chuỗi | **Hoàn thành (100%)** |
| Quản lý nhân sự & ca làm việc của chi nhánh | `STAFF_VIEW/MANAGE`, `SHIFT_MANAGE` | Quản lý đội 5 role chi nhánh (`HOST`, `WAITER`, `CASHIER`, `KITCHEN`, `BAR`), sắp lịch ca & chấm công | **Hoàn thành (100%)** |
| Chăm sóc khách hàng & Hỗ trợ ticket | `CUSTOMER_MANAGE`, `SUPPORT_HANDLE` | Tra cứu hồ sơ/điểm/hạng khách hàng, tiếp nhận & phản hồi phiếu hỗ trợ | **Hoàn thành (100%)** |
| Cấu hình lịch mở cửa chi nhánh & Báo cáo chi nhánh | `BRANCH_SETTINGS`, `DASHBOARD_VIEW`, `REPORT_VIEW/EXPORT`, `AUDIT_VIEW` | Chỉ xem & cấu hình trong phạm vi chi nhánh mình | **Hoàn thành (100%)** |

---

### 2.5. Lễ tân (`HOST`) — Phạm vi `BRANCH`
- **Màn hình mặc định:** `/admin/reservations`
- **Các mục sidebar:** `Đặt bàn & Hàng chờ`, `Sơ đồ bàn`, `Hỗ trợ khách hàng`, `Khách hàng & Hội viên`
- **Nguyên tắc nghiệp vụ:** Đón tiếp khách, quản lý lịch đặt bàn, danh sách chờ và phân công bàn cho phục vụ. **Không chạm vào đơn hàng hay tiền bạc.**

| Chức năng | Quyền sử dụng | Ràng buộc | Mức độ hoàn thành |
|---|---|---|---|
| Quản lý lịch đặt bàn & Danh sách chờ (Waitlist) | `RESERVATION_VIEW`, `RESERVATION_MANAGE` | Nhận thông báo SSE realtime khi có khách đặt web; tạo lịch qua ĐT, xác nhận, từ chối (bắt buộc lý do), check-in đúng ngày, xếp bàn, đánh dấu no-show, gọi khách từ Waitlist | **Hoàn thành (100%)** |
| Quản lý trạng thái bàn & phân công phục vụ | `FLOOR_VIEW`, `FLOOR_MANAGE`, `TABLE_ASSIGN` | Xếp khách vãng lai (mở `DiningSession`), gán phục vụ phụ trách bàn, đổi trạng thái Trống/Cần dọn/Bảo trì, chuyển/gộp bàn; **không sửa bố cục khu/bàn** (`FLOOR_LAYOUT`) | **Hoàn thành (100%)** |
| Tra cứu khách & Xử lý hỗ trợ | `CUSTOMER_MANAGE`, `SUPPORT_HANDLE` | Tra cứu/tạo hồ sơ khách hàng theo SĐT, trả lời ticket khách gửi từ web | **Hoàn thành (100%)** |

---

### 2.6. Phục vụ (`WAITER`) — Phạm vi `BRANCH` + `OWN`
- **Màn hình mặc định:** `/phuc-vu` (chuyển hướng tự động từ `/admin` sang giao diện POS chuyên dụng)
- **Nguyên tắc nghiệp vụ:** Chỉ nhìn thấy và thao tác trên **đúng các bàn được Lễ tân/Quản lý phân công cho mình** (`FLOOR_VIEW_OWN`, `ORDER_VIEW_OWN`). **Không được tự thu tiền hay giảm giá.**

| Chức năng | Quyền sử dụng | Ràng buộc | Mức độ hoàn thành |
|---|---|---|---|
| Xem sơ đồ bàn của mình & tạo đơn / gọi thêm món | `FLOOR_VIEW_OWN`, `ORDER_VIEW_OWN`, `ORDER_TAKE`, `MENU_VIEW`, `PRICE_VIEW` | Mở đơn tại bàn (hoặc mang đi tại quầy), nhập ghi chú món & **ghi chú dị ứng (`allergyNote`)** hiển thị nổi bật cho bếp | **Hoàn thành (100%)** |
| Hủy món & Gửi yêu cầu hủy món đã vào bếp | `ORDER_TAKE`, `VOID_REQUEST` | Chỉ hủy trực tiếp món **làm sẵn chưa giao**; mọi món đã gửi bếp/bar phải gửi `void-request` kèm lý do lên **Quản lý chi nhánh duyệt** | **Hoàn thành (100%)** |
| Bưng món ra bàn & Xử lý sự cố từ bếp | `SERVE` | Đánh dấu `READY → SERVED` khi bưng món; thấy cảnh báo món chờ bưng quá 10 phút và sự cố bếp báo (thiếu nguyên liệu, chậm...) để bấm *"Đã báo khách"* | **Hoàn thành (100%)** |
| Gửi yêu cầu thanh toán sang Thu ngân | `BILL_REQUEST` | Bấm **"Yêu cầu thanh toán"** (`PUT /orders/{id}/request-bill`) → chuyển bàn sang `Chờ thanh toán` và đẩy hóa đơn lên đầu danh sách của Thu ngân | **Hoàn thành (100%)** |
| Chuyển/gộp bàn của mình & báo dọn bàn | `ORDER_TAKE` | Chỉ thao tác giữa các bàn được gán cho mình | **Hoàn thành (100%)** |

---

### 2.7. Thu ngân (`CASHIER`) — Phạm vi `BRANCH`
- **Màn hình mặc định:** `/admin/billing`
- **Các mục sidebar:** `Sơ đồ bàn` *(chỉ xem)*, `Thanh toán`, `Hỗ trợ khách hàng`, `Khách hàng & Hội viên`
- **Nguyên tắc nghiệp vụ:** Tập trung xử lý tiền, hóa đơn, khuyến mãi và bàn giao đơn mang về. Không sửa thực đơn, không mở đơn ăn tại bàn thay phục vụ, không tự duyệt giảm giá lớn hoặc hoàn tiền.

| Chức năng | Quyền sử dụng | Ràng buộc | Mức độ hoàn thành |
|---|---|---|---|
| Lập hóa đơn, áp mã khuyến mãi & giảm giá thủ công | `ORDER_VIEW`, `DISCOUNT_APPLY`, `PRICE_VIEW` | Áp mã giảm giá; giảm thủ công ≤ ngưỡng chi nhánh (10%) áp ngay, **>10% tự động tạo yêu cầu chờ Quản lý duyệt** (khóa nút thu tiền khi đang chờ duyệt) | **Hoàn thành (100%)** |
| Thu tiền (Tiền mặt, Thẻ, VietQR, Split Tender) | `PAYMENT_TAKE`, `PAYMENT_VIEW` | Có **`Idempotency-Key`** chống thu tiền 2 lần khi mạng chậm/click đúp + khóa dòng hóa đơn; hỗ trợ **chia nhiều phương thức** trên 1 bill; tính tiền thối phía server; thanh toán đơn mang về web tự động đẩy đơn xuống bếp | **Hoàn thành (100%)** |
| Giao món mang về & Hoàn tất đơn | `PAYMENT_TAKE` | Được phép đánh dấu `READY → SERVED` **chỉ với đơn `TAKEAWAY`/`DELIVERY`** (bị chặn `403` với `DINE_IN`); hoàn tất đơn (`PUT /orders/{id}/complete`) tự chuyển bàn sang `CLEANING`, đóng phiên bàn và cộng điểm thưởng cho khách | **Hoàn thành (100%)** |
| Yêu cầu hoàn tiền & Xác nhận chuyển hoàn | `REFUND_REQUEST`, `PAYMENT_TAKE` | Hỗ trợ hoàn một phần hoặc toàn phần (luôn chờ Quản lý duyệt); hoàn tiền mặt trừ thẳng tiền mặt dự kiến trong ca; hoàn thẻ/CK yêu cầu nhập mã tham chiếu ngân hàng khi hoàn tất | **Hoàn thành (100%)** |
| Mở ca & Chốt ca thu ngân | `CASH_SESSION` | Tổng hợp tự động tiền mặt / thẻ / chuyển khoản (gồm cả split tender & hoàn tiền mặt), đối chiếu tiền đếm thực tế và chênh lệch | **Hoàn thành (100%)** |
| Hủy đơn mang về chưa thanh toán & Hoàn tiền chuyển khoản muộn | `PAYMENT_TAKE` | Hủy đơn mang về web chưa trả tiền; xử lý danh sách đơn đã hủy nhưng khách đã chuyển khoản muộn (`refunds-due` / `refund-settled`) | **Hoàn thành (100%)** |
| Chăm sóc khách & Hỗ trợ | `CUSTOMER_MANAGE`, `SUPPORT_HANDLE` | Tra cứu khách, trả lời ticket | **Hoàn thành (100%)** |

---

### 2.8. Bếp (`KITCHEN`) & Quầy Bar (`BAR`) — Phạm vi `BRANCH` (tách trạm)
- **Màn hình mặc định:** `/admin/kitchen`
- **Các mục sidebar:** `Màn hình bếp`
- **Nguyên tắc nghiệp vụ:** Chỉ nhìn thấy phiếu món thuộc **đúng trạm của mình** (`KITCHEN` chỉ thấy đồ ăn, `BAR` chỉ thấy đồ uống). **Tuyệt đối không thấy giá tiền hay doanh thu** (`BranchMenuController` xóa sạch trường giá khi thiếu `PRICE_VIEW`).

| Chức năng | Quyền sử dụng | Ràng buộc | Mức độ hoàn thành |
|---|---|---|---|
| Hàng đợi chế biến realtime (KDS) & Âm báo | `KITCHEN_VIEW`, `KITCHEN_WORK` | Đồng bộ qua SSE `/kitchen/branches/{id}/events`, phát chuông khi có phiếu mới; gắn nhãn ưu tiên `NORMAL` / `LATE` (chờ quá ngưỡng) / `ISSUE` và nổi bật cảnh báo dị ứng | **Hoàn thành (100%)** |
| Nhận nấu (`start`) & Báo xong (`ready`) | `KITCHEN_WORK` | Cập nhật nguyên tử (Compare-and-Set) chống 2 bếp nhận trùng 1 món; khi `PENDING → COOKING` **tự động trừ nguyên liệu kho theo công thức (FEFO) và lưu snapshot giá vốn**; khi `COOKING → READY` tự báo phục vụ & gửi Web Push cho khách mang về | **Hoàn thành (100%)** |
| Báo sự cố món & Báo hết món tức thì | `KITCHEN_WORK`, `MENU_AVAILABILITY` | Báo 4 loại sự cố (`OUT_OF_STOCK`, `DELAYED`, `CANNOT_PREPARE`, `OTHER`); chọn `OUT_OF_STOCK` tự động tắt bán món tại chi nhánh; bật/tắt hết món ngay trên màn hình KDS | **Hoàn thành (100%)** |

---

### 2.9. Kế toán (`ACCOUNTANT`) — Phạm vi `GLOBAL` (`CHAIN_SCOPE`, Chỉ đọc)
- **Màn hình mặc định:** `/admin/reports`
- **Các mục sidebar:** `Thanh toán` *(chỉ xem hóa đơn & đối soát)*, `Báo cáo & Lợi nhuận`
- **Nguyên tắc nghiệp vụ:** Đọc toàn bộ số liệu tài chính xuyên suốt mọi chi nhánh, **không thể thay đổi bất kỳ dữ liệu nào** (read-only tuyệt đối).

| Chức năng | Quyền sử dụng | Mức độ hoàn thành |
|---|---|---|
| Xem & xuất báo cáo doanh thu, hoàn tiền, giá vốn (COGS), lợi nhuận gộp toàn chuỗi / từng chi nhánh | `CHAIN_SCOPE`, `REPORT_VIEW`, `REPORT_EXPORT` | **Hoàn thành (100%)** |
| Đối soát danh sách hóa đơn đã thanh toán & lịch sử hoàn tiền | `PAYMENT_VIEW`, `PRICE_VIEW`, `MENU_VIEW` | **Hoàn thành (100%)** |

---

## 3. Ma trận Phân quyền tổng hợp (8 Staff Roles × 40 Permissions)

| Nhóm quyền | Permission | OWNER | BRANCH_MANAGER | HOST | WAITER | CASHIER | KITCHEN | BAR | ACCOUNTANT |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| **Phạm vi & Báo cáo** | `CHAIN_SCOPE` | ✅ | — | — | — | — | — | — | ✅ |
| | `DASHBOARD_VIEW` | ✅ | ✅ | — | — | — | — | — | — |
| | `REPORT_VIEW`, `REPORT_EXPORT` | ✅ | ✅ | — | — | — | — | — | ✅ |
| **Đặt bàn & Bàn** | `RESERVATION_VIEW` | ✅ | ✅ | ✅ | ✅ | — | — | — | — |
| | `RESERVATION_MANAGE` | — | ✅ | ✅ | — | — | — | — | — |
| | `FLOOR_VIEW` | ✅ | ✅ | ✅ | — | ✅ | — | — | — |
| | `FLOOR_VIEW_OWN` | — | — | — | ✅ | — | — | — | — |
| | `FLOOR_MANAGE`, `TABLE_ASSIGN` | — | ✅ | ✅ | — | — | — | — | — |
| | `FLOOR_LAYOUT` | — | ✅ | — | — | — | — | — | — |
| **Đơn hàng & Phục vụ** | `ORDER_VIEW` | ✅ | ✅ | — | — | ✅ | — | — | — |
| | `ORDER_VIEW_OWN`, `ORDER_TAKE`, `BILL_REQUEST`, `VOID_REQUEST`, `SERVE` | — | — | — | ✅ | — | — | — | — |
| **Phê duyệt** | `APPROVAL_VIEW` | ✅ | ✅ | — | — | — | — | — | — |
| | `APPROVAL_DECIDE` | — | ✅ | — | — | — | — | — | — |
| **Bếp / Bar** | `KITCHEN_VIEW` | ✅ | ✅ | — | — | — | ✅ | ✅ | — |
| | `KITCHEN_WORK` | — | — | — | — | — | ✅ | ✅ | — |
| **Thực đơn & Giá** | `MENU_VIEW` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| | `MENU_MANAGE` | ✅ | — | — | — | — | — | — | — |
| | `MENU_AVAILABILITY` | — | ✅ | — | — | — | ✅ | ✅ | — |
| | `PRICE_VIEW` | ✅ | ✅ | — | ✅ | ✅ | — | — | ✅ |
| **Thanh toán** | `PAYMENT_VIEW` | ✅ | ✅ | — | — | ✅ | — | — | ✅ |
| | `PAYMENT_TAKE`, `DISCOUNT_APPLY`, `REFUND_REQUEST`, `CASH_SESSION` | — | — | — | — | ✅ | — | — | — |
| | `PAYMENT_SETTINGS` | ✅ | — | — | — | — | — | — | — |
| **Hệ thống & Kho** | `BRANCH_MANAGE` | ✅ | — | — | — | — | — | — | — |
| | `BRANCH_SETTINGS` | ✅ | ✅ | — | — | — | — | — | — |
| | `STAFF_VIEW`, `STAFF_MANAGE` | ✅ | ✅ | — | — | — | — | — | — |
| | `SHIFT_MANAGE`, `STOCK_MANAGE` | — | ✅ | — | — | — | — | — | — |
| | `AUDIT_VIEW` | ✅ | ✅ | — | — | — | — | — | — |
| | `CUSTOMER_MANAGE`, `SUPPORT_HANDLE` | — | ✅ | ✅ | — | ✅ | — | — | — |

---

## 4. Logic Nghiệp vụ liên thông giữa Khách hàng, Vận hành & Quản trị

### 4.1. Luồng 1: Đặt bàn & Dùng bữa tại nhà hàng (Dine-in)

```mermaid
sequenceDiagram
    actor Guest as Khách hàng (Web / Hội viên)
    actor Host as Lễ tân (HOST)
    actor Waiter as Phục vụ (WAITER)
    actor Kitchen as Bếp / Bar (KITCHEN/BAR)
    actor Manager as Quản lý CN (BRANCH_MANAGER)
    actor Cashier as Thu ngân (CASHIER)

    Guest->>Host: 1. Đặt bàn online (POST /reservations/guest)<br/>Tự gắn customerId theo SĐT + SSE realtime
    Host->>Host: 2. Xác nhận -> Check-in -> Xếp bàn + gán Phục vụ<br/>Mở DiningSession (1 phiên/bàn)
    Waiter->>Kitchen: 3. Mở đơn / Gọi món (POST /orders)<br/>Tự tính giá + VAT + Phí dịch vụ (DINE_IN)<br/>Tự tách trạm Bếp & Bar + SSE queue-updated
    Kitchen->>Kitchen: 4. Nhận nấu (start) -> Tự trừ kho FEFO<br/>+ lưu snapshot giá vốn đơn vị (unit_cost_snapshot)
    opt Có hủy món đã gửi bếp
        Waiter->>Manager: Gửi void-request kèm lý do
        Manager->>Kitchen: Duyệt hủy (APPROVAL_DECIDE) -> Hủy món trên KDS
    end
    Kitchen->>Waiter: 5. Báo món xong (ready) -> SSE thông báo
    Waiter->>Waiter: 6. Bưng món ra bàn (PUT /kitchen/items/{id}/served)
    Waiter->>Cashier: 7. Yêu cầu thanh toán (PUT /orders/{id}/request-bill)<br/>Đẩy đơn lên đầu hàng chờ Thu ngân
    opt Giảm giá > 10% hoặc Hoàn tiền
        Cashier->>Manager: Tạo yêu cầu duyệt (chặn thu tiền cho đến khi duyệt)
        Manager->>Cashier: Duyệt / Từ chối (không tự duyệt)
    end
    Cashier->>Guest: 8. Áp mã KM -> Thu tiền (Tiền mặt/Thẻ/VietQR/Split Tender)<br/>Hoàn tất đơn -> Bàn về CLEANING, đóng DiningSession,<br/>tự cộng điểm thưởng & nâng hạng hội viên
    Guest->>Guest: 9. Xem đơn ở /tai-khoan & Đánh giá món (huy hiệu Đã dùng bữa)
```

---

### 4.2. Luồng 2: Đặt món mang về trực tuyến (Web Takeaway)

```mermaid
flowchart LR
    A["Khách chọn món<br/>(/mang-ve/:slug)"] -->|"POST /public/takeaway-orders/estimate<br/>Kiểm tra tải bếp + ước tính phút"| B["Đặt đơn mang về<br/>POST /public/takeaway-orders"]
    B -->|"Tự gắn customerId theo SĐT<br/>Trạng thái: AWAITING_PAYMENT<br/>(CHƯA gửi xuống bếp)"| C{"Thanh toán trước"}
    C -->|"Chuyển khoản VietQR"| D["SePay Webhook tự khớp mã đơn<br/>hoặc Thu ngân xác nhận"]
    C -->|"Tiền mặt tại quầy"| E["Thu ngân thu tiền<br/>POST /payments"]
    D --> F["Đơn chuyển OPEN<br/>Đẩy xuống hàng đợi Bếp/Bar"]
    E --> F
    F --> G["Bếp/Bar: start (trừ kho FEFO)<br/>-> ready (gửi Web Push báo khách)"]
    G --> H["Thu ngân: Giao món (READY -> SERVED)<br/>& Hoàn tất đơn (COMPLETED)"]
    H --> I["Cộng điểm hội viên<br/>Hiện lịch sử /tai-khoan & Báo cáo"]
    B -.->|"Quá hạn chưa thanh toán<br/>và chưa báo CK"| X["Job tự hủy (CANCELLED)<br/>Hoàn kho đồ làm sẵn"]
```

---

### 4.3. Luồng 3: Quản trị Thực đơn & Đồng bộ sang Trang khách + Đặt hàng

```mermaid
flowchart TD
    Owner["Chủ chuỗi (OWNER)<br/>/admin/menu"] -->|"Thêm / Sửa giá / Đổi danh mục<br/>Bật-tắt takeawayAvailable / Ảnh Cloudinary"| DB[("PostgreSQL<br/>menu_categories & menu_items")]
    Owner -->|"Ẩn mềm món (isActive=false, deletedAt)<br/>hoặc Ẩn mềm danh mục"| DB
    Owner -->|"Cài món bán theo từng chi nhánh<br/>(offered = true/false)"| BM[("branch_menu_items")]
    Mgr["Quản lý CN / Bếp / Bar<br/>(MENU_AVAILABILITY)"] -->|"Báo hết món / Mở bán lại<br/>(isAvailable = false/true)"| BM
    DB --> Pub["Trang khách /thuc-don<br/>GET /public/menu"]
    DB --> BrPub["Đặt mang về /mang-ve & POS<br/>GET /public/branches/{id}/menu"]
    BM --> Pub
    BM --> BrPub
    BrPub --> Ord["OrderServiceImpl.buildItems()"]
    Ord -->|"Chặn: món ẩn, danh mục ẩn,<br/>offered=false, hết món/kho,<br/>takeawayAvailable=false"| Check["Chỉ cho đặt món hợp lệ<br/>Lấy giá & tên từ DB -> Lưu Snapshot"]
    Check --> Hist["Hóa đơn cũ giữ nguyên snapshot<br/>không bị sai lệch khi đổi giá/ẩn món"]
```

---

### 4.4. Luồng 4: Chuỗi Cung ứng (Kho FEFO) → Giá vốn (COGS) → Báo cáo Lợi nhuận

1. **Quản lý chi nhánh (`STOCK_MANAGE`)** tạo Đơn mua hàng (`PO`) → Nhận hàng 1 lần hoặc nhiều đợt (`PARTIALLY_RECEIVED` → `RECEIVED`) → Hệ thống tự tạo **lô hàng có Hạn sử dụng (`inventory_batches`)**, cập nhật **giá vốn bình quân gia quyền (`avg_unit_cost`)** và ghi nhận công nợ NCC (`supplier_payments`).
2. Khi cần điều chuyển giữa 2 chi nhánh: Chi nhánh yêu cầu tạo phiếu (`REQUESTED`) → Duyệt (`APPROVED`) → Chi nhánh nguồn xuất kho (`IN_TRANSIT`, trừ lô FEFO + giữ nguyên giá vốn & HSD) → Chi nhánh đích nhận hàng (`RECEIVED`, cộng kho + tính lại giá vốn bình quân).
3. Khi **Bếp/Bar (`KITCHEN_WORK`)** bấm **Nhận nấu (`start`)**: Hệ thống tự động tra định lượng công thức (`recipes`), trừ nguyên liệu theo thứ tự **lô hết hạn sớm nhất trước (FEFO)** và lưu cứng **`order_items.unit_cost_snapshot`**.
4. Nếu nguyên liệu hỏng/quá hạn: Quản lý ghi nhận **Báo hủy (`WASTE`)** có tính chi phí hao hụt.
5. **Chủ chuỗi (`OWNER`)** và **Kế toán (`ACCOUNTANT`)** mở `/admin/reports` → tab **Giá vốn & lợi nhuận**:
   $$\text{Lợi nhuận gộp} = \text{Doanh thu thực (sau giảm giá \& hoàn tiền)} - \text{Giá vốn món (COGS)} - \text{Chi phí hao hụt (WASTE)}$$

---

## 5. Tổng kết Mức độ hoàn thành & Phạm vi dự án

### 5.1. Bảng đánh giá tiến độ theo phân hệ

| Phân hệ | Trạng thái | Tỷ lệ ước tính | Ghi chú ngắn gọn |
|---|---|---:|---|
| Xác thực, Phân quyền RBAC, Đa vai trò, Cách ly JWT Staff/Customer, Audit Log | **Đã kiểm thử** | **95%** | Còn rotate secret cũ trong Git history trước khi deploy production; phạm vi `REGION`/`DEPARTMENT` mới thiết kế cột |
| Đặt bàn, Giờ mở cửa/Ngày nghỉ, Dining Session, Sơ đồ bàn, Waitlist FIFO | **Đã kiểm thử** | **95%** | Chưa có đặt cọc online & gửi SMS/Email tự động cho khách |
| Thực đơn chuỗi/chi nhánh, Xóa mềm, Cờ bán mang về, Đánh giá món ăn & Kiểm duyệt | **Đã kiểm thử** | **95%** | Chưa có Combo & lịch áp giá theo khung giờ |
| Đặt món Tại bàn (POS Phục vụ), Mang về online (Web Takeaway), KDS Bếp/Bar (SSE) | **Đã kiểm thử** | **98%** | Luồng xuyên suốt từ khách → thu ngân → bếp/bar → giao món → hoàn tất đã pass end-to-end |
| Thanh toán (Tiền mặt, Thẻ, VietQR/SePay, Split Tender), Idempotency, Phí dịch vụ, Ca thu ngân, Hoàn tiền 1 phần & Duyệt 2 cấp | **Đã kiểm thử** | **95%** | Chưa thu hồi điểm theo tỷ lệ khi hoàn tiền 1 phần (hiện thu hồi khi hoàn đủ) |
| Kho (FEFO, Giá vốn bình quân, Báo hủy), Mua hàng nhận từng phần & Công nợ NCC, Điều chuyển kho | **Đã kiểm thử** | **95%** | Chưa có quy đổi nhiều đơn vị tính và luồng duyệt PO vượt hạn mức |
| Tài khoản Khách hàng, Hạng thành viên (Loyalty Tier), Phiếu hỗ trợ khách hàng | **Đã kiểm thử** | **95%** | Chưa có xác thực OTP SĐT và giới hạn spam theo IP |
| Báo cáo doanh thu, Giá vốn (COGS) & Lợi nhuận gộp, Xuất CSV/Excel | **Đã kiểm thử** | **95%** | Chưa gồm chi phí vận hành cố định ngoài nguyên liệu (lương ca, mặt bằng) |
| Trải nghiệm giao diện (Web khách Dark-Luxury + Cổng Admin Light-Theme theo từng role) | **Đã hoàn thiện & Build sạch** | **95%** | Chưa chạy bộ E2E Playwright tự động đầy đủ cho từng role |

### 5.2. Các tính năng chủ động loại khỏi phạm vi (`OUT OF SCOPE`)
1. **Gọi món QR tại bàn (Table QR Ordering):** Đã gỡ bỏ hoàn toàn từ migration `V21` theo quyết định phạm vi dự án.
2. **Topping / Menu Modifiers:** Đã gỡ bỏ hoàn toàn từ migration `V34` theo quyết định phạm vi dự án.

### 5.3. Việc cần làm tiếp trước khi đưa lên Production
1. Rotate toàn bộ JWT key / mật khẩu cũ trong lịch sử Git (`P1-SEC-001`) và nạp secret qua biến môi trường/Secret Manager.
2. Bổ sung bộ test E2E trình duyệt (Playwright) quét tự động toàn bộ 8 role + khách hàng.
3. Nếu triển khai thực tế: tích hợp nhà cung cấp SMS/Email/Zalo cho thông báo đặt bàn & OTP khách hàng, và (tùy chọn) nhà cung cấp LLM cho trợ lý AI public.
