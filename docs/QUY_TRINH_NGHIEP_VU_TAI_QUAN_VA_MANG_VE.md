# SAVORIS — Tài liệu Quy trình Nghiệp vụ Hoàn chỉnh: Ăn tại quán (`DINE_IN`) & Mua mang về (`TAKEAWAY`)

> **Phiên bản hệ thống:** Schema Flyway `V52` · Backend Spring Boot 4.1.1 · Frontend React 19 + Vite 8  
> **Đối tượng áp dụng:** `GUEST`, `CUSTOMER`, `CASHIER` (POS Quầy & Lễ tân), `KITCHEN` (KDS Bếp & Bar), `BRANCH_MANAGER` (Quản lý cơ sở), `OWNER` (Quản trị chuỗi)  
> **Tài liệu kỹ thuật liên quan:** [README.md](../README.md) · [TAKEAWAY_ORDER.md](./TAKEAWAY_ORDER.md) · [Từ điển dữ liệu](./database/savoris_data_dictionary.md) · [Ma trận phân quyền](./upgrade/04_ROLE_PERMISSION_MATRIX.md)

---

## Mục lục

1. [Tổng quan Kiến trúc Vận hành, Phân vai & Đồng bộ Realtime](#1-tổng-quan-kiến-trúc-vận-hành-phân-vai--đồng-bộ-realtime)
2. [Quy trình Ăn tại quán (`DINE_IN`) từ A–Z (7 Giai đoạn khép kín)](#2-quy-trình-ăn-tại-quán-dine_in-từ-az-7-giai-đoạn-khép-kín)
   - [2.0 Giai đoạn 0 — Thiết lập Bố cục Sơ đồ bàn (Set bàn) & Mở ca thu ngân](#20-giai-đoạn-0--thiết-lập-bố-cục-sơ-đồ-bàn-set-bàn--mở-ca-thu-ngân)
   - [2.1 Giai đoạn 1 — Đón khách, Đặt bàn, Hàng chờ & Xếp bàn](#21-giai-đoạn-1--đón-khách-đặt-bàn-hàng-chờ--xếp-bàn)
   - [2.2 Giai đoạn 2 — Gọi món trên Màn hình POS (`/admin/pos`)](#22-giai-đoạn-2--gọi-món-trên-màn-hình-pos-adminpos)
   - [2.3 Giai đoạn 3 — Chế biến tại KDS Bếp & Bar (`/admin/kitchen`) & Trừ kho FEFO](#23-giai-đoạn-3--chế-biến-tại-kds-bếp--bar-adminkitchen--trừ-kho-fefo)
   - [2.4 Giai đoạn 4 — Phục vụ tại bàn, Hủy món 2 cơ chế, Đổi / Gộp / Tách bàn](#24-giai-đoạn-4--phục-vụ-tại-bàn-hủy-món-2-cơ-chế-đổi--gộp--tách-bàn)
   - [2.5 Giai đoạn 5 — Tính tiền, Giảm giá, Phê duyệt & Thanh toán đa phương thức](#25-giai-đoạn-5--tính-tiền-giảm-giá-phê-duyệt--thanh-toán-đa-phương-thức)
   - [2.6 Giai đoạn 6 — Hoàn tất đơn, Giải phóng & Set lại bàn, Hoàn tiền & Chốt ca](#26-giai-đoạn-6--hoàn-tất-đơn-giải-phóng--set-lại-bàn-hoàn-tiền--chốt-ca)
3. [Quy trình Mua mang về (`TAKEAWAY`) Hoàn chỉnh (POS Quầy & Website)](#3-quy-trình-mua-mang-về-takeaway-hoàn-chỉnh-pos-quầy--website)
   - [3.0 Cơ chế Điều tiết Tải bếp & Hai trạng thái độc lập](#30-cơ-chế-điều-tiết-tải-bếp--hai-trạng-thái-độc-lập)
   - [3.1 Kênh Mua mang đi trực tiếp tại Quầy POS (`order_source = POS`)](#31-kênh-mua-mang-đi-trực-tiếp-tại-quầy-pos-order_source--pos)
   - [3.2 Kênh Đặt món Mang về trực tuyến trên Website (`order_source = WEB_TAKEAWAY`)](#32-kênh-đặt-món-mang-về-trực-tuyến-trên-website-order_source--web_takeaway)
   - [3.3 Xử lý Ngoại lệ, Tự động hết hạn & Bảo vệ hoàn tiền chuyển khoản](#33-xử-lý-ngoại-lệ-tự-động-hết-hạn--bảo-vệ-hoàn-tiền-chuyển-khoản)
4. [Bảng Tra cứu Trạng thái, API Endpoints & Tác động Dữ liệu](#4-bảng-tra-cứu-trạng-thái-api-endpoints--tác-động-dữ-liệu)

---

## 1. Tổng quan Kiến trúc Vận hành, Phân vai & Đồng bộ Realtime

Hệ thống **SAVORIS** vận hành theo mô hình **4 vai trò nhân viên** (từ Flyway `V45`) kết hợp **2 đối tượng khách hàng** (`GUEST` và `CUSTOMER`), mọi quyền hạn và phạm vi chi nhánh được backend kiểm tra bắt buộc (`RolePermissions`, `BranchAccessGuard`), đồng thời toàn bộ tính tiền được thực hiện bằng `BigDecimal` tại server để tránh gian lận từ trình duyệt.

### 1.1 Ma trận Vai trò & Màn hình sử dụng

| Vai trò | Phạm vi | Màn hình chính | Vai trò trong luồng Ăn tại quán (`DINE_IN`) & Mang về (`TAKEAWAY`) |
|---|---|---|---|
| **GUEST / CUSTOMER** | Đơn & lịch đặt của chính mình | `/dat-ban`, `/thuc-don`, `/mang-ve`, `/don-mang-ve/:token`, `/tai-khoan` | Đặt bàn trực tuyến, chọn món mang về theo chi nhánh, chọn ASAP hoặc hẹn giờ nhận, thanh toán VietQR hoặc tiền mặt tại quầy, theo dõi tiến độ realtime và nhận thông báo Web Push. |
| **CASHIER** (Máy POS Quầy) | Chi nhánh được giao (`BRANCH`) | `/admin/pos`, `/admin/orders`, `/admin/reservations`, `/admin/floor`, `/admin/billing` | Mở/chốt ca thu ngân; đón khách đặt bàn, waitlist, xếp khách vào bàn; tạo đơn `DINE_IN`/`TAKEAWAY` và gửi bếp; bưng món (`SERVE`); gửi yêu cầu hủy món (`VOID_REQUEST`); đổi/gộp/tách bàn; thu tiền, tách bill, giảm giá trong ngưỡng; đóng gói, báo sẵn sàng & bàn giao đơn mang về; xử lý hoàn tiền chuyển khoản hủy. |
| **KITCHEN** (Bếp & Bar) | Chi nhánh được giao (`BRANCH`) | `/admin/kitchen` | Theo dõi hàng đợi KDS theo trạm (`Tất cả` / `Bếp` / `Bar`); nhận nấu (`PENDING → COOKING` đồng thời trừ kho FEFO); báo xong (`COOKING → READY`); báo sự cố thiếu nguyên liệu / chậm / không làm được; bật/tắt trạng thái còn món realtime tại chi nhánh. Không nhìn thấy doanh thu hay SĐT khách. |
| **BRANCH_MANAGER** | Chi nhánh quản lý (`BRANCH`) | Toàn bộ `/admin/*` của chi nhánh (trừ cấu hình chuỗi) | Thiết lập & chỉnh sửa bố cục sơ đồ bàn (`FLOOR_LAYOUT`), di chuyển bàn giữa các khu vực; duyệt/từ chối yêu cầu **Hủy món (`VOID_ITEM`)**, **Giảm giá vượt ngưỡng (`DISCOUNT`)**, **Hoàn tiền (`REFUND`)** — bị chặn tự duyệt yêu cầu do chính mình tạo; giám sát KDS, đơn hàng, ca thu ngân & tồn kho. |
| **OWNER** | Toàn chuỗi (`GLOBAL`) | `/admin/overview`, `/admin/branches/:id`, `/admin/settings` | Cấu hình VAT (mặc định 8%), phí dịch vụ (`DINE_IN`), thông tin tài khoản VietQR chi nhánh, thực đơn & giá chuẩn chuỗi; chỉ xem/giám sát vận hành đơn hàng, sơ đồ bàn, bếp, hóa đơn toàn chuỗi (không trực tiếp bán hàng hay thu tiền). |

### 1.2 Kênh Đồng bộ Thời gian thực (Realtime)
- **Server-Sent Events (SSE):**
  - `GET /api/v1/live/branches/{branchId}/events` — phát sự kiện `branch-updated` mỗi khi đơn hàng, dòng món, bàn ăn, đặt bàn, hàng chờ waitlist, ca thu ngân, trạng thái còn món chi nhánh hoặc yêu cầu duyệt thay đổi (được dùng bởi `/admin/pos`, `/admin/floor`, `/admin/billing`, `/admin/reservations`, `/admin/orders`, `TakeawayWatcher`, `ApprovalWatcher`).
  - `GET /api/v1/kitchen/branches/{branchId}/events` — luồng KDS riêng cho màn hình `/admin/kitchen` để cập nhật hàng đợi món, tải bếp và trạng thái hết món.
  - `GET /api/v1/live/orders/events` — luồng toàn chuỗi dành riêng cho `OWNER` (`CHAIN_SCOPE`).
- **BroadcastChannel & Âm thanh:** Khi KDS bấm `Xong` (`READY`), trình duyệt phát thông điệp `DISH_READY` qua `BroadcastChannel('savoris-kitchen')` sang POS phát chuông `chime(2)`, toast và nhấp nháy thẻ bàn tương ứng.
- **Web Push (VAPID):** Trình duyệt khách hàng đăng ký tại `/don-mang-ve/:token` (`push_subscriptions`); hệ thống tự đẩy thông báo khi toàn bộ món mang về sẵn sàng và **xóa ngay subscription** khi đơn kết thúc (`COMPLETED` / `CANCELLED` / `REJECTED`).

---

## 2. Quy trình Ăn tại quán (`DINE_IN`) từ A–Z (7 Giai đoạn khép kín)

### Sơ đồ Luồng Tổng thể Ăn tại quán (`DINE_IN`)

```mermaid
flowchart TD
    G0["Giai đoạn 0: Thiết lập khu & bàn (/admin/floor) + Mở ca thu ngân (POST /payments/cash-session)"]
    G1A["Đặt bàn trước (/dat-ban hoặc /admin/reservations): PENDING -> CONFIRMED -> CHECKED_IN -> SEATED"]
    G1B["Hàng chờ Waitlist: WAITING -> NOTIFIED -> SEATED"]
    G1C["Khách vãng lai: Xếp vào bàn Trống trên /admin/floor hoặc /admin/pos"]
    G2["Giai đoạn 2: POS mở đơn DINE_IN (POST /orders) - Món bếp vào PENDING, Món sẵn trừ kho ngay & vào READY"]
    G3["Giai đoạn 3: KDS nhận nấu (COOKING + Trừ kho FEFO) -> Báo xong (READY) hoặc Báo sự cố"]
    G4["Giai đoạn 4: Phục vụ bưng món (SERVED) | Gọi thêm | Hủy trực tiếp / Báo bếp hủy | Đổi/Gộp/Tách bàn"]
    G5["Giai đoạn 5: Thu ngân (/admin/billing): Áp mã KM/Điểm/Giảm giá + Service Charge + VAT -> Thu tiền (CASH/CARD/VietQR/Split)"]
    G6["Giai đoạn 6: Hoàn tất đơn, trả bàn (PUT /orders/{id}/complete) -> Bàn sang CLEANING & Đóng DiningSession"]
    G7["Dọn & Set lại bàn sạch -> Bấm Đánh dấu đã dọn (CLEANING -> AVAILABLE) đón lượt khách mới"]

    G0 --> G1A
    G0 --> G1B
    G0 --> G1C
    G1A --> G2
    G1B --> G2
    G1C --> G2
    G2 --> G3
    G3 --> G4
    G4 --> G5
    G5 --> G6
    G6 --> G7
```

### Sơ đồ Vòng đời Trạng thái Bàn & Phiên phục vụ (`TableStatus` & `DiningSessionStatus`)

```mermaid
stateDiagram-v2
    [*] --> AVAILABLE: Tạo bàn mới / Dọn xong
    AVAILABLE --> OCCUPIED: Xếp khách (Booking seat / Walk-in / Mở đơn POS)
    AVAILABLE --> CLEANING: Đổi trạng thái thủ công
    AVAILABLE --> MAINTENANCE: Khóa bảo trì (chỉ khi không có phiên/lịch giữ)
    MAINTENANCE --> AVAILABLE: Hết bảo trì
    OCCUPIED --> AVAILABLE: Hủy đơn trống / Trả bàn khi chưa có bill
    OCCUPIED --> AWAITING_PAYMENT: Yêu cầu thanh toán phiên
    AWAITING_PAYMENT --> OCCUPIED: Gọi thêm món
    OCCUPIED --> CLEANING: Hoàn tất đơn cuối của bàn (PAID)
    AWAITING_PAYMENT --> CLEANING: Hoàn tất đơn cuối của bàn (PAID)
    CLEANING --> AVAILABLE: Nhân viên dọn & set bàn xong
    CLEANING --> OCCUPIED: Xếp khách ngay sau dọn nhanh
```

> **Lưu ý về trạng thái "Đang giữ cho lịch đặt" (`RESERVED`):** Trên Sơ đồ bàn (`/admin/floor`), bàn không bị khóa cứng `RESERVED` cả ngày. Hệ thống tính động `reservedNow = true` trong khung giờ từ `reservedAt - reservationSlotMinutes` đến `endsAt` dựa vào lịch đặt bàn `PENDING`/`CONFIRMED`/`CHECKED_IN` gán cho bàn đó.

---

### 2.0 Giai đoạn 0 — Thiết lập Bố cục Sơ đồ bàn (Set bàn) & Mở ca thu ngân

#### A. Thiết lập & Chỉnh sửa Bố cục Sơ đồ bàn (`/admin/floor`)
Thực hiện bởi `BRANCH_MANAGER` (quyền `FLOOR_LAYOUT`), bằng cách bật chế độ **`Sửa bố cục`** trên `/admin/floor`:
1. **Quản lý Khu vực (`areas`):**
   - Tạo khu vực mới (`POST /branches/{branchId}/areas` — ví dụ `Tầng 1`, `Tầng 2`, `Sân vườn`, `Phòng VIP`). Kiểm tra trùng tên không phân biệt hoa/thường trong chi nhánh (`409 CONFLICT`).
   - Đổi tên khu vực (`PUT /areas/{areaId}`) hoặc Xóa khu vực (`DELETE /areas/{areaId}` — chỉ xóa được khi khu vực không còn bàn nào).
2. **Quản lý Bàn ăn (`dining_tables`):**
   - Tạo bàn mới trong khu vực (`POST /areas/{areaId}/tables` với `name`, `capacity` 1–100; khóa dòng chi nhánh để chống trùng tên bàn trong cùng chi nhánh).
   - Chỉnh sửa thông tin & **chuyển bàn sang khu vực khác** (`PUT /tables/{tableId}` với `name`, `capacity`, `areaId`):
     - Hệ thống chặn giảm `capacity` nhỏ hơn số khách đang ngồi (`dining_sessions.guest_count`) hoặc số khách của lịch đặt đang giữ bàn đó.
     - Cho phép chuyển `areaId` sang khu vực khác thuộc cùng chi nhánh.
   - Xóa bàn (`DELETE /tables/{tableId}`): **Cấm xóa cứng** (`409 INVALID_STATE`) nếu bàn đang có phiên hoạt động, lịch đặt hoạt động hoặc đã từng phát sinh bất kỳ lịch sử đơn hàng/phiên/đặt bàn nào để bảo toàn dữ liệu đối soát.
   - Khóa/mở bảo trì (`PUT /tables/{tableId}/status` với `MAINTENANCE` / `AVAILABLE`): Không cho chuyển sang `MAINTENANCE` nếu bàn đang có khách ngồi hoặc có lịch đặt hoạt động.

#### B. Mở ca thu ngân bắt buộc (`/admin/pos` hoặc `/admin/billing`)
- Trước khi tạo bất kỳ đơn hàng `DINE_IN` hay `TAKEAWAY` nào tại chi nhánh hoặc thu tiền (`POST /payments`), thu ngân (`CASHIER`, quyền `CASH_SESSION`) phải **Mở ca thu ngân** (`POST /payments/cash-session` với số tiền mặt đầu ca `openingCash`).
- Ràng buộc cơ sở dữ liệu (`uq_cash_sessions_open_cashier`, Flyway `V49`): mỗi nhân viên thu ngân chỉ được mở **duy nhất 1 ca chưa chốt** tại một thời điểm (`cash_sessions.closed_at IS NULL`).
- Trong `OrderServiceImpl.createOrder`: nếu chi nhánh chưa có bất kỳ ca thu ngân nào đang mở (`existsByBranchIdAndClosedAtIsNull == false`), hệ thống từ chối tạo đơn với thông báo *"Vui lòng mở ca thu ngân tại chi nhánh trước khi tạo đơn hàng"*.
- Nếu chi nhánh đang ở trạng thái `INACTIVE` / `CLOSED` (`branches.status != ACTIVE`), mọi thao tác mở đơn hoặc đặt bàn đều bị chặn ở Backend.

---

### 2.1 Giai đoạn 1 — Đón khách, Đặt bàn, Hàng chờ & Xếp bàn

Khách đến ăn tại quán đi qua một trong 3 luồng để vào bàn và mở **Phiên phục vụ (`dining_sessions`)**:

#### Luồng 1.1: Khách Đặt bàn trước (Online `/dat-ban` hoặc Staff `/admin/reservations`)
1. **Kiểm tra điều kiện & Tạo đặt bàn:**
   - Website gọi `GET /reservations/guest/slots` & `POST /reservations/guest` (yêu cầu `branch.onlineBookingEnabled = true`); nhân viên tạo hộ qua `POST /reservations`.
   - Backend khóa dòng chi nhánh (`findByIdForUpdate`), kiểm tra giờ mở cửa theo ngày (`branch_opening_hours`), lịch đóng cửa đặc biệt (`branch_closures`), và tổng số khách trùng khung giờ không vượt `reservation_capacity` (hoặc tổng ghế toàn chi nhánh nếu để `NULL`).
   - Lưu bản ghi `reservations` với trạng thái `PENDING` và thời hạn giữ chỗ `hold_expires_at` (dựa trên `reservation_pending_hold_minutes`, mặc định 1440 phút), ghi `reservation_status_history`.
2. **Xác nhận, Gán bàn & Check-in:**
   - Nhân viên xác nhận (`PUT /reservations/{id}/confirm`) → `CONFIRMED`, có thể gán trước bàn (`PUT /reservations/{id}/table`) có đủ sức chứa và không trùng lịch bàn đó.
   - Khách tới đúng ngày đặt → `CHECKED_IN` (`PUT /reservations/{id}/check-in`).
   - Nếu khách không đến quá giờ cộng thời gian chờ (`reservation_no_show_grace_minutes`, mặc định 30 phút) → `NO_SHOW` (`PUT /reservations/{id}/no-show`, hoặc job tự động).
   - Nếu quá hạn `hold_expires_at` khi còn `PENDING` → tự chuyển `EXPIRED`.
3. **Xếp khách vào bàn (`PUT /reservations/{id}/seat`):**
   - Bắt buộc đúng ngày đặt bàn (`ReservedAt.toLocalDate() == today`).
   - Hệ thống gọi `diningSessionService.open(...)`: tạo `dining_sessions` trạng thái `OPEN`, gán `reservation_id` + `table_id`, chuyển bàn sang `OCCUPIED` và chuyển đặt bàn sang `SEATED`.

#### Luồng 1.2: Danh sách chờ bàn (`Waitlist` tại `/admin/reservations`)
- Khi chi nhánh kín chỗ, thu ngân thêm khách vào hàng chờ (`POST /branches/{branchId}/waitlist`) với trạng thái `WAITING`.
- Khi có bàn trống: cập nhật `NOTIFIED` (`PATCH /waitlist/{waitlistId}/status`) để mời khách, sau đó chuyển `SEATED` khi khách ngồi vào bàn (hoặc `CANCELLED` nếu khách bỏ về).
- **Tự động hết hạn (`V52`):** `ReservationExpiryJob` định kỳ chạy mỗi phút sẽ tự động quét các hàng chờ `WAITING` / `NOTIFIED` quá ngưỡng `WAITLIST_EXPIRE_MINUTES` (mặc định `240` phút), chuyển sang `EXPIRED`, phát sự kiện SSE và ghi `audit_logs` (`WAITLIST_EXPIRED`).

#### Luồng 1.3: Khách vãng lai vào thẳng bàn (`Walk-in`)
- **Cách 1 (trên `/admin/floor`):** Bấm vào bàn `Trống` (hoặc `Đang dọn` không có đơn mở), nhập số khách → bấm **`Xếp khách`** (`POST /tables/{tableId}/dining-session`). Hệ thống kiểm tra `requireNotHeld` để không xếp khách vào bàn đang sát giờ giữ cho một lịch đặt trước.
- **Cách 2 (trực tiếp trên `/admin/pos`):** Bấm thẳng vào ô bàn `Trống` trên sơ đồ bàn và chọn món gửi bếp; Backend tự gọi `diningSessionService.attach(order, staffId)` để tự mở `dining_sessions` (trạng thái `SERVING`) và chuyển bàn sang `OCCUPIED`.

---

### 2.2 Giai đoạn 2 — Gọi món trên Màn hình POS (`/admin/pos`)

#### Giải thích bố cục Giao diện `/admin/pos` (tab `Tại bàn`)
1. **Thanh công cụ trên cùng (`pos-toolbar`):**
   - Chuyển chế độ **`Tại bàn`** / **`Mang về`** (kèm badge số đơn mang về đang mở).
   - Nút **`Tạo đơn mang đi`** (chỉ bật khi đã mở ca thu ngân và bếp chưa quá tải).
   - Nút **`Hết hàng`**: mở panel xem nhanh trạng thái tồn kho đồ uống / món làm sẵn (`needsKitchen = false`).
   - Nút **`Mở ca thu ngân`** (hoặc **`Chốt ca (HH:mm)`** dẫn tới `/admin/billing`).
   - Chỉ báo **`Bếp: Bình thường / Đông / Quá tải · % · chờ ~X phút`** (cập nhật theo công suất bếp).
2. **Thanh KPI & Bộ lọc Bàn:**
   - 7 thẻ tổng quan: `TỔNG BÀN`, `TRỐNG`, `ĐANG PHỤC VỤ`, `CÓ MÓN READY`, `CHỜ THANH TOÁN`, `PHẦN CẦN LÀM`, `ĐƠN ĐANG MỞ`.
   - Bộ lọc trạng thái (`Tất cả`, `Trống`, `Đang phục vụ`, `Có món ra`, `Đã lên đủ món`, `Chờ thanh toán`, `Đã đặt`, `Đang dọn`, `Bảo trì`), bộ lọc tầng/khu vực và ô tìm kiếm bàn.
3. **Ngăn Đơn hàng & Bảng Thực đơn (`MenuBoard`):**
   - Khi chọn một bàn bất kỳ, ngăn bên phải (`pos-order`) hiển thị ngữ cảnh bàn (`Tầng · Khu · Số chỗ`), danh sách món đã gửi (nếu bàn đang phục vụ) và nút **`Gọi thêm món`**.
   - Trong `MenuBoard`, nhân viên lọc theo danh mục hoặc tìm món; các món bị chi nhánh báo hết (`available == false`) hoặc hết tồn kho (`outOfStock == true`) được gạch ngang tên và khóa chọn kèm nhãn `HẾT MÓN`.

#### Luồng thao tác Tạo đơn & Gửi bếp (`POST /orders`)
1. Nhân viên chạm chọn các món để thêm vào danh sách nháp (`Chưa gửi bếp`), điều chỉnh số lượng `+/−`, chọn preset ghi chú (`Không hành`, `Ít cay`, `Không đá`, `Medium`, `Well done`), nhập ghi chú riêng hoặc nhập **Ghi chú dị ứng (`allergyNote`)** hiển thị nổi bật cho Bếp.
2. *(Tùy chọn cho đơn mới)* Tra cứu khách hàng bằng SĐT (`GET /customers/by-phone`) hoặc tạo nhanh khách tích điểm mới (`POST /customers`), nhập số điểm muốn tiêu (`1 điểm = 1.000đ`), hoặc kiểm tra & áp **Mã khuyến mãi** (`GET /promotions/check`).
3. Bấm **`Tạo đơn & gửi bếp`** (`POST /orders` với `orderType: "DINE_IN"`, `tableId`, `items`, `customerId`, `promotionCode`, `pointsToUse`).
4. **Xử lý tại Backend (`OrderServiceImpl.createOrder`):**
   - Không tin tưởng giá từ trình duyệt: tra cứu giá thực tế tại chi nhánh (`branch_menu_items.price` ưu tiên, fallback `menu_items.base_price`) và lưu **snapshot** `item_name`, `unit_price`, `station` vào `order_items`.
   - Sinh mã đơn tự động qua `code_sequences`, lưu `orders` ở trạng thái `OPEN`, trừ điểm hội viên nếu có tiêu điểm, tăng lượt dùng mã khuyến mãi nếu hợp lệ.
   - **Phân tách 2 loại món:**
     - **Món cần chế biến (`needs_kitchen = true`):** khởi tạo `order_items.status = PENDING`, đẩy sang màn hình KDS trạm `KITCHEN` hoặc `BAR` (**chưa trừ kho** tại bước này).
     - **Món làm sẵn / Đồ uống đóng chai (`needs_kitchen = false`):** kiểm tra tồn kho đủ phần (`inventoryService.enoughFor`), **xuất kho FEFO ngay lập tức**, và đặt `status = READY` sẵn sàng bưng ra luôn.
   - Gắn đơn vào `dining_sessions` (`SERVING`) và cập nhật `dining_tables.status = OCCUPIED`.

---

### 2.3 Giai đoạn 3 — Chế biến tại KDS Bếp & Bar (`/admin/kitchen`) & Trừ kho FEFO

```mermaid
sequenceDiagram
    participant POS as Quầy POS (/admin/pos)
    participant BE as Backend Order/Kitchen Service
    participant INV as Kho FEFO (inventory_batches)
    participant KDS as Màn hình KDS (/admin/kitchen)

    POS->>BE: POST /orders (hoặc POST /orders/{id}/items)
    BE-->>KDS: SSE branch-updated + Chuông món mới (PENDING)
    KDS->>BE: PUT /kitchen/items/{id}/start (Nhận nấu)
    BE->>BE: CAS UPDATE status PENDING -> COOKING
    BE->>INV: Trừ kho nguyên liệu theo recipes (lô FEFO) + stock_movements
    BE-->>POS: SSE cập nhật trạng thái Đang làm
    KDS->>BE: PUT /kitchen/items/{id}/ready (Báo xong)
    BE->>BE: CAS UPDATE status COOKING -> READY
    BE-->>POS: SSE + BroadcastChannel chime(2) + Nhấp nháy thẻ bàn
    POS->>BE: PUT /kitchen/items/{id}/served (Bưng ra -> SERVED)
```

1. **Hiển thị KDS (`/admin/kitchen`):**
   - Nhân viên `KITCHEN` xem được cả 2 trạm với bộ lọc **`Tất cả` / `Bếp` (`KITCHEN`) / `Bar` (`BAR`)**, gom thẻ theo từng bàn hoặc đơn mang về, hiển thị rõ số bàn (`Bàn S1`), ghi chú món, nhãn cảnh báo **Dị ứng**, và cờ ưu tiên **`LATE`** nếu món chờ vượt `late-minutes` (mặc định `20` phút).
2. **Nhận nấu (`PUT /kitchen/items/{itemId}/start`):**
   - Thực thi câu lệnh cập nhật nguyên tử CAS (`PENDING → COOKING`): nếu 2 đầu bếp bấm cùng một lúc trên 2 màn hình, chỉ 1 người thành công, người thứ hai nhận lỗi trạng thái rõ ràng.
   - **Trừ kho nguyên liệu tự động (`InventoryServiceImpl.deductForDish`):** Nếu món có công thức (`recipes`), hệ thống tự động trừ từng nguyên liệu theo thứ tự lô sắp hết hạn trước (**FEFO** — `inventory_batches` còn tồn > 0, sắp xếp theo `expiry_date ASC`), cập nhật `branch_inventories.quantity` và ghi sổ cái `stock_movements` (`type = SALE_DEDUCT`).
3. **Báo xong (`PUT /kitchen/items/{itemId}/ready`):**
   - Chuyển `COOKING → READY`, ghi nhận `ready_at`. Phát sự kiện SSE và phát thông báo sang POS để quầy bưng món.
4. **Báo sự cố & Bật/Tắt còn món tại Bếp:**
   - Khi có sự cố trong lúc chế biến (`PENDING` / `COOKING`), bếp bấm **Báo sự cố** (`PUT /kitchen/items/{itemId}/issue`):
     - `OUT_OF_STOCK` (Thiếu nguyên liệu): hệ thống **tự động đánh dấu `Hết món`** (`branch_menu_items.is_available = false`) cho món đó tại chi nhánh và đồng bộ SSE khóa chọn món ngay lập tức trên cả POS và Website khách hàng.
     - `DELAYED` (Sẽ chậm), `CANNOT_PREPARE` (Không làm được — bắt buộc ghi chú), `OTHER` (bắt buộc ghi chú).
   - Thẻ món hiển thị cảnh báo trực tiếp trên POS; sau khi trao đổi với khách, nhân viên quầy bấm **`Đã báo khách`** (`PUT /kitchen/items/{itemId}/issue/resolve`).
   - Ngoài ra, bếp có bảng **`Báo hết món`** (`PUT /branches/{branchId}/menu/{menuItemId}/availability`) để chủ động khóa/mở bán lại từng món theo ca.

---

### 2.4 Giai đoạn 4 — Phục vụ tại bàn, Hủy món 2 cơ chế, Đổi / Gộp / Tách bàn

1. **Bưng món ra bàn (`SERVED`):**
   - Trên `/admin/pos`, khi thấy món ở trạng thái `READY` (Sẵn sàng), nhân viên bưng ra cho khách và bấm **`Bưng ra`** (`PUT /kitchen/items/{itemId}/served` → `SERVED`, ghi `served_by`).
   - Nếu món `READY` để quá lâu chưa bưng, `ReadyDishAlerts` hiện thanh nhắc trên đầu POS.
2. **Gọi thêm lượt món (`POST /orders/{orderId}/items`):**
   - Khách gọi thêm món trên cùng hóa đơn chưa thanh toán: nhân viên chọn thêm món nháp và bấm **`Gửi món xuống bếp`**. Backend thêm dòng mới vào `order_items`, giữ nguyên các món đã gọi, kiểm tra lại điều kiện mã khuyến mãi/điểm và tính lại `subtotal`, `vat_amount`, `total_amount`.
3. **Hủy món theo 2 cơ chế an toàn:**
   - **Hủy trực tiếp (`PUT /orders/{orderId}/items/{itemId}/cancel`):** Chỉ áp dụng cho món **làm sẵn không qua bếp** (`needsKitchen = false`) khi chưa bưng (`SERVED`). Hệ thống chuyển `CANCELLED`, **hoàn lại tồn kho**, tính lại tổng tiền đơn và ghi `audit_logs`.
   - **Yêu cầu hủy món đã gửi bếp (`PUT /orders/{orderId}/items/{itemId}/void-request`):** Khi món thuộc bếp/bar (`PENDING` / `COOKING` / `READY`), nhân viên POS bấm **`Báo bếp hủy`** và nhập lý do bắt buộc.
     - Món chuyển sang `VOID_REQUESTED` và tạo bản ghi `approval_requests` loại `VOID_ITEM` (`PENDING`).
     - **`BRANCH_MANAGER`** (không phải người gửi yêu cầu) vào `/admin/billing` → tab **`Hàng chờ duyệt`** để **Duyệt** hoặc **Từ chối**:
       - Nếu **Duyệt (`PUT /approvals/{id}/approve`)**: món chuyển `CANCELLED`; nếu món trước đó đã vào `COOKING` hoặc `READY` (đã trừ kho), hệ thống tự **hoàn trả nguyên liệu về kho**; tính lại hóa đơn.
       - Nếu **Từ chối (`PUT /approvals/{id}/reject`)**: bắt buộc nhập lý do, trả món về đúng `item_previous_status` ban đầu.
   - **Hủy cả đơn (`PUT /orders/{orderId}/cancel`):** Chỉ được hủy khi chưa thanh toán, chưa có yêu cầu chờ duyệt và không có món bếp nào đang xử lý (với đơn `DINE_IN`, nếu đã gửi bất kỳ món bếp nào thì bắt buộc đi qua duyệt hủy từng món). Khi hủy cả đơn: hoàn điểm đã tiêu, hoàn lượt mã khuyến mãi, hoàn kho món sẵn và trả bàn về `AVAILABLE`.
4. **Đổi bàn, Gộp bàn & Tách hóa đơn (trên `/admin/floor`):**
   - **Đổi / Chuyển bàn (`PUT /orders/{orderId}/move-table`):** Chuyển đơn `DINE_IN` từ bàn hiện tại sang bàn trống khác (không phải bàn `MAINTENANCE` hoặc đang có khách/đơn mở); khóa hai bàn theo thứ tự ID để tránh deadlock, chuyển `dining_sessions` theo đơn và trả bàn cũ về `AVAILABLE` nếu bàn cũ không còn đơn nào.
   - **Gộp bàn / Ghép hóa đơn (`PUT /orders/{orderId}/merge`):** Gộp toàn bộ món của đơn nguồn sang đơn đích (cả 2 đều `DINE_IN`, `OPEN`, chưa thanh toán, không có món `VOID_REQUESTED` hay duyệt `PENDING`); đơn nguồn chuyển `CANCELLED`, giải phóng khuyến mãi/điểm của đơn nguồn, chuyển thông tin `reservation_id` sang phiên đích nếu cần, tính lại tổng tiền đơn đích và giải phóng bàn nguồn nếu trống.
   - **Tách hóa đơn trả riêng (`POST /orders/{orderId}/split`):** Chọn một hoặc nhiều món (phải để lại ít nhất 1 món ở đơn cũ) tách thành hóa đơn `OPEN` mới trên **cùng bàn & cùng `dining_session`**. Bắt buộc đơn chưa thanh toán, không có yêu cầu duyệt `PENDING` và **chưa gắn mã KM / điểm / giảm giá tay** (nếu đã gắn thì bỏ ra, tách xong áp lại riêng cho từng hóa đơn).

---

### 2.5 Giai đoạn 5 — Tính tiền, Giảm giá, Phê duyệt & Thanh toán đa phương thức (`/admin/billing`)

#### A. Công thức tính tiền chuẩn Backend (`OrderServiceImpl.price`)
Mọi số tiền đều làm tròn theo đồng (`RoundingMode.HALF_UP`) với kiểu `BigDecimal`:
1. `Subtotal` = Tổng `unit_price * quantity` của các món khác `CANCELLED`.
2. `DiscountAmount` = Giảm giá từ **Mã khuyến mãi** (theo `%` có trần `max_discount_amount` hoặc số tiền cố định `FIXED`).
3. `PointsDiscount` = `points_used * 1.000 đ` (`savoris.loyalty.point-value: 1000`).
4. `AfterCodes` = `max(0, Subtotal - DiscountAmount - PointsDiscount)`.
5. `ManualDiscountAmount` = `AfterCodes * manual_discount_percent / 100`.
6. `Net` = `AfterCodes - ManualDiscountAmount`.
7. `ServiceChargeAmount` = `Net * service_charge_percent / 100` *(chỉ áp dụng cho `DINE_IN`; `TAKEAWAY` = `0`)*.
8. `VatAmount` = `(Net + ServiceChargeAmount) * vat_percent / 100` *(mặc định `8%` theo `application.yml`)*.
9. **`TotalAmount`** = `Net + ServiceChargeAmount + VatAmount`.

#### B. Áp dụng Mã khuyến mãi & Giảm giá thủ công trước khi thu tiền
- **Áp mã khuyến mãi (`PUT /orders/{orderId}/promotion`):** Kiểm tra hiệu lực thời gian, lượt dùng, chi nhánh áp dụng (`promotion_branches`) và giá trị đơn tối thiểu.
- **Giảm giá thủ công (`PUT /orders/{orderId}/discount`):**
  - Mỗi chi nhánh có ngưỡng cho phép thu ngân tự giảm (`branches.discount_approval_percent`, mặc định `savoris.approval.manual-discount-max-percent = 10%`).
  - Nếu `percent <= ngưỡng`: áp dụng ngay và ghi `audit_logs`.
  - Nếu `percent > ngưỡng`: hệ thống tạo `approval_requests` loại **`DISCOUNT` (`PENDING`)**, **tạm khóa nút thanh toán** cho đến khi `BRANCH_MANAGER` duyệt hoặc từ chối.

#### C. 4 Phương thức Thu tiền (`POST /payments` kèm header `Idempotency-Key`)
- Yêu cầu thu ngân phải đang có **ca mở** (`CashSession`), đơn ở trạng thái `OPEN` (hoặc `AWAITING_PAYMENT`), chưa từng thanh toán và không có yêu cầu duyệt `DISCOUNT`/`VOID_ITEM` đang `PENDING`.
1. **Tiền mặt (`CASH`):** Nhập số tiền khách đưa (`cashReceived >= totalAmount`), hệ thống tự tính tiền thối (`changeAmount`).
2. **Thẻ (`CARD`):** Quẹt máy POS ngân hàng, tùy chọn nhập mã tham chiếu `referenceCode`.
3. **Chuyển khoản VietQR (`BANK_TRANSFER`):**
   - Frontend gọi `GET /payments/orders/{orderId}/vietqr` sinh mã VietQR động kèm chính xác `amount` và nội dung chuyển khoản chứa `order.code` (theo cấu hình ngân hàng chi nhánh) hoặc QR tĩnh.
   - **Tự động xác nhận qua SePay (`POST /public/sepay/webhook`):** Khi tiền về, SePay gọi webhook kèm `Authorization: Apikey <key>`. Hệ thống kiểm tra chống phát lại theo `sepay_tx_id` (`sepay_webhook_events`), đối chiếu đúng số tài khoản chi nhánh, đủ số tiền → tạo `PaymentEntity (PAID)`, ghi audit `PAYMENT_CONFIRMED_SEPAY`, phát SSE cập nhật màn hình quầy tức thì. Nếu SePay tắt, thu ngân xác nhận tay tại quầy.
4. **Thanh toán kết hợp (`Split Tender`):** Cho phép khách trả một hóa đơn bằng nhiều phương thức khác nhau (ví dụ `CASH` + `CARD` hoặc `CASH` + `BANK_TRANSFER`). Backend xác nhận tổng `tenders` bằng đúng `totalAmount` và lưu chi tiết từng dòng vào bảng `payment_tenders`.

---

### 2.6 Giai đoạn 6 — Hoàn tất đơn, Giải phóng & Set lại bàn (`CLEANING → AVAILABLE`), Hoàn tiền & Chốt ca

#### A. Hoàn tất đơn & Trả bàn (`PUT /orders/{orderId}/complete`)
- Sau khi hóa đơn đã `PAID` và **toàn bộ món hợp lệ trên đơn đều đã `SERVED`** (không còn món `PENDING` / `COOKING` / `VOID_REQUESTED` / `READY`), nhân viên bấm **`Hoàn tất đơn, trả bàn`** trên `/admin/pos`:
  1. Đơn chuyển `status = COMPLETED`, ghi `closed_by`, `closed_at`.
  2. Cộng điểm tích lũy hội viên (`loyaltyService.earn(order)` — mặc định `10.000đ = 1 điểm` thực trả, lưu vào `point_transactions` và tự nâng hạng `BRONZE → SILVER → GOLD → DIAMOND`).
  3. Khi không còn đơn `OPEN` nào khác trên bàn: `dining_tables.status` tự chuyển sang **`CLEANING` (`Đang dọn`)**; phiên `dining_sessions` chuyển **`CLOSED`**; nếu phiên gắn với một đặt bàn `SEATED` thì đặt bàn tự chuyển **`COMPLETED`**.

#### B. Quy trình Dọn bàn & Set lại bàn đón khách mới (`CLEANING → AVAILABLE`)
1. Nhân viên phục vụ dọn chén đĩa, lau sạch bàn và đặt lại bộ dụng cụ ăn uống mới (set bàn).
2. Trên **`/admin/pos`** (khi mở chi tiết bàn `Đang dọn`, ngay bên trong ngăn đơn hàng) bấm nút **`Đánh dấu đã dọn (Trống)`**, hoặc trên **`/admin/floor`** bấm **`Đánh dấu trống`**:
   - Gọi `PUT /tables/{tableId}/status` với `{ "status": "AVAILABLE" }`.
   - Bàn trở lại màu xanh **`Trống` (`AVAILABLE`)**, sẵn sàng nhận lượt khách mới hoặc giữ cho lịch đặt tiếp theo.

#### C. Hoàn tiền sau thanh toán (`Refund` — Tab `Hóa đơn` trên `/admin/billing`)
1. Khi cần hoàn tiền toàn phần hoặc từng phần sau khi đã thu (`PAID`): thu ngân bấm yêu cầu hoàn tiền (`PUT /payments/{paymentId}/refund`, quyền `REFUND_REQUEST`) với số tiền, lý do và phương thức hoàn khớp với các `payment_tenders` còn lại chưa hoàn.
2. Tạo bản ghi `refunds` (`REQUESTED`) + `approval_requests` loại `REFUND` (`PENDING`) cho `BRANCH_MANAGER` duyệt theo quy trình **3 transaction độc lập** (`APPROVED` → `execute` → `EXECUTED`/`FAILED`):
   - **Hoàn tiền mặt (`CASH`):** tự động gắn vào `cash_session_id` đang mở của người yêu cầu (hoặc ca đang mở của chi nhánh) để trừ vào quỹ tiền mặt dự kiến trong ca, hoàn tất ngay sang `REFUNDED`.
   - **Hoàn Thẻ / Chuyển khoản:** chuyển sang `PROCESSING`; sau khi kế toán/ngân hàng chuyển khoản hoàn tất, thu ngân nhập mã giao dịch ngân hàng (`PUT /payments/refunds/{refundId}/complete`) để chốt `REFUNDED` (hoặc `fail` nếu lỗi).
   - Nếu tổng tiền đã hoàn đạt 100% giá trị hóa đơn: `payments.status` chuyển `REFUNDED` và tự động **thu hồi số điểm thưởng đã tích** từ hóa đơn đó.

#### D. Chốt ca thu ngân (`PUT /payments/cash-session/close`)
- Cuối ca làm việc, thu ngân đếm tiền thực tế trong két và bấm **`Chốt ca`** nhập `countedCash`.
- Hệ thống chốt `closed_at`, lưu snapshot số lượng hóa đơn, tổng thu theo `CASH` / `CARD` / `BANK_TRANSFER`, tổng tiền mặt đã hoàn trong ca (`total_refunded_cash`), tính tiền mặt dự kiến:
  `expectedCash = openingCash + totalCash - totalRefundedCash`
  và hiển thị độ chênh lệch (`countedCash - expectedCash`), đồng thời ghi nhận vào `audit_logs`.

---

## 3. Quy trình Mua mang về (`TAKEAWAY`) Hoàn chỉnh (POS Quầy & Website)

Từ Flyway `V51`, hệ thống chuẩn hóa chỉ còn duy nhất loại đơn `TAKEAWAY` cho mọi đơn không ăn tại bàn (`DELIVERY` đã được loại bỏ hoàn toàn), hỗ trợ **2 nguồn tạo đơn** (`order_source = 'POS'` và `order_source = 'WEB_TAKEAWAY'`) dùng chung một vòng đời vận hành.

### 3.0 Cơ chế Điều tiết Tải bếp & Hai trạng thái độc lập

#### A. Điều tiết Tải bếp (`KitchenLoadStatus`)
Để đảm bảo chất lượng phục vụ khách đang ngồi ăn tại bàn trong giờ cao điểm, Backend liên tục tính tải bếp tại `KitchenServiceImpl.computeLoad`:
- Đếm tổng số phần ăn đang chờ (`PENDING`) + đang nấu (`COOKING`) chia cho `kitchen_capacity` của chi nhánh (mặc định `40` phần):
  - **Bình thường (`NORMAL`):** tải `< 70%` — nhận đơn mang về bình thường.
  - **Đông (`BUSY`):** tải `70% – 99%` — vẫn nhận đơn mang về, tăng thời gian chờ ước tính.
  - **Quá tải (`OVERLOADED`):** tải `>= 100%` — **`acceptingTakeaway = false`**, tạm dừng nhận mới đơn mang về trên cả **Website** và **POS** (`409 BRANCH_BUSY`), trong khi khách đang ngồi tại bàn (`DINE_IN`) vẫn được phục vụ bình thường.
- Riêng đơn mang về khóa dòng chi nhánh (`findByIdForUpdate`) khi kiểm tra công suất để chống trường hợp nhiều khách đặt đồng thời vượt trần cùng lúc.

#### B. Hai trục Trạng thái Độc lập (`orders.takeaway_stage` vs `payments.status`)
SAVORIS quản lý **tiến độ chế biến/bàn giao** độc lập với **trạng thái thanh toán**:
- **`OrderStatus`:** `AWAITING_PAYMENT` (chỉ có ở Web chưa xác nhận/thanh toán, bếp chưa thấy) → `OPEN` (bếp/quầy đang xử lý) → `COMPLETED` / `CANCELLED`.
- **`TakeawayStage`:** `PENDING` → `CONFIRMED` → `PREPARING` → `PACKING` → `READY_FOR_PICKUP` → `COMPLETED` (hoặc `CANCELLED` / `REJECTED`).
- **`PaymentStatus`:** `UNPAID` / `PAID` / `REFUNDED` / `CANCELLED`.
- **Nguyên tắc bất biến:**
  1. Đơn đã thanh toán trước qua VietQR/SePay chuyển `OPEN` + `CONFIRMED` để bếp làm, vẫn đi đủ quy trình `PREPARING → PACKING → READY_FOR_PICKUP → COMPLETED`, không tự nhảy `COMPLETED` khi mới trả tiền và **cấm thu tiền lần 2** (`409 ALREADY_PAID`).
  2. Đơn trả tiền mặt tại quầy có thể được nhân viên xác nhận nấu trước (`CONFIRMED`), nhưng **cấm hoàn tất bàn giao** (`PUT /orders/{id}/takeaway/handover`) khi chưa thanh toán (`409 ORDER_NOT_PAID`).

---

### 3.1 Kênh Mua mang đi trực tiếp tại Quầy POS (`order_source = POS`)

Phù hợp cho khách đến trực tiếp quầy gọi mang về:
1. **Điều kiện:** Thu ngân đã **Mở ca** tại chi nhánh, chi nhánh `ACTIVE` và bếp chưa `OVERLOADED`.
2. **Tạo đơn (`POST /orders` với `orderType = 'TAKEAWAY'`):**
   - Từ `/admin/pos` bấm **`Tạo đơn mang đi`** (hoặc từ `/admin/billing` tab `Chờ thanh toán` bấm **`Tạo đơn mang về tại quầy`**).
   - Chọn các món có `takeaway_available = true` (món chỉ ăn tại bàn bị chặn ở Backend), có thể gắn khách tích điểm / mã khuyến mãi / tiêu điểm.
   - Backend tạo đơn với `status = OPEN`, `takeaway_stage = CONFIRMED` ngay lập tức, tự gán `pickup_at = now + 15 phút`, `service_charge = 0`, giữ VAT (`8%`).
   - Món cần nấu vào KDS với nhãn **`MANG VỀ`** (`PENDING`); món làm sẵn trừ kho ngay (`READY`).
3. **Chế biến tại Bếp (`PREPARING`):** Khi bếp bấm **Nhận nấu** món đầu tiên (`PENDING → COOKING`), đơn tự chuyển `takeaway_stage = PREPARING`, trừ kho FEFO và ghi audit `TAKEAWAY_PREPARING`. Bếp làm xong báo `READY`.
4. **Đóng gói & Sẵn sàng giao (`PACKING → READY_FOR_PICKUP`):** Khi 100% món hợp lệ đã xong (`READY`/`SERVED`), quầy bấm **`Bắt đầu đóng gói`** (`PUT /orders/{id}/takeaway/pack`) rồi **`Sẵn sàng nhận món`** (`PUT /orders/{id}/takeaway/ready`).
5. **Thu tiền & Bàn giao (`COMPLETED`):** Thu ngân thu tiền (`CASH` / `CARD` / `VietQR` / `Split Tender`), sau đó bấm **`Bàn giao & Hoàn tất đơn`** (`PUT /orders/{id}/takeaway/handover`): toàn bộ món `READY` chuyển `SERVED`, đơn chốt `COMPLETED`, tích điểm hội viên và ghi audit `TAKEAWAY_HANDOVER_COMPLETED`.

---

### 3.2 Kênh Đặt món Mang về trực tuyến trên Website (`order_source = WEB_TAKEAWAY`)

```mermaid
sequenceDiagram
    participant C as Khách hàng (/mang-ve)
    participant API as Backend Public & Order API
    participant SEPAY as SePay Webhook
    participant POS as Quầy POS /admin/orders
    participant KDS as Bếp KDS (/admin/kitchen)

    C->>API: POST /public/takeaway-orders/estimate (tính giờ nhận ASAP / lịch mở cửa)
    C->>API: POST /public/takeaway-orders (+ Idempotency-Key)
    API-->>C: publicToken -> Chuyển tới /don-mang-ve/:token (AWAITING_PAYMENT + PENDING)
    alt Thanh toán Chuyển khoản VietQR
        C->>SEPAY: Quét VietQR & Chuyển khoản kèm mã đơn
        SEPAY->>API: POST /public/sepay/webhook (chống replay sepay_tx_id)
        API->>API: Lưu Payment PAID + Chuyển OPEN & CONFIRMED
        API-->>KDS: Đẩy món vào hàng đợi KDS
    else Thanh toán Tiền mặt tại quầy
        API-->>POS: SSE + Chuông TakeawayWatcher báo đơn mới
        POS->>API: PUT /orders/{id}/takeaway/confirm (Xác nhận & gửi bếp)
        API-->>KDS: Đẩy món vào hàng đợi KDS
    end
    KDS->>API: Nhận nấu (PREPARING + Trừ kho FEFO) -> Báo xong (READY)
    POS->>API: Đóng gói (PACKING) -> Sẵn sàng nhận (READY_FOR_PICKUP)
    API-->>C: Web Push + Chuông báo "Món đã sẵn sàng nhận"
    POS->>API: Thu tiền nếu CASH -> Bàn giao (handover) -> COMPLETED + Xóa push_subscriptions
```

1. **Chọn món & Giỏ hàng bền vững:**
   - Từ `/thuc-don` (hoặc `/chi-nhanh/:slug/thuc-don`) bấm **Đặt mang về** mở `TakeawayOrderModal`, hoặc vào thẳng `/mang-ve` / `/mang-ve/:branchSlug`.
   - Giỏ hàng lưu trong `localStorage` (`savoris.takeawayCart.v1`); khi khách đổi chi nhánh, hệ thống tự đối soát lại giá chi nhánh (`branch_menu_items`) và cảnh báo món đang tạm hết (`takeawayAvailable = false` / `available = false`).
2. **Ước tính giờ nhận & Kiểm tra ưu đãi:**
   - Chế độ **Sớm nhất có thể (ASAP):** Gọi `POST /public/takeaway-orders/estimate` và Backend tự tính `resolveAsapPickupAt` dựa trên `10 + queueWait + min(30, totalQty * 2)` phút (tối đa 90 phút), tự khớp khung giờ mở cửa và bỏ qua ngày nghỉ trong 7 ngày tới.
   - Chế độ **Chọn giờ nhận:** Phải sau thời điểm hiện tại ít nhất 5 phút, trong vòng 7 ngày tới và nằm trong khung giờ mở cửa của chi nhánh.
   - Hội viên đăng nhập (`/tai-khoan`) được tự điền tên/SĐT và được dùng điểm tích lũy; khách vãng lai chỉ cần nhập tên + SĐT chuẩn Việt Nam.
3. **Khởi tạo đơn hàng idempotent (`POST /public/takeaway-orders`):**
   - Dùng `uq_orders_web_idempotency (branch_id, idempotency_key)` tránh tạo trùng 2 đơn khi bấm đúp hoặc rớt mạng.
   - Đơn khởi tạo ở `status = AWAITING_PAYMENT`, `takeaway_stage = PENDING` (**Bếp chưa thấy đơn** để tránh nấu khi khách chưa xác thực hoặc đơn ảo), sinh `publicToken` 32 ký tự và đưa khách tới `/don-mang-ve/:token`.
   - Tại `/don-mang-ve/:token`, trình duyệt khách có thể bật thông báo **Web Push** (`POST /public/takeaway-orders/{token}/push-subscriptions`).
4. **Kích hoạt đơn xuống Bếp (theo phương thức thanh toán):**
   - **Nếu chọn Chuyển khoản (`BANK_TRANSFER`):**
     - Trang theo dõi hiển thị mã **VietQR động**. Khi SePay báo giao dịch thành công (`POST /public/sepay/webhook`), Backend tự ghi `Payment (PAID)` và gọi `sendToKitchen`: đơn chuyển ngay `OPEN` + `CONFIRMED` và đẩy món vào KDS (nếu toàn món sẵn không cần nấu thì báo sẵn sàng ngay).
     - Nếu khách đã chuyển khoản nhưng webhook chưa kịp về, khách bấm **`Tôi đã chuyển khoản`** (`POST /public/takeaway-orders/{token}/transferred`) để ghi nhận `transfer_claimed_at` — giúp đơn không bị hủy tự động sau 30 phút và hiện cờ nhắc thu ngân đối soát tại `/admin/billing` / `/admin/pos`.
   - **Nếu chọn Tiền mặt (`CASH`):**
     - `TakeawayWatcher` phát cảnh báo/badge trên `/admin/orders` & `/admin/pos`. Nhân viên gọi kiểm tra (nếu cần) rồi bấm **`Xác nhận & gửi bếp`** (`PUT /orders/{id}/takeaway/confirm` → `OPEN` + `CONFIRMED`) hoặc **`Từ chối`** (`PUT /orders/{id}/takeaway/reject` kèm lý do bắt buộc).
5. **Chế biến → Đóng gói → Sẵn sàng nhận (`PREPARING → PACKING → READY_FOR_PICKUP`):**
   - Luồng Bếp & Đóng gói diễn ra giống mục 3.1.
   - Khi quầy bấm **`Sẵn sàng nhận món`** (`PUT /orders/{id}/takeaway/ready`): `TakeawayNotifier` tự động gửi thông báo **Web Push** đến thiết bị của khách và trang `/don-mang-ve/:token` phát tín hiệu báo sẵn sàng nhận món.
   - *Lưu ý bổ sung món:* Nếu đơn mang về đang ở `PACKING` hoặc `READY_FOR_PICKUP` mà được gọi thêm món cần nấu (`addItems`), Backend tự động kéo `takeawayStage` lùi về `PREPARING` để bếp nấu thêm rồi mới đóng gói lại.
6. **Thu tiền (nếu CASH) & Bàn giao (`COMPLETED`):**
   - Nếu khách chưa trả tiền, thu ngân thu tiền tại quầy (mở ca trước) rồi bấm **`Bàn giao & Hoàn tất đơn`** (`handover`).
   - Backend chốt `COMPLETED`, cộng điểm hội viên, xóa ngay `push_subscriptions` của đơn để không làm phiền khách và giữ bảng subscription gọn sạch.

---

### 3.3 Xử lý Ngoại lệ, Tự động hết hạn & Bảo vệ hoàn tiền chuyển khoản

1. **Khách tự hủy đơn online:**
   - Khách vãng lai (`POST /public/takeaway-orders/{token}/cancel`) hoặc hội viên (`PUT /customer/me/orders/{orderId}/cancel`) chỉ tự hủy được khi đơn còn `AWAITING_PAYMENT` + `PENDING`, chưa `PAID` và chưa bấm báo đã chuyển khoản.
   - Khi hủy: hoàn điểm đã dùng, nhả lượt mã khuyến mãi, hoàn tồn kho món sẵn, xóa `push_subscriptions`.
2. **Tự động hủy đơn Web quá hạn thanh toán (`ReservationExpiryJob` → `cancelExpiredWebTakeaways`):**
   - Mặc định sau **`30 phút`** (`TAKEAWAY_PAYMENT_TIMEOUT_MINUTES = 30`) kể từ lúc tạo mà đơn Web vẫn `AWAITING_PAYMENT`, chưa `PAID` và khách chưa bấm `transferred`, job nền tự hủy đơn (`CANCELLED`), hoàn điểm + mã KM + kho món sẵn, xóa `push_subscriptions` và ghi audit `TAKEAWAY_EXPIRED`.
3. **Chặn hủy trực tiếp khi Bếp đã bắt đầu nấu:**
   - Nếu Bếp đã `COOKING`, `READY` hoặc `SERVED`, cả thu ngân lẫn POS đều **bị chặn hủy trực tiếp cả đơn** (`409 APPROVAL_REQUIRED`), bắt buộc gửi yêu cầu hủy từng món cho `BRANCH_MANAGER` phê duyệt.
4. **Cơ chế Bảo vệ Hoàn tiền Chuyển khoản (`refund_due_at`):**
   - Trường hợp khách đã bấm báo chuyển khoản (`transfer_claimed_at != null`) nhưng đơn bị từ chối/hủy trước khi xác nhận `PAID`, **hoặc** tiền chuyển khoản từ ngân hàng về qua SePay muộn sau khi đơn đã bị hết hạn/hủy (`LATE_CANCELLED`):
   - Hệ thống tự động gắn mốc **`refund_due_at = now`** trên đơn đó và hiển thị nổi bật mục **"Đơn chuyển khoản đã hủy cần hoàn tiền"** tại `/admin/billing` & `/admin/pos`.
   - Sau khi kiểm tra sao kê và hoàn trả tiền cho khách (hoặc xác nhận tiền không vào), thu ngân bấm **`Đã hoàn tiền`** (`PUT /orders/{orderId}/refund-settled`) để tất toán và ghi audit `REFUND_SETTLED`.

---

## 4. Bảng Tra cứu Trạng thái, API Endpoints & Tác động Dữ liệu

### 4.1 Tổng hợp các Tập Trạng thái

| Thành phần | Enum Backend | Các giá trị hợp lệ |
|---|---|---|
| **Bàn ăn** | `TableStatus` | `AVAILABLE`, `OCCUPIED`, `AWAITING_PAYMENT`, `CLEANING`, `MAINTENANCE` *(và cờ động `reservedNow`)* |
| **Phiên phục vụ** | `DiningSessionStatus` | `OPEN`, `SERVING`, `CHECKOUT_REQUESTED`, `CLOSED` |
| **Đặt bàn** | `ReservationStatus` | `PENDING`, `CONFIRMED`, `CHECKED_IN`, `SEATED`, `COMPLETED`, `CANCELLED`, `REJECTED`, `NO_SHOW`, `EXPIRED` |
| **Hàng chờ bàn** | `WaitlistStatus` | `WAITING`, `NOTIFIED`, `SEATED`, `CANCELLED`, `EXPIRED` |
| **Đơn hàng** | `OrderStatus` | `AWAITING_PAYMENT`, `OPEN`, `COMPLETED`, `CANCELLED` |
| **Dòng món ăn** | `OrderItemStatus` | `PENDING`, `COOKING`, `VOID_REQUESTED`, `READY`, `SERVED`, `CANCELLED` |
| **Tiến độ mang về** | `TakeawayStage` | `PENDING`, `CONFIRMED`, `PREPARING`, `PACKING`, `READY_FOR_PICKUP`, `COMPLETED`, `CANCELLED`, `REJECTED` |
| **Thanh toán** | `PaymentStatus` | `PENDING`, `PAID`, `REFUNDED` |
| **Phê duyệt 2 cấp** | `ApprovalStatus` | `PENDING`, `APPROVED`, `REJECTED`, `EXECUTED`, `FAILED` |
| **Hoàn tiền** | `RefundStatus` | `REQUESTED`, `APPROVED`, `PROCESSING`, `REFUNDED`, `REJECTED`, `FAILED` |

### 4.2 Bảng Ánh xạ Nghiệp vụ ↔ UI ↔ API ↔ CSDL

| Công đoạn | Màn hình UI | REST API chính (`/api/v1/...`) | Bảng CSDL & Audit Log chính |
|---|---|---|---|
| **Set khu & bàn** | `/admin/floor` (`Sửa bố cục`) | `POST /branches/{branchId}/areas`, `POST /areas/{areaId}/tables`, `PUT /tables/{tableId}`, `DELETE /tables/{tableId}` | `areas`, `dining_tables` (`AREA_*`, `TABLE_*`) |
| **Đổi trạng thái bàn** | `/admin/floor`, `/admin/pos` | `PUT /tables/{tableId}/status`, `POST /tables/{tableId}/dining-session` | `dining_tables`, `dining_sessions` (`TABLE_STATUS_CHANGED`) |
| **Đặt bàn & Waitlist** | `/dat-ban`, `/admin/reservations` | `POST /reservations/guest`, `PUT /reservations/{id}/confirm\|check-in\|table\|seat`, `POST /branches/{branchId}/waitlist`, `PATCH /waitlist/{id}/status` | `reservations`, `reservation_status_history`, `reservation_waitlist`, `dining_sessions` (`WAITLIST_*`) |
| **Mở / Chốt ca thu ngân** | `/admin/pos`, `/admin/billing` | `POST /payments/cash-session`, `PUT /payments/cash-session/close` | `cash_sessions` (`CASH_SESSION_OPENED`, `CASH_SESSION_CLOSED`) |
| **Tạo & sửa đơn POS** | `/admin/pos`, `/admin/billing` | `POST /orders`, `POST /orders/{id}/items`, `PUT /orders/{id}/move-table\|merge`, `POST /orders/{id}/split` | `orders`, `order_items`, `dining_sessions`, `point_transactions` (`ORDER_*`) |
| **Bếp & Báo hết món** | `/admin/kitchen`, `/admin/pos` | `PUT /kitchen/items/{id}/start\|ready\|served\|issue\|issue/resolve`, `PUT /branches/{branchId}/menu/{menuItemId}/availability` | `order_items`, `inventory_batches`, `branch_inventories`, `stock_movements`, `branch_menu_items` (`MENU_ITEM_SOLD_OUT`, `KITCHEN_ISSUE_*`) |
| **Hủy món & Duyệt 2 cấp** | `/admin/pos`, `/admin/billing` | `PUT /orders/{id}/items/{itemId}/cancel\|void-request`, `PUT /orders/{id}/discount`, `PUT /approvals/{id}/approve\|reject` | `approval_requests`, `order_items`, `orders`, `stock_movements` (`APPROVAL_*`) |
| **Thu tiền, VietQR & SePay** | `/admin/billing`, `/don-mang-ve/:token` | `POST /payments`, `GET /payments/orders/{id}/vietqr`, `POST /public/sepay/webhook`, `PUT /payments/{id}/refund` | `payments`, `payment_tenders`, `sepay_webhook_events`, `idempotency_records`, `refunds` (`PAYMENT_*`, `PAYMENT_CONFIRMED_SEPAY`) |
| **Đặt & xử lý Mang về** | `/mang-ve`, `/don-mang-ve/:token`, `/admin/orders`, `/admin/pos` | `POST /public/takeaway-orders/estimate`, `POST /public/takeaway-orders`, `PUT /orders/{id}/takeaway/confirm\|reject\|pack\|ready\|handover`, `PUT /orders/{id}/refund-settled` | `orders`, `order_items`, `push_subscriptions`, `point_transactions` (`WEB_TAKEAWAY_CREATED`, `TAKEAWAY_*`) |
| **Hoàn tất đơn ăn tại quán** | `/admin/pos` | `PUT /orders/{id}/complete`, `PUT /tables/{tableId}/status` (`AVAILABLE`) | `orders`, `dining_tables`, `dining_sessions`, `reservations`, `customers` (`ORDER_COMPLETED`) |
