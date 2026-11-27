# SAVORIS – Tài liệu Nghiệp vụ & Kỹ thuật Đặt món Mang về (TAKEAWAY ORDER)

## 1. Tổng quan nghiệp vụ

Nghiệp vụ **Đặt món mang về (Takeaway Order)** cho phép khách vãng lai (Guest) và hội viên (Customer) chọn món trực tiếp từ website thực đơn SAVORIS, kiểm tra tình trạng còn món & giá bán thực tế theo từng chi nhánh, lưu giỏ hàng bền vững trên trình duyệt, đặt giờ nhận món, áp dụng mã khuyến mãi/điểm hội viên và theo dõi xuyên suốt từ lúc xác nhận đơn, chế biến tại Bếp/Bar, đóng gói, thanh toán đến khi bàn giao món.

Toàn bộ dữ liệu đơn hàng được lưu tại bảng `orders` (`type = 'TAKEAWAY'`, `order_source = 'WEB_TAKEAWAY'` hoặc `'POS'`), `order_items`, `payments`, `audit_logs` và đồng bộ tức thời qua Server-Sent Events (SSE) tới tất cả vai trò có quyền trong đúng phạm vi chi nhánh/chuỗi.

---

## 2. Nguyên nhân gốc rễ lỗi cũ & Cách khắc phục

### Lỗi trước đây
- Tại trang `/thuc-don`, nút **ĐẶT MANG VỀ** trong cửa sổ chi tiết món (`DishDialog` trong `savoris_fe/src/components/site/SiteMenuShowcase.tsx`) điều hướng cứng sang `/mang-ve` khi chưa có `branch` và không truyền thông tin món ăn đang chọn.
- Tại `savoris_fe/src/App.tsx`, route `/mang-ve` bị cấu hình chuyển hướng `<Navigate to="/thuc-don" replace />`, khiến người dùng bị đẩy ngược lại đầu trang thực đơn và mất hoàn toàn món vừa chọn.
- Ngoài ra, trang `Takeaway.tsx` cũ chỉ lưu giỏ trong state tạm (mất khi chuyển trang/đăng nhập), thiếu ghi chú từng món, thiếu chọn giờ nhận món, thiếu mã khuyến mãi/điểm hội viên, thiếu `Idempotency-Key` chống trùng đơn, và trong `OrderServiceImpl`, vai trò `WAITER` không thấy các đơn mang về đặt từ web (`openedBy = null`), còn `HOST` và `OWNER` không có màn hình quản lý đơn mang về thống nhất.

### Giải pháp đã triển khai
1. **Cửa sổ đặt mang về giữ nguyên món đang chọn (`TakeawayOrderModal.tsx`)**: Nhấn **ĐẶT MANG VỀ** tại `/thuc-don` hoặc `/chi-nhanh/:slug/thuc-don` mở trực tiếp modal mang phong cách nền tối + vàng đồng SAVORIS, giữ nguyên `menuItemId`, tên, ảnh, đơn vị và gọi `GET /public/branches/{branchId}/menu` để lấy giá bán thực tế & kiểm tra còn/hết món tại chi nhánh.
2. **Route `/mang-ve` chuyên biệt (`App.tsx` + `Takeaway.tsx`)**: Gỡ bỏ chuyển hướng về `/thuc-don`; cho phép chọn/đổi chi nhánh trực tiếp, duy trì giỏ hàng trong `localStorage` (`savoris.takeawayCart.v1`), tự động đối soát giá và tình trạng còn món khi đổi chi nhánh mà không tự ý xóa giỏ.
3. **Chính sách tài khoản linh hoạt**: Hỗ trợ cả **Khách vãng lai** (theo dõi qua `publicToken` 32 ký tự bí mật) và **Hội viên đã đăng nhập** (tự điền tên/SĐT, sử dụng điểm thưởng, quay lại `/mang-ve` qua `?next=` sau khi đăng nhập mà giữ nguyên giỏ hàng).

---

## 3. Vòng đời đơn mang về & Trạng thái thanh toán độc lập

### Vòng đời vận hành (`orders.takeaway_stage`)
| Trạng thái | Ý nghĩa | Ai được chuyển | Điều kiện nghiệp vụ |
|---|---|---|---|
| `PENDING` | Chờ chi nhánh xác nhận | Hệ thống khi khách đặt | Đơn mới tạo (`status = AWAITING_PAYMENT`, `delivery_fee = 0`, `table_id = NULL`) |
| `CONFIRMED` | Đã xác nhận & gửi bếp/bar | `BRANCH_MANAGER`, `HOST`, `CASHIER`, `WAITER` (hoặc tự động khi thanh toán trước thành công) | Chuyển `status = OPEN`, đưa món vào hàng đợi bếp/bar (`requeue`) |
| `PREPARING` | Đang chế biến | Tự động khi `KITCHEN` / `BAR` nhấn **Nhận nấu** (`PENDING → COOKING`) | Xuất kho nguyên liệu đúng 1 lần theo công thức (CAS atomic transition) |
| `PACKING` | Đang đóng gói | `WAITER`, `CASHIER`, `BRANCH_MANAGER`, `HOST` (`TAKEAWAY_MANAGE`/`SERVE`) | **Bắt buộc** tất cả món hợp lệ đã xong (`READY`/`SERVED`), không còn món `PENDING`/`COOKING`/`VOID_REQUESTED` |
| `READY_FOR_PICKUP` | Sẵn sàng nhận món | `WAITER`, `CASHIER`, `BRANCH_MANAGER`, `HOST` | Tất cả món đã xong; gửi thông báo cho khách (Web Push + trang theo dõi) |
| `COMPLETED` | Đã bàn giao & hoàn thành | `CASHIER`, `WAITER`, `BRANCH_MANAGER` (`handover`) | **Bắt buộc** tất cả món đã xong **VÀ** đã thanh toán (`PAID`); chuyển món sang `SERVED`, đóng đơn, tích điểm hội viên |
| `CANCELLED` | Đã hủy | Khách (khi `PENDING` & chưa thanh toán) / Thu ngân / Quá hạn | Hoàn trả điểm & lượt mã KM; trả kho món làm sẵn; ghi nhận `refund_due_at` nếu khách đã báo chuyển khoản |
| `REJECTED` | Chi nhánh từ chối | `BRANCH_MANAGER`, `HOST`, `CASHIER` (`TAKEAWAY_MANAGE`) | Chỉ khi `PENDING` & chưa thanh toán; bắt buộc ghi lý do từ chối |

### Trạng thái thanh toán độc lập
- Quản lý độc lập qua bảng `payments` (`PAID` / `UNPAID` / `REFUNDED`):
  - Chi nhánh có thể **xác nhận & chế biến trước** khi khách đến quầy thanh toán (`CASH`).
  - Đơn đã **thanh toán trực tuyến (VietQR/SePay)** vẫn theo đúng tiến trình `CONFIRMED → PREPARING → PACKING → READY_FOR_PICKUP → COMPLETED`, không bị coi là hoàn thành ngay khi vừa thanh toán, và không bao giờ cho phép thu tiền lần 2 (`ALREADY_PAID 409`).
  - Không cho phép bàn giao hoàn tất (`handover`) khi đơn chưa thanh toán (`ORDER_NOT_PAID 409`).

---

## 4. Thay đổi Database (`V36__takeaway_workflow.sql`)

Migration bổ sung (additive, không xóa dữ liệu hiện có):
- Thêm các cột vào bảng `orders`:
  - `pickup_at TIMESTAMP(6)` — Thời gian nhận món dự kiến / khách hẹn
  - `takeaway_stage VARCHAR(30)` — Vòng đời mang về (ràng buộc `CHECK`)
  - `confirmed_by INT`, `confirmed_at TIMESTAMP(6)` — Người và thời điểm xác nhận đơn
  - `packed_by INT`, `packed_at TIMESTAMP(6)` — Người và thời điểm đóng gói
  - `ready_for_pickup_at TIMESTAMP(6)` — Thời điểm sẵn sàng nhận món
  - `order_source VARCHAR(20) NOT NULL DEFAULT 'POS'` (`POS` | `WEB_TAKEAWAY`)
  - `idempotency_key VARCHAR(100)` + chỉ mục duy nhất bán phần `uq_orders_web_idempotency (branch_id, idempotency_key)` chống tạo đơn trùng
- Bổ sung 2 mã quyền vào `permissions` & `role_permissions`:
  - `TAKEAWAY_VIEW`: Xem đơn mang về và tiến độ xử lý theo phạm vi quyền
  - `TAKEAWAY_MANAGE`: Tiếp nhận, xác nhận, từ chối, đóng gói và báo sẵn sàng đơn mang về

---

## 5. Phân quyền theo Role thực tế của SAVORIS

| Role | Phạm vi | Quyền liên quan mang về | Màn hình sử dụng | Giới hạn bảo mật |
|---|---|---|---|---|
| **GUEST** | Đơn của chính mình qua `publicToken` | Đặt món, kiểm tra voucher, theo dõi tiến độ, báo chuyển khoản, tự hủy khi `PENDING` chưa thanh toán | `/thuc-don`, `/mang-ve`, `/don-mang-ve/:token` | Không thể đoán ID xem đơn người khác; không được tiêu điểm thành viên |
| **CUSTOMER** | Đơn của chính mình (`customerId` / SĐT) | Toàn bộ quyền Guest + tự điền hồ sơ, dùng điểm thưởng, xem lịch sử & hủy đơn của mình | `/thuc-don`, `/mang-ve`, `/tai-khoan`, `/don-mang-ve/:token` | `403` khi thao tác đơn của khách khác |
| **OWNER** | Toàn chuỗi (`CHAIN_SCOPE`) | `ORDER_VIEW`, `TAKEAWAY_VIEW`, `PAYMENT_VIEW`, `DASHBOARD_VIEW`, `REPORT_VIEW` (chỉ xem & giám sát) | `/admin/orders`, `/admin/overview`, `/admin/branches/:id` | Không trực tiếp xác nhận, từ chối, nấu hay thu tiền (`403`) |
| **BRANCH_MANAGER** | Chi nhánh quản lý | `ORDER_VIEW`, `TAKEAWAY_VIEW`, `TAKEAWAY_MANAGE`, `APPROVAL_DECIDE`, `KITCHEN_VIEW`, `STOCK_MANAGE` | `/admin/orders`, `/admin/kitchen`, `/admin/billing`, `/admin/overview` | `403` khi truy cập chi nhánh khác |
| **HOST** | Chi nhánh được phân công | `TAKEAWAY_VIEW`, `TAKEAWAY_MANAGE` (tiếp nhận, xem thông tin nhận món, xác nhận gửi bếp, từ chối, đóng gói, sẵn sàng) | `/admin/orders` | Không có quyền thanh toán, hoàn tiền, xem doanh thu hay sửa giá (`403`) |
| **WAITER** | Chi nhánh được phân công | `TAKEAWAY_VIEW`, `ORDER_VIEW_OWN`, `ORDER_TAKE`, `SERVE` (xem đơn mang về đã xác nhận, đóng gói, báo sẵn sàng, bàn giao khi đã thanh toán) | `/phuc-vu` (tab *Mang đi · Giao hàng*) | Không được thu tiền, hoàn tiền, giảm giá hay sửa giá (`403`) |
| **CASHIER** | Chi nhánh được phân công | `ORDER_VIEW`, `TAKEAWAY_VIEW`, `TAKEAWAY_MANAGE`, `PAYMENT_TAKE`, `DISCOUNT_APPLY`, `REFUND_REQUEST` | `/admin/billing`, `/admin/orders` | Không thể thu tiền trùng đơn đã thanh toán; không thể truy cập chi nhánh khác |
| **KITCHEN / BAR** | Trạm Bếp / Bar tại chi nhánh | `KITCHEN_VIEW`, `KITCHEN_WORK`, `MENU_AVAILABILITY` (xem phiếu có nhãn `MANG VỀ` + giờ hẹn lấy, nấu, báo xong, báo sự cố) | `/admin/kitchen` | Không thấy SĐT khách, giá bán hay thanh toán; chỉ thấy trạm của mình |
| **ACCOUNTANT** | Toàn chuỗi (`CHAIN_SCOPE`, chỉ đọc) | `PAYMENT_VIEW`, `REPORT_VIEW`, `REPORT_EXPORT` (chỉ đối soát hóa đơn đã thanh toán, ca thu ngân và báo cáo doanh thu/lợi nhuận — không truy cập màn hình vận hành đơn mang về) | `/admin/billing` (Hóa đơn & Ca thu ngân), `/admin/reports` | `403` trên `/orders/manage` và mọi API vận hành đơn; chỉ đọc tài chính |

---

## 6. Danh sách API chính

### Public / Khách hàng
- `GET /api/v1/public/branches` — Danh sách chi nhánh đang hoạt động kèm `acceptingTakeaway` (kiểm tra cả `takeawayEnabled` và tải bếp)
- `GET /api/v1/public/branches/{branchId}/menu` — Giá bán thực tế, tình trạng còn/hết và cờ `takeawayAvailable`
- `GET /api/v1/public/promotions/check?code=&branchId=&orderAmount=` — Kiểm tra mã khuyến mãi mang về
- `POST /api/v1/public/takeaway-orders/estimate` — Ước tính thời gian nhận món theo tải bếp & giờ mở cửa
- `POST /api/v1/public/takeaway-orders` — Tạo đơn mang về (hỗ trợ header `Idempotency-Key` & JWT hội viên tùy chọn; backend tự tính giá 100%)
- `GET /api/v1/public/takeaway-orders/{token}` — Theo dõi trạng thái đơn, món ăn và QR thanh toán
- `POST /api/v1/public/takeaway-orders/{token}/transferred` — Khách báo đã chuyển khoản
- `POST /api/v1/public/takeaway-orders/{token}/cancel` — Khách hủy đơn khi còn `PENDING` chưa thanh toán
- `GET /api/v1/customer/me/orders` & `PUT /api/v1/customer/me/orders/{orderId}/cancel` — Lịch sử và tự hủy đơn của hội viên

### Nhân viên & Quản trị
- `GET /api/v1/orders/manage` — Danh sách & KPI tổng hợp đơn hàng theo bộ lọc (`branchId`, `orderType`, `status`, `takeawayStage`, `paid`, `search`, `from`, `to`)
- `PUT /api/v1/orders/{orderId}/takeaway/confirm` — Xác nhận tiếp nhận & gửi bếp/bar
- `PUT /api/v1/orders/{orderId}/takeaway/reject` — Từ chối đơn kèm lý do
- `PUT /api/v1/orders/{orderId}/takeaway/pack` — Xác nhận đóng gói
- `PUT /api/v1/orders/{orderId}/takeaway/ready` — Xác nhận sẵn sàng nhận món & gửi thông báo
- `PUT /api/v1/orders/{orderId}/takeaway/handover` — Bàn giao món & hoàn thành đơn
- `GET /api/v1/live/branches/{branchId}/events` & `GET /api/v1/live/orders/events` — Luồng đồng bộ thời gian thực (SSE) theo đúng phạm vi quyền
