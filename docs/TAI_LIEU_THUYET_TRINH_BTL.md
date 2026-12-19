# TÀI LIỆU PHÂN TÍCH NGHIỆP VỤ, HỆ THỐNG & KỊCH BẢN 25 SLIDE BẢO VỆ BTL — DỰ ÁN SAVORIS

> **Nền tảng công nghệ hiện tại:** Backend Spring Boot `4.1.1` (Java `17`) · Frontend React `19.2` + TypeScript `6.0` + Vite `8.3` · PostgreSQL `16` + Flyway  
> **Mục tiêu tài liệu:** Phân tích chặt chẽ, chính xác tuyệt đối toàn bộ nghiệp vụ, kiến trúc, thuật toán, CSDL và kiểm thử của hệ thống **SAVORIS** theo đúng trạng thái mã nguồn hiện hành (commit `21de9b4`), chia sẵn thành **25 trang slide** và đồng bộ 100% với file PowerPoint [SAVORIS_Thuyet_Trinh_BTL_Cap_Nhat.pptx](file:///d:/SAVORIS/docs/SAVORIS_Thuyet_Trinh_BTL_Cap_Nhat.pptx) cùng biểu đồ [BIEU_DO_TONG_KET_KIEM_THU_SAVORIS.png](file:///d:/SAVORIS/docs/BIEU_DO_TONG_KET_KIEM_THU_SAVORIS.png).

---

## BẢNG TỔNG QUAN 25 TRANG SLIDE (~14–16 PHÚT THUYẾT TRÌNH TRƯỚC KHI DEMO)

| Slide | Phần | Tiêu đề Slide | Thời lượng | Bố cục gợi ý |
|---|---|---|---:|---|
| **01** | Mở đầu | Trang bìa: Hệ thống Quản lý Chuỗi Nhà hàng SAVORIS | 0.5p | Tiêu đề giữa + Logo + Thanh Tech Stack dưới chân |
| **02** | Mở đầu | Tổng quan nội dung thuyết trình (6 yêu cầu BTL) | 0.5p | 5 khối nội dung thuyết trình + Thanh chuyển sang Phần 6 |
| **03** | Phần 1 | Giới thiệu đề tài: Nền tảng Quản lý Chuỗi Nhà hàng SAVORIS | 0.5p | Trái: Định vị & 4 cơ sở (`CN01–CN04`) · Phải: 3 lớp kết nối |
| **04** | Phần 1 | Bối cảnh & 5 Bài toán thực tế cần giải quyết | 0.5p | Lưới 5 thẻ vấn đề (Hiện trạng -> Cơ chế giải quyết) |
| **05** | Phần 1 | Mục tiêu, Phạm vi triển khai (`IN SCOPE`) & Giới hạn (`OUT OF SCOPE`) | 1.0p | Trên: 4 Mục tiêu · Dưới 2 cột: Trong phạm vi vs Giới hạn |
| **06** | Phần 1 | Toàn cảnh 8 Phân hệ Nghiệp vụ & Mối liên kết dữ liệu | 1.0p | Sơ đồ khối 8 phân hệ liên hoàn (Khách -> Quầy -> KDS Bếp/Bar -> Kho/HR/Báo cáo) |
| **07** | Phần 1 | Các đối tượng sử dụng Trang web & Hệ thống SAVORIS (7 đối tượng) | 0.5p | Trái: 3 đối tượng Web & Tự phục vụ · Phải: 4 vai trò Vận hành & Quản trị |
| **08** | Phần 1 | Ma trận Phân quyền (`40 Permission × 4 Role`) & Bảo mật Authoritative | 0.5p | Bảng ma trận rút gọn + 4 chốt chặn bảo mật Backend |
| **09** | Phần 1 | Kiến trúc Hệ thống 4 tầng & Công nghệ sử dụng (Tech Stack) | 0.5p | Trái: Sơ đồ kiến trúc 4 tầng · Phải: Bảng công nghệ |
| **10** | Phần 1 | Logic & Công thức Nghiệp vụ cốt lõi (Tiền, Loyalty, Tải bếp, FEFO, Job nền) | 1.0p | 5 thẻ logic kèm công thức `BigDecimal` & ngưỡng vận hành |
| **11** | Phần 2 | Sơ đồ Use Case Tổng quát toàn hệ thống | 0.5p | Sơ đồ UML (7 Tác nhân người dùng + Tác nhân `SePay` × 11 Cụm Use Case) |
| **12** | Phần 2 | Use Case Chi tiết 1: Khách hàng (`GUEST`/`CUSTOMER`) & Quầy/Bếp (`CASHIER`/`KITCHEN`) | 0.5p | 2 sơ đồ song song kèm quan hệ `<<include>>` / `<<extend>>` |
| **13** | Phần 2 | Use Case Chi tiết 2: Quản lý Cơ sở (`BRANCH_MANAGER`), HR (`EMPLOYEE`) & Chuỗi (`OWNER`) | 0.5p | 2 sơ đồ song song theo cấp quản trị cơ sở & chuỗi |
| **14** | Phần 2 | Đặc tả 5 Use Case Trọng tâm | 0.5p | Bảng 5 dòng (Actor, Tiền điều kiện, Luồng chính, Ngoại lệ & Hậu điều kiện) |
| **15** | Phần 3 | Activity Diagram 1: Đặt bàn, Waitlist & Ăn tại quán (`DINE_IN`) | 0.5p | Swimlane (`Khách` – `POS` – `Backend` – `KDS Bếp/Bar`) + vòng đời bàn |
| **16** | Phần 3 | Activity Diagram 2: Đặt mang về trả trước (`WEB_TAKEAWAY`) & SePay/VietQR | 0.5p | Trái: Swimlane Web/SePay/POS/KDS · Phải: Tự động chuyển giai đoạn & Thanh toán |
| **17** | Phần 3 | Activity Diagram 3: Phê duyệt 2 cấp & Tách nhiệm vụ (3 Transactions) | 0.5p | Swimlane 3 làn (`CASHIER` – `BRANCH_MANAGER` – `3 Transaction`) |
| **18** | Phần 3 | Activity Diagram 4: Kho FEFO – Giá vốn & Nhân sự Chấm công HR | 0.5p | 2 luồng song song (Kho/COGS & Chấm công HR/Cổng `/nhan-vien`) |
| **19** | Phần 4 | Kiến trúc CSDL PostgreSQL 16 & Danh mục 9 Phân hệ (`52 Bảng`) | 0.5p | 4 thẻ chỉ số (`52` bảng, `554` cột, Flyway, `9` phân hệ) + Bảng |
| **20** | Phần 4 | Sơ đồ ERD Cụm Vận hành (Đặt bàn, Đơn hàng, Thanh toán, Duyệt) | 0.5p | Sơ đồ ERD Crow's Foot + Chú thích `1-1` / `1-N` |
| **21** | Phần 4 | Sơ đồ ERD Cụm Kho, HR, RBAC & 6 Điểm nhấn Kỹ thuật CSDL | 0.5p | Trái: ERD · Phải: 6 điểm nhấn kỹ thuật tầng DB |
| **22** | Phần 5 | Chiến lược Kiểm thử 3 tầng & Kết quả (`381/385` ca đạt · `0` lỗi) | 0.5p | KPI lớn (`222/223` BE · `159/159` FE) + Biểu đồ số ca theo phân hệ |
| **23** | Phần 5 | Bảng 12 Test Case Tiêu biểu (Bảo mật, Đồng thời, Giá trị biên & Nghiệp vụ) | 0.5p | Bảng gọn 12 TC phủ Happy path, Race condition & Ngoại lệ |
| **24** | Tổng kết | Tổng kết Kết quả đạt được, Hạn chế & Hướng phát triển | 0.5p | 2 cột: Giá trị đạt được vs Lộ trình mở rộng |
| **25** | Phần 6 | Chuyển sang Demo Sản phẩm Thực tế & Tài khoản trình diễn | 0.5p | 5 kịch bản Demo live + Bảng tài khoản mẫu + Lời cảm ơn |

---

## MỞ ĐẦU (SLIDE 01 – SLIDE 02)

### Slide 01: Trang bìa
- **Tiêu đề Slide:** **SAVORIS — HỆ THỐNG QUẢN LÝ CHUỖI NHÀ HÀNG ĐA CHI NHÁNH**
- **Bố cục:** Căn giữa tối giản trên nền tối sang trọng (`Dark-Luxury`), logo SAVORIS ở trên, thanh công nghệ ở dưới.
- **Nội dung đặt lên Slide:**
  - **Đề tài:** Phân tích, Thiết kế & Xây dựng Hệ thống Quản lý Chuỗi Nhà hàng SAVORIS
  - **Học phần / Môn học:** Bảo vệ Bài tập lớn *(điền tên môn học)*
  - **Giảng viên hướng dẫn:** *(điền tên GVHD)* · **Nhóm thực hiện:** *(điền họ tên & MSSV)*
  - **Công nghệ:** Spring Boot `4.1.1` (Java `17`) · React `19.2` + TypeScript `6.0` + Vite `8.3` · PostgreSQL `16` + Flyway · JWT RS256 · SSE · VietQR/SePay
- **Lời nói gợi ý:** *"Kính chào thầy/cô và hội đồng. Hôm nay nhóm xin trình bày bài tập lớn xây dựng hệ thống quản lý chuỗi nhà hàng đa chi nhánh SAVORIS. Bài thuyết trình gồm 5 phần phân tích – thiết kế – kiểm thử về hệ thống hoàn chỉnh trước khi bước vào phần 6 là demo trực tiếp."*

### Slide 02: Tổng quan nội dung thuyết trình
- **Tiêu đề Slide:** **NỘI DUNG TRÌNH BÀY BẢO VỆ BÀI TẬP LỚN**
- **Bố cục:** 5 thẻ đánh số ngang + 1 thanh chuyển tiếp nổi bật cho Phần 6.
- **Nội dung đặt lên Slide:**
  1. **Phân tích đề tài:** Giới thiệu, bối cảnh, mục tiêu, phạm vi trong/ngoài, 8 phân hệ, phân quyền & logic lõi.
  2. **Usecase Diagram:** 7 tác nhân người dùng + cổng SePay, sơ đồ tổng quát, sơ đồ chi tiết & đặc tả trọng tâm.
  3. **Activity Diagram:** Ăn tại quán (`DINE_IN`), mang về trả trước VietQR/SePay, duyệt 2 cấp, kho FEFO & HR.
  4. **Cơ sở dữ liệu:** Kiến trúc 52 bảng PostgreSQL (`554` cột, `9` phân hệ), sơ đồ ERD & bảo toàn dữ liệu.
  5. **Kiểm thử:** Kiểm thử 3 tầng trên PostgreSQL thật (`savoris_test`): `222/223` BE, `159/159` FE (`0` lỗi) & 12 TC.
  - **→ 6. Demo sản phẩm thực tế:** Trình diễn luồng vận hành trực tiếp sau Slide 25.
- **Lời nói gợi ý:** *"Bài trình bày bám sát đúng 6 yêu cầu bảo vệ của thầy/cô: 5 phần đầu đi sâu vào phân tích nghiệp vụ, thiết kế UML, cơ sở dữ liệu và kết quả kiểm thử thực tế; ngay sau đó nhóm sẽ demo trực tiếp sản phẩm đang chạy."*

---

## PHẦN 1: PHÂN TÍCH ĐỀ TÀI & NGHIỆP VỤ HỆ THỐNG (SLIDE 03 – SLIDE 10)

### A. Điểm cốt lõi trong Logic Nghiệp vụ Hiện hành (Đã đồng bộ 100% mã nguồn)
1. **Định vị hệ thống:** **SAVORIS** vận hành hợp nhất cho chuỗi nhà hàng 4 cơ sở (`CN01 Hoàn Kiếm`, `CN02 Cầu Giấy`, `CN03 Tây Hồ`, `CN04 Long Biên`), kết nối trực tiếp Website khách hàng, POS tại quầy, màn hình KDS chung Bếp & Quầy Bar, Kho lô hạn `FEFO`, Nhân sự `HR` và Quản trị chuỗi.
2. **Tinh gọn tốc độ vận hành thực tế nhưng giữ trọn vẹn kiểm soát chống thất thoát:**
   - **Đặt mang về trực tuyến (`WEB_TAKEAWAY`) trả trước VietQR 100%:** Chỉ mở cho cơ sở đã cấu hình tài khoản nhận chuyển khoản (`transferAvailable = true`) và bếp chưa quá tải (`< 100%`). Đơn mới nằm ở `AWAITING_PAYMENT / PENDING` (chưa đẩy xuống bếp để chặn đơn ảo); ngay khi **SePay Webhook** tự gạch nợ (hoặc Thu ngân đối soát xác nhận đã nhận CK), hệ thống tự đẩy đơn thẳng vào **`OPEN / PREPARING`** xuống KDS (nếu đơn toàn món lấy sẵn thì nhảy thẳng sang **`READY_FOR_PICKUP`** và bắn Web Push ngay).
   - **Màn hình KDS chung Bếp (`KITCHEN`) & Quầy Bar (`BAR`) 1 chạm `Ra món`:** Cả món ăn lẫn đồ uống/pha chế đều định tuyến qua KDS (hệ thống tự nhận diện trạm `BAR` cho danh mục đồ uống/pha chế). Nhân viên KDS bấm **1 nút `Ra món`** (`PENDING/COOKING → READY`) bằng khóa nguyên tử CAS: tự động trừ nguyên liệu theo lô **`FEFO` (`expiry_date ASC`)**, đóng băng `unit_cost_snapshot`, nổ chuông POS; nếu là món cuối của đơn mang về thì **tự động chuyển đơn sang `READY_FOR_PICKUP`** và bắn Web Push mời khách nhận món (không cần bấm tay Đóng gói / Sẵn sàng).
   - **Hoàn tất đơn `DINE_IN` & Hủy món/đơn linh hoạt trước thanh toán:** Trên đơn chưa thanh toán, món chưa phục vụ (`!= SERVED`) có thể được Thu ngân hủy trực tiếp tại quầy (tự động hoàn trả nguyên liệu về kho nếu món đã trừ kho, tính lại hóa đơn và ghi `audit_logs`). Khi đơn tại bàn đã thu tiền (`PAID`) và KDS đã ra hết món (`READY`), Thu ngân bấm **`Hoàn tất đơn, trả bàn`** — hệ thống tự chốt các món `READY → SERVED`, đóng `DiningSession` và chuyển bàn sang `CLEANING` → bấm **`Đã dọn (Trống)`** để đón khách mới.
   - **Phê duyệt 2 cấp & Tách nhiệm vụ (`ApprovalPolicy`, 3 Transactions):** Các thao tác nhạy cảm về tiền và kiểm soát chéo gồm **Giảm giá thủ công vượt ngưỡng `> 10%` (`DISCOUNT`, khóa thu tiền chờ duyệt)**, **Hoàn tiền hóa đơn đã `PAID` (`REFUND` một phần/toàn phần)** và **Yêu cầu duyệt hủy món (`VOID_ITEM`)** bắt buộc do `BRANCH_MANAGER` phê duyệt, cấm tuyệt đối tự duyệt (`requestedBy ≠ decidedBy`).

---

### B. Nội dung chi tiết từng trang Slide (Phần 1)

#### Slide 03: Giới thiệu đề tài
- **Tiêu đề Slide:** **GIỚI THIỆU ĐỀ TÀI — CHUỖI NHÀ HÀNG SAVORIS**
- **Bố cục:** Trái: Định vị & 4 cơ sở mẫu · Phải: 3 Lớp giá trị khép kín & 3 Giá trị cốt lõi.
- **Nội dung đặt lên Slide:**
  - **Tổng quan:** SAVORIS là nền tảng quản lý chuỗi nhà hàng đa chi nhánh hợp nhất trên web (dữ liệu mẫu 4 cơ sở `CN01–CN04`: Hoàn Kiếm, Cầu Giấy, Tây Hồ, Long Biên).
  - **Kết nối khép kín 3 lớp:**
    1. **Kênh Khách hàng:** Xem thực đơn theo giá & tồn kho từng cơ sở, đặt bàn trực tuyến, đặt mang về trả trước VietQR/SePay, hội viên & hỗ trợ.
    2. **Vận hành Cơ sở (`BRANCH`):** Sơ đồ bàn, Waitlist, POS, KDS Bếp & Bar 1 chạm `Ra món`, thu ngân & ca két, kho FEFO, chấm công HR.
    3. **Quản trị Chuỗi (`GLOBAL`):** Thực đơn gốc & công thức, khuyến mãi, báo cáo lãi gộp, mở khóa kỳ công & kiểm toán bất biến.
  - **3 Giá trị cốt lõi:** Phân quyền Authoritative tại Backend · Đồng bộ realtime **SSE & Web Push** sau commit · **Snapshot giao dịch, Kho FEFO & Duyệt 2 cấp** chống thất thoát.
- **Lời nói gợi ý:** *"Mở đầu Phần 1, nhóm xin giới thiệu đề tài SAVORIS — hệ thống quản lý chuỗi nhà hàng đa chi nhánh hợp nhất, kết nối liền mạch từ trải nghiệm đặt bàn, đặt mang về VietQR trên website đến quầy POS, màn hình KDS Bếp/Bar, kho FEFO, nhân sự HR và quản trị toàn chuỗi."*

#### Slide 04: Bối cảnh & 5 Bài toán thực tế
- **Tiêu đề Slide:** **BỐI CẢNH & 5 BÀI TOÁN THỰC TẾ CẦN GIẢI QUYẾT**
- **Bố cục:** 5 thẻ ngang nêu rõ Vấn đề thực tế → Cơ chế giải quyết của SAVORIS.
- **Nội dung đặt lên Slide:**
  1. **Rò rỉ quyền hạn & thất thoát tài chính:** Thu ngân tự giảm giá sâu hoặc tự hoàn tiền hóa đơn đã thu không có kiểm soát chéo; nhân viên chi nhánh A truy cập dữ liệu chi nhánh B → *RBAC 40 quyền + `BranchAccessGuard` + Duyệt 2 cấp (`>10%`, `REFUND`, `VOID_ITEM`) cấm tự duyệt + Audit bất biến*.
  2. **Đơn ảo online & đứt gãy Quầy – Bếp/Bar:** Khách đặt mang về online bom hàng; bếp quá tải giờ cao điểm vẫn nhận đơn; hết nguyên liệu nhưng khách vẫn đặt nhầm → *Mang về Web bắt buộc trả trước VietQR/SePay + Khóa tự động khi tải bếp `100%` + SSE khóa món tức thì*.
  3. **Hỏng nguyên liệu & sai lệch giá vốn:** Không xuất theo hạn dùng (FEFO); giá nhập biến động làm sai lệch lãi gộp → *Nhập kho giá bình quân gia quyền + Xuất lô FEFO (hết hạn sớm trước) + Snapshot COGS*.
  4. **Rủi ro giao dịch tài chính & dữ liệu cũ:** Bấm đúp thu tiền 2 lần, webhook ngân hàng gửi lại, mở nhiều ca két; sửa giá món hoặc tăng lương làm sai hóa đơn/bảng công cũ → *`Idempotency-Key` + `sepay_webhook_events` + Khóa 1 ca mở/thu ngân + Snapshot giá & lương*.
  5. **Chồng chéo tài khoản máy trạm & nhân sự HR:** Nhiều người dùng chung máy POS/KDS hoặc nhân viên thời vụ không có tài khoản quản trị → *Tách hoàn toàn bảng `staffs` (máy trạm) và `hr_employees` (hồ sơ HR) + Cổng `/nhan-vien`*.
- **Lời nói gợi ý:** *"Trong thực tế vận hành chuỗi nhà hàng, các công cụ rời rạc dễ dẫn tới 5 rủi ro lớn từ gian lận giảm giá/hoàn tiền, đơn mang về ảo cho tới lệch giá vốn kho. Mọi chốt chặn kiến trúc của SAVORIS đều được thiết kế để giải quyết trực diện 5 bài toán này."*

#### Slide 05: Mục tiêu, Phạm vi triển khai & Giới hạn đề tài
- **Tiêu đề Slide:** **MỤC TIÊU, PHẠM VI TRIỂN KHAI & GIỚI HẠN ĐỀ TÀI**
- **Bố cục:** Hàng trên: 4 Mục tiêu cốt lõi · Hàng dưới chia 2 cột đối xứng (`IN SCOPE` bên trái · `OUT OF SCOPE` bên phải).
- **Nội dung đặt lên Slide:**
  - **4 Mục tiêu cốt lõi:** (1) Hợp nhất toàn chuỗi trên 1 nền tảng · (2) Đồng bộ realtime Khách – POS – Bếp/Bar – SePay · (3) Chống thất thoát bằng RBAC, duyệt 2 cấp & kho FEFO · (4) Minh bạch tài chính & lương bằng `BigDecimal` và snapshot.
  - **Trong phạm vi triển khai (`IN SCOPE` — Đã hoàn thiện):**
    - **Khách hàng:** Web 4 chi nhánh, thực đơn giá & tồn kho cơ sở, đặt bàn theo sức chứa slot, đặt mang về trả trước VietQR/SePay, theo dõi tiến độ 5 bước + Web Push, hội viên 4 hạng, đánh giá món & phiếu hỗ trợ (`support_tickets`).
    - **Cơ sở (`BRANCH`):** Sơ đồ bàn (chuyển khu vực, nhận khách 1 chạm), Waitlist, POS (`DINE_IN`/`TAKEAWAY`, hủy món chưa phục vụ tự hoàn kho), KDS chung Bếp & Bar 1 chạm `Ra món`, thu ngân (ca két, Split Tender, in hóa đơn `window.print()`), duyệt 2 cấp, kho FEFO & PO NCC, chấm công HR & cổng `/nhan-vien`.
    - **Chuỗi (`GLOBAL`):** Thực đơn gốc (tự gán trạm `BAR` đồ uống, ảnh `≤ 5 MB`), khuyến mãi, kiểm duyệt đánh giá, báo cáo doanh thu – COGS – lãi gộp (Excel/CSV), mở khóa kỳ công, cấu hình VAT/Phí DV/VietQR & Audit Log.
  - **Giới hạn ngoài phạm vi (`OUT OF SCOPE`):**
    - *Giới hạn mô hình nghiệp vụ:* Đội ngũ shipper giao hàng riêng của chuỗi (tập trung `DINE_IN` và nhận tại quầy / bàn giao shipper khách gọi ở `TAKEAWAY`), gọi món QR tại bàn, tùy biến topping/combo phức tạp, điều chuyển kho liên chi nhánh.
    - *Tích hợp phần cứng / dịch vụ ngoài:* Driver máy in nhiệt ESC/POS trực tiếp từ Backend (hiện in qua hộp thoại trình duyệt `@media print`), cổng SMS/Zalo OTP & thu cọc đặt bàn online, quy đổi đa đơn vị tính kho (thùng↔kg) & chi phí cố định mặt bằng, kết nối LLM ngoài.
- **Lời nói gợi ý:** *"Slide 5 xác lập rõ 4 mục tiêu trọng tâm cùng ranh giới trong và ngoài phạm vi đồ án, giúp hệ thống hoàn thiện sâu trọn vẹn chuỗi nghiệp vụ lõi và định hình rõ lộ trình tích hợp mở rộng."*

#### Slide 06: Toàn cảnh 8 Phân hệ Nghiệp vụ SAVORIS
- **Tiêu đề Slide:** **TOÀN CẢNH 8 PHÂN HỆ NGHIỆP VỤ & MỐI LIÊN KẾT**
- **Bố cục:** 8 thẻ đánh số chia 2 hàng + thanh luồng liên thông ở đáy.
- **Nội dung đặt lên Slide:**
  1. **Website & Đặt bàn / Waitlist:** Thực đơn giá & tồn kho theo CN; đặt bàn khóa dòng chống trùng chỗ; hàng chờ Waitlist tự hết hạn sau 240 phút.
  2. **Đặt mang về trả trước & SePay:** Bắt buộc VietQR trả trước trên Web (tự khóa nếu CN chưa cài TK nhận); SePay tự gạch nợ đẩy KDS; xong món tự báo `Sẵn sàng` + Web Push.
  3. **POS & Sơ đồ bàn (`DINE_IN`):** Nhận khách 1 chạm, mở `DiningSession`, gọi món + cảnh báo dị ứng, hủy nhanh món chưa phục vụ (tự hoàn kho), đổi/gộp bàn & tách hóa đơn.
  4. **Màn hình Bếp & Bar (`KDS`):** Hàng đợi chung lọc `Tất cả / Bếp (KITCHEN) / Bar (BAR)`; bấm 1 chạm **`Ra món`** (CAS trừ kho FEFO & lưu giá vốn); báo sự cố tự khóa món.
  5. **Thu ngân, Ca két & Duyệt 2 cấp:** Bắt buộc mở ca mới tạo đơn/thu tiền; Tiền mặt/Thẻ/VietQR/Split Tender; in hóa đơn; duyệt 2 cấp (`DISCOUNT >10%`, `REFUND`, `VOID_ITEM`).
  6. **Kho FEFO & Công nợ NCC:** Nhập hàng PO nhận từng phần hoặc nhập trực tiếp 1 bước; giá vốn bình quân gia quyền; xuất lô FEFO; kiểm kho & báo hủy `WASTE`.
  7. **Nhân sự, Chấm công & `/nhan-vien`:** Hồ sơ `PER_SHIFT`/`HOURLY`; ca mẫu; điểm danh snapshot đơn giá; chốt/mở khóa kỳ công; cổng nhân viên tự xem công & thu nhập.
  8. **CRM, CSKH, Báo cáo & Audit:** 4 hạng hội viên tích/tiêu điểm; khuyến mãi; đánh giá món *Đã dùng bữa*; ticket hỗ trợ; báo cáo lãi gộp & nhật ký bất biến.
- **Lời nói gợi ý:** *"Tám phân hệ của SAVORIS vận hành liên thông khép kín: đơn từ Web đã xác nhận VietQR và đơn từ POS cùng đổ về KDS hai trạm Bếp – Bar, thao tác Ra món trên KDS tự động trừ lô kho FEFO và đẩy thông báo ngược lại POS/Web Push, cuối cùng hội tụ về Báo cáo Lãi gộp và Audit Log."*

#### Slide 07: Các đối tượng sử dụng Trang web & Hệ thống SAVORIS
- **Tiêu đề Slide:** **CÁC ĐỐI TƯỢNG SỬ DỤNG TRANG WEB & HỆ THỐNG SAVORIS**
- **Bố cục:** Trái: Nhóm 1 (3 đối tượng Trang Web & Cổng Tự phục vụ) · Phải: Nhóm 2 (4 vai trò Vận hành & Quản trị Hệ thống) · Đáy: Thanh cách ly bảo mật 3 miền JWT.
- **Nội dung đặt lên Slide:**
  - **Nhóm 1 — Trang Web Khách hàng & Cổng Tự phục vụ (3 đối tượng):**
    1. **Khách vãng lai (`GUEST` — `/`, `/thuc-don`, `/dat-ban`, `/mang-ve`, `/ho-tro`):** Không cần đăng nhập. Xem 4 chi nhánh, thực đơn theo giá & tồn kho cơ sở; đặt bàn trực tuyến; đặt mang về trả trước VietQR & theo dõi tiến độ 5 bước qua `publicToken`; gửi phiếu hỗ trợ KH.
    2. **Khách hàng Hội viên (`CUSTOMER` — `/tai-khoan`):** Đăng ký/đăng nhập bằng SĐT (`CUSTOMER_ACCESS`). Đủ quyền khách vãng lai, cộng thêm: tự điền hồ sơ đặt đơn, tích điểm & thăng 4 hạng (`BRONZE → PLATINUM`), đổi điểm giảm giá (`1 điểm = 1.000đ`), xem lịch sử đơn/đặt bàn & đánh giá món (*Đã dùng bữa*).
    3. **Nhân sự Nhà hàng (`EMPLOYEE` — Cổng `/nhan-vien`):** Nhân viên làm việc thực tế tại cơ sở (phục vụ, phụ bếp, pha chế, tạp vụ...). Đăng nhập bằng Mã NV hoặc SĐT (`EMPLOYEE_ACCESS`) để tự xem bảng chấm công, số ca/giờ làm, tăng ca & thu nhập dự kiến theo tháng (tự khóa ngay khi nghỉ việc).
  - **Nhóm 2 — Vận hành & Quản trị Hệ thống (`/nha-hang/dang-nhap` → `/admin/*`, 4 đối tượng):**
    4. **Chủ chuỗi (`OWNER` — Toàn chuỗi `GLOBAL` · 23 quyền):** Quản lý chi nhánh, thực đơn gốc & giá chuẩn, khuyến mãi, kiểm duyệt đánh giá, tài khoản chuỗi, cài đặt VAT/Phí DV/VietQR, quản lý hồ sơ HR chuỗi & mở khóa kỳ công, xem báo cáo lãi gộp & Audit Log. *(Chỉ giám sát, không trực tiếp bán/thu tiền).*
    5. **Quản lý cơ sở (`BRANCH_MANAGER` — 1 Chi nhánh · 27 quyền):** Điều hành cơ sở: thiết kế sơ đồ bàn, phê duyệt 2 cấp (giảm giá >10%, hoàn tiền, yêu cầu hủy món), kho FEFO & nhập hàng NCC, quản lý nhân sự HR & chấm công, lịch mở cửa, bật/tắt món & tạo tài khoản POS/KDS tại CN.
    6. **Thu ngân & Quầy POS (`CASHIER` — 1 Chi nhánh · 19 quyền):** Mở/chốt ca két, đón khách, đặt bàn & `Waitlist`, xếp bàn, mở đơn `DINE_IN`/`TAKEAWAY`, hủy món chưa phục vụ (chưa thu tiền), xác nhận CK & bàn giao đơn mang về, thu tiền (Tiền mặt/Thẻ/VietQR/Split Tender), in hóa đơn & xử lý hỗ trợ KH.
    7. **Nhân viên Bếp & Bar (`KITCHEN` — 1 Chi nhánh · 4 quyền):** Dùng màn hình KDS (`/admin/kitchen`) lọc trạm **Bếp (`KITCHEN`)** & **Quầy Bar (`BAR`)**: bấm **`Ra món`** 1 chạm (trừ kho FEFO, tự báo sẵn sàng đơn mang về), báo sự cố nguyên liệu & bật/tắt hết món. *(Ẩn hoàn toàn giá bán & doanh thu).*
  - **Cách ly bảo mật:** 3 miền JWT RS256 độc lập (`CUSTOMER`, `EMPLOYEE`, `STAFF`) + Token bí mật cho `GUEST`, chặn tuyệt đối truy cập chéo.
- **Lời nói gợi ý:** *"Slide 7 làm rõ 7 đối tượng người dùng của hệ thống: 3 đối tượng phía ngoài trang web và cổng tự phục vụ, cùng 4 vai trò nội bộ vận hành theo phạm vi toàn chuỗi hoặc từng chi nhánh, được cô lập hoàn toàn trên 3 miền JWT RS256 riêng biệt."*

#### Slide 08: Ma trận Phân quyền (`40 Permission × 4 Role`) & Bảo mật Authoritative
- **Tiêu đề Slide:** **MA TRẬN PHÂN QUYỀN (40 PERMISSION × 4 ROLE) & BẢO MẬT**
- **Bố cục:** Trái (65%): Bảng Ma trận 40 quyền × 4 vai trò · Phải (35%): 4 Chốt chặn bảo mật Backend.
- **Nội dung đặt lên Slide:** *(Bảng ma trận 40 quyền × 4 vai trò `OWNER`, `BRANCH_MANAGER`, `CASHIER`, `KITCHEN` + 4 Chốt chặn Backend: Backend Authoritative `RolePermissions` + `BranchAccessGuard`, Không nâng quyền chéo CN `staff_role_assignments`, Separation of Duties cho `DISCOUNT >10%` / `REFUND` / `VOID_ITEM`, Idempotency & Audit bất biến).*
- **Lời nói gợi ý:** *"Mọi quyền hạn trong bảng đều được Backend kiểm tra bắt buộc trên từng API và từng chi nhánh qua `BranchAccessGuard`. Frontend chỉ dùng danh sách quyền để ẩn hiện giao diện, nên dù sửa mã trình duyệt vẫn bị Backend chặn `403`."*

#### Slide 09: Kiến trúc Hệ thống 4 tầng & Công nghệ sử dụng
- **Tiêu đề Slide:** **KIẾN TRÚC HỆ THỐNG 4 TẦNG & CÔNG NGHỆ SỬ DỤNG**
- **Bố cục:** Trái (60%): Sơ đồ vector 4 tầng · Phải (40%): Bảng Tech Stack.
- **Sơ đồ đặt lên Slide:**

```mermaid
flowchart TB
    FE["Tầng 1 — Giao diện SPA (React 19.2 · TypeScript 6.0 · Vite 8.3)\nWebsite Khách | /tai-khoan | /nhan-vien | 20+ màn hình /admin/*"]
    SEC["Tầng 2 — Bảo mật & Đồng bộ Realtime (Spring Security + SSE)\nJWT RS256 3 miền | BranchAccessGuard | PasswordChangeGate\n3 Kênh SSE (LiveEntityListener sau commit) + BroadcastChannel + Web Push"]
    BE["Tầng 3 — Nghiệp vụ Backend (Spring Boot 4.1.1 · Java 17)\n35 REST Controllers | 36 Services (BigDecimal, Snapshot, FEFO)\n3 Background Jobs: ReservationExpiry, TakeawayExpiry, DataHousekeeping"]
    DB[("Tầng 4 — PostgreSQL 16 (Flyway)\n52 Bảng · 554 Cột · Hibernate validate")]
    EXT["Tích hợp ngoài\nSePay Webhook (VietQR) | Cloudinary / StoredImages"]

    FE --> SEC --> BE --> DB
    BE <--> EXT
    SEC -.->|"Đẩy live sau commit"| FE
```

- **Lời nói gợi ý:** *"Hệ thống chia thành 4 tầng tách biệt. Điểm kỹ thuật quan trọng là mọi sự kiện SSE chỉ được phát sau khi transaction CSDL commit thành công qua `LiveEntityListener`, đảm bảo KDS và POS không bao giờ hiển thị dữ liệu của giao dịch bị rollback."*

#### Slide 10: Các Logic & Công thức Nghiệp vụ cốt lõi
- **Tiêu đề Slide:** **CÁC LOGIC & CÔNG THỨC NGHIỆP VỤ CỐT LÕI**
- **Bố cục:** 5 khối logic ngắn gọn kèm công thức và ngưỡng cụ thể.
- **Nội dung đặt lên Slide:**
  1. **Tính tiền 9 bước (`BigDecimal`, `HALF_UP`):** Tra giá chi nhánh -> trừ mã KM -> trừ điểm (`1 điểm = 1.000đ`) -> giảm thủ công (`≤ 10%` áp thẳng, `> 10%` chờ Quản lý duyệt) -> cộng Phí dịch vụ *(chỉ `DINE_IN`)* -> cộng VAT (`8%`) = `TotalAmount`.
  2. **Hội viên 4 hạng (`LoyaltyTier`):** `10.000đ = 1 điểm` × hệ số hạng: `BRONZE` (`0đ`, `×1.00`), `SILVER` (`>= 1tr`, `×1.10`), `GOLD` (`>= 5tr`, `×1.25`), `PLATINUM` (`>= 10tr`, `×1.50`).
  3. **Điều tiết tải bếp (`kitchen_capacity = 40`):** `NORMAL (<70%)` · `BUSY (70–99%)` tăng phút chờ ASAP · `OVERLOADED (>=100%)` khóa đặt mang về (`409 BRANCH_BUSY`) bảo vệ khách tại bàn.
  4. **Kho FEFO, Giá vốn BQ & Lợi nhuận gộp:** Đồ lấy sẵn trừ FEFO ngay khi đặt; món Bếp/Bar trừ FEFO đúng 1 lần khi KDS bấm `Ra món` (`expiry_date ASC`), lưu `unit_cost_snapshot`, tính:
     $$\text{Lợi nhuận gộp} = \text{Doanh thu thuần} - \text{COGS} - \text{Chi phí hao hụt (WASTE)}$$
  5. **3 Job nền tự động:** `ReservationExpiryJob` (`60s`: hết hạn đặt bàn & waitlist `240p`) · `TakeawayExpiryJob` (`60s`: hủy đơn web quá `30p` chưa chuyển khoản) · `DataHousekeepingJob` (`6h`: dọn token/idempotency/push dư thừa, giữ nguyên `audit_logs`).
- **Lời nói gợi ý:** *"Toàn bộ tiền tệ, điểm thưởng và giá vốn đều được tính bằng `BigDecimal` tại Backend và đóng băng snapshot. Ba tiến trình nền chạy định kỳ giúp tự động giải phóng bàn giữ quá hạn, hủy đơn online treo quá 30 phút và dọn sạch dữ liệu tạm."*

---

## PHẦN 2: USECASE DIAGRAM (SLIDE 11 – SLIDE 14)

#### Slide 11: Sơ đồ Use Case Tổng quát
- **Tiêu đề Slide:** **SƠ ĐỒ USE CASE TỔNG QUÁT HỆ THỐNG SAVORIS**
- **Nội dung:** **7 tác nhân người dùng** (`GUEST`, `CUSTOMER`, `EMPLOYEE`, `KITCHEN`, `CASHIER`, `BRANCH_MANAGER`, `OWNER`) + **1 tác nhân hệ thống ngoài** (`«system» Cổng SePay / VietQR`) tương tác với hệ thống SAVORIS. *(Lưu ý học thuật: Máy in hóa đơn không phải là Actor độc lập vì hệ thống xuất bản in HTML/CSS qua hộp thoại `window.print()` của trình duyệt do Thu ngân kích hoạt, không giao tiếp hai chiều qua giao thức riêng với Backend).*

```mermaid
flowchart LR
    Sepay(["«system» SePay / VietQR"])
    Guest(["GUEST"])
    Customer(["CUSTOMER"])
    EmpHR(["EMPLOYEE"])
    Kitchen(["KITCHEN"])
    Cashier(["CASHIER"])
    Manager(["BRANCH_MANAGER"])
    Owner(["OWNER"])

    subgraph SAVORIS["Hệ thống Quản lý Chuỗi Nhà hàng SAVORIS"]
        UC1["1. Đặt mang về Online trả trước VietQR"]
        UC2["2. Xem Thực đơn cơ sở & Đặt bàn Online"]
        UC3["3. Gửi & Theo dõi Phiếu hỗ trợ KH"]
        UC4["4. Hội viên 4 hạng, Điểm & Đánh giá món"]
        UC5["5. Tự xem Bảng công & Lương (/nhan-vien)"]
        UC6["6. KDS Bếp/Bar 1 chạm Ra món & Báo hết món"]
        UC7["7. Bán hàng POS, Ca két & Thu tiền Split"]
        UC8["8. Điều phối Đặt bàn, Waitlist, Bàn & CSKH"]
        UC9["9. Thiết kế Bàn, Duyệt 2 cấp & Kho FEFO/PO"]
        UC10["10. Quản lý HR, Chấm công, Báo cáo & Audit"]
        UC11["11. Quản trị Chuỗi, Menu gốc, KM & VAT/VietQR"]
    end

    Sepay --- UC1
    Guest --- UC1 & UC2 & UC3
    Customer -->|Kế thừa| Guest
    Customer --- UC4
    EmpHR --- UC5
    Kitchen --- UC6
    Cashier --- UC7 & UC8
    Manager --- UC8 & UC9 & UC10
    Owner --- UC10 & UC11
```

#### Slide 12: Use Case Chi tiết 1 — Khách hàng & Vận hành Quầy/Bếp
- **Tiêu đề Slide:** **USE CASE CHI TIẾT: KHÁCH HÀNG & VẬN HÀNH QUẦY – BẾP**
- **Nội dung:**
  - **`UC-1` (Khách hàng & Hội viên):** Đặt bàn `<<include>>` khóa dòng kiểm tra sức chứa; Đặt mang về online `<<include>>` kiểm tra tải bếp (`<100%`) + cấu hình VietQR chi nhánh & trả trước VietQR/SePay, `<<extend>>` áp mã KM / đổi điểm hội viên; Đánh giá món `<<include>>` kiểm tra đơn `COMPLETED` gắn nhãn *Đã dùng bữa*.
  - **`UC-2` (Thu ngân POS & KDS Bếp/Bar):** Mở đơn & Thu tiền `<<include>>` mở ca két; KDS lọc trạm Bếp/Bar bấm **`Ra món`** `<<include>>` trừ lô kho `FEFO` & tự động chuyển đơn mang về sang `READY_FOR_PICKUP`; `<<extend>>` hủy trực tiếp món chưa phục vụ (tự hoàn kho), hoặc xin duyệt giảm giá `>10%` / hoàn tiền / `VOID_ITEM`.

#### Slide 13: Use Case Chi tiết 2 — Quản lý Cơ sở, HR & Quản trị Chuỗi
- **Tiêu đề Slide:** **USE CASE CHI TIẾT: QUẢN LÝ CƠ SỞ, HR & QUẢN TRỊ CHUỖI**
- **Nội dung:**
  - **`UC-3` (Quản lý cơ sở & Nhân viên HR):** Thiết kế sơ đồ bàn & chuyển khu vực, cấp tài khoản POS/KDS (`<<include>>` `PasswordChangeGate`), phê duyệt 2 cấp (`<<include>>` cấm tự duyệt & 3 Transaction), kho FEFO/PO/WASTE, chấm công snapshot & chốt kỳ công (`<<extend>>` `OWNER` mở khóa kỳ công có lý do); `EMPLOYEE` tra cứu `/nhan-vien` (`<<include>>` kiểm tra `ACTIVE`).
  - **`UC-4` (Quản trị chuỗi `OWNER`):** Quản trị 4 chi nhánh, cấu hình VAT 8%/Phí DV/VietQR (`<<include>>` `@authz.global`), thực đơn gốc – nguyên liệu – công thức `Recipe`, mã KM, kiểm duyệt đánh giá, quản lý tài khoản đa phạm vi, quản lý hồ sơ HR chuỗi & mở khóa kỳ công, báo cáo Lãi gộp (`COGS` trừ `WASTE`) & tra cứu `audit_logs` bất biến.

#### Slide 14: Bảng Đặc tả 5 Use Case Trọng tâm

| Use Case | Actor | Tiền điều kiện | Luồng sự kiện chính | Ngoại lệ & Hậu điều kiện |
|---|---|---|---|---|
| **1. Đặt bàn Online** | `GUEST` / `CUSTOMER` | CN `ACTIVE`, bật đặt bàn online | Chọn CN, ngày, giờ, số khách -> Khóa dòng CN kiểm tra lịch mở cửa & sức chứa -> Lưu `PENDING` + SSE về quầy. | Ngoài giờ/ngày nghỉ hoặc kín chỗ -> `409`; quá hạn -> Job chuyển `EXPIRED`. |
| **2. POS & KDS 1 chạm** | `CASHIER` + `KITCHEN` | Đã mở `cash_sessions`; quyền `KITCHEN_WORK` | POS gửi món (đồ sẵn trừ FEFO ra `READY`; món ăn/pha chế vào `KITCHEN`/`BAR` `PENDING`) -> KDS bấm **`Ra món`** (CAS `→ READY` + trừ lô FEFO) -> Thu tiền & Hoàn tất đơn (tự chốt `READY → SERVED`). | Chưa mở ca -> chặn; hủy món chưa phục vụ (chưa trả tiền) -> hủy trực tiếp & hoàn kho; `OUT_OF_STOCK` -> tắt bán món CN. |
| **3. Mang về Web & SePay** | `GUEST` / `CUSTOMER`, `SePay`, `CASHIER` | CN `ACTIVE`, bật takeaway & đã cài VietQR, bếp `< 100%` | Gọi `estimate` -> Tạo đơn trả trước `BANK_TRANSFER` (`AWAITING_PAYMENT`) -> SePay tự gạch nợ (hoặc Thu ngân xác nhận CK) đẩy thẳng `PREPARING` xuống KDS -> Ra đủ món tự nhảy `READY_FOR_PICKUP` + Web Push -> Quầy bàn giao `COMPLETED`. | CN chưa cài VietQR hoặc bếp `100%` -> khóa nhận đơn; quá `30p` chưa trả -> hủy + hoàn điểm/KM; tiền về muộn sau hủy -> gắn `refund_due_at`. |
| **4. Phê duyệt 2 cấp** | `CASHIER` (tạo), `BRANCH_MANAGER` (duyệt) | Yêu cầu `DISCOUNT > 10%` / `REFUND` / `VOID_ITEM` ở `PENDING` | Thu ngân gửi yêu cầu kèm lý do -> Quản lý duyệt/từ chối -> Chạy 3 Transaction chuyển `APPROVED -> EXECUTED` (áp giảm giá / hoàn tiền trừ két / hủy & hoàn kho). | Chặn tự duyệt (`403`); đang chờ duyệt giảm `>10%` -> khóa nút thu tiền; từ chối -> khôi phục trạng thái cũ & ghi `audit_logs`. |
| **5. Chấm công & Cổng HR** | `BRANCH_MANAGER`, `OWNER`, `EMPLOYEE` | Đã có `hr_employees` & ca mẫu `hr_work_shifts` | Quản lý chấm công lưu snapshot ca & đơn giá -> Cuối tháng chốt `LOCKED` -> Nhân viên xem công tại `/nhan-vien`. | Kỳ công `LOCKED` -> chỉ `OWNER` mở khóa kèm lý do; nhân viên `TERMINATED` -> tự khóa cổng ngay lập tức. |

---

## PHẦN 3: ACTIVITY DIAGRAM (SLIDE 15 – SLIDE 18)

#### Slide 15: AD-1 — Đặt bàn, Waitlist & Ăn tại quán (`DINE_IN`)
- **Tiêu đề Slide:** **ACTIVITY DIAGRAM 1: ĐẶT BÀN, WAITLIST & ĂN TẠI QUÁN (`DINE_IN`)**
- **Luồng chính:** Mở ca thu ngân -> Đặt bàn / Waitlist / Nhận khách 1 chạm vào bàn `AVAILABLE` -> Mở `DiningSession` (`OCCUPIED`) -> POS gửi đơn: đồ lấy sẵn trừ FEFO ra `READY` ngay, món ăn sang trạm `KITCHEN` và đồ uống pha chế sang trạm `BAR` trên KDS (`PENDING`) -> KDS bấm **1 chạm `Ra món` (`READY`)** bằng CAS (tự trừ lô FEFO + lưu `unit_cost_snapshot` + chuông SSE/BroadcastChannel sang POS; nếu khách hủy món chưa phục vụ trước khi trả tiền thì POS hủy trực tiếp & hoàn kho) -> Thu ngân tính tiền (`KM + Điểm + Phí DV + VAT 8%`, giảm `>10%` chờ Quản lý duyệt) & in hóa đơn -> Bấm `Hoàn tất đơn, trả bàn` (tự chốt `READY → SERVED`, bàn sang `CLEANING` -> bấm `Đã dọn` về `AVAILABLE`).

#### Slide 16: AD-2 — Đặt món Mang về Trực tuyến trả trước (`WEB_TAKEAWAY`) & SePay
- **Tiêu đề Slide:** **ACTIVITY DIAGRAM 2: ĐẶT MANG VỀ TRẢ TRƯỚC (`WEB_TAKEAWAY`) & SEPAY**
- **Luồng chính:** Kiểm tra cơ sở đã bật tài khoản chuyển khoản (`transferAvailable`) & tải bếp `< 100%` -> Tạo đơn trả trước `BANK_TRANSFER` (`Idempotency-Key`, `AWAITING_PAYMENT / PENDING`, cấp `publicToken`) -> Thanh toán VietQR trong `30p`: **SePay Webhook** kiểm tra `sepay_tx_id` chống replay (hoặc Thu ngân đối soát bấm *Xác nhận đã nhận chuyển khoản*) -> Tự gạch nợ `PAID` & đẩy thẳng đơn sang **`OPEN / PREPARING`** xuống KDS (nếu đơn toàn món lấy sẵn hoặc tổng `0 đ` sau đổi điểm/voucher thì tự nhảy thẳng `READY_FOR_PICKUP`) -> KDS Bếp/Bar bấm **`Ra món`** món cuối cùng -> Hệ thống **tự động chuyển `READY_FOR_PICKUP` + bắn Web Push** -> Khách/shipper tới quầy đọc mã nhận món -> Thu ngân bấm **Bàn giao (`COMPLETED` + tích điểm + xóa `push_subscriptions`)**.
- **Xử lý ngoại lệ tự động:** Quá `30p` chưa trả & chưa báo CK -> `TakeawayExpiryJob` tự hủy, hoàn điểm/KM; tiền chuyển về muộn sau khi hủy -> tự gắn cờ `refund_due_at` cảnh báo hoàn tiền trên Billing.

#### Slide 17: AD-3 — Phê duyệt 2 cấp & Tách nhiệm vụ (3 Transactions)
- **Tiêu đề Slide:** **ACTIVITY DIAGRAM 3: PHÊ DUYỆT 2 CẤP & TÁCH NHIỆM VỤ**
- **Luồng chính:** `CASHIER` gửi yêu cầu nhạy cảm kèm lý do bắt buộc (`DISCOUNT > 10%` khóa thu tiền, `REFUND` hóa đơn đã `PAID`, hoặc `VOID_ITEM` qua yêu cầu duyệt) -> `BRANCH_MANAGER` kiểm tra `ApprovalPolicy.canDecide()` (`requestedBy != decidedBy` & đúng `branchId`, tự duyệt chặn `403`) -> Chạy **3 Transaction tách biệt**: `Tx1` ghi quyết định (`APPROVED` / `REJECTED`), `Tx2` thực thi nghiệp vụ (áp giảm giá / trừ két hoàn tiền mặt hoặc chuyển trạng thái chờ hoàn ngân hàng & thu hồi điểm / hủy & hoàn kho), `Tx3` ghi kết quả `EXECUTED`/`FAILED` & `audit_logs`.

#### Slide 18: AD-4 — Kho FEFO – Giá vốn & Nhân sự Chấm công HR
- **Tiêu đề Slide:** **ACTIVITY DIAGRAM 4: KHO FEFO – GIÁ VỐN & CHẤM CÔNG HR**
- **2 Luồng song song:**
  1. *Kho FEFO → Giá vốn → Lãi gộp:* Nhập PO/trực tiếp -> Tạo lô `inventory_batches` & tính giá BQ gia quyền -> KDS Bếp/Bar bấm `Ra món` (hoặc xuất món sẵn) trừ lô `expiry_date ASC` (FEFO) & lưu `unit_cost_snapshot` -> Ghi nhận hao hụt `WASTE` -> Báo cáo Lãi gộp (`NetRevenue - COGS - WASTE`).
  2. *Nhân sự HR & Cổng nhân viên:* Tạo `hr_employees` & ca mẫu -> Kiểm tra kỳ công đang `OPEN` -> Chấm công lưu snapshot ca, đơn giá & OT -> Cuối tháng chốt `LOCKED` (chỉ `OWNER` mở khóa kèm lý do) -> Nhân viên xem công tại `/nhan-vien` (tự động khóa ngay khi `TERMINATED`).

---

## PHẦN 4: CƠ SỞ DỮ LIỆU (SLIDE 19 – SLIDE 21)

#### Slide 19: Kiến trúc CSDL PostgreSQL 16 & Danh mục 9 Phân hệ (`52 Bảng`)
- **Thông số tổng quan:** **52** Bảng nghiệp vụ · **554** Cột · **9** Phân hệ · Quản lý bằng **Flyway**, Hibernate chạy `ddl-auto: validate` và `open-in-view: false`.

| # | Phân hệ | Số bảng | Danh sách bảng |
|---|---|---:|---|
| 1 | Chi nhánh & Cấu hình | 6 | `branches`, `branch_opening_hours`, `branch_closures`, `settings`, `code_sequences`, `stored_images` |
| 2 | Tài khoản, RBAC & Kiểm toán | 8 | `staffs`, `roles`, `permissions`, `role_permissions`, `staff_role_assignments`, `refresh_tokens`, `audit_logs`, `idempotency_records` |
| 3 | Nhân sự & Chấm công HR | 4 | `hr_employees`, `hr_work_shifts`, `hr_attendance_records`, `hr_attendance_periods` |
| 4 | Bàn, Đặt bàn & Phiên ăn | 6 | `areas`, `dining_tables`, `reservations`, `reservation_status_history`, `reservation_waitlist`, `dining_sessions` |
| 5 | Thực đơn, Định lượng & Đánh giá | 5 | `menu_categories`, `menu_items`, `branch_menu_items`, `recipes`, `dish_reviews` |
| 6 | Đơn hàng, Bếp & Phê duyệt | 4 | `orders`, `order_items`, `push_subscriptions`, `approval_requests` |
| 7 | Thanh toán, Hoàn tiền & Ca két | 5 | `payments`, `payment_tenders`, `refunds`, `cash_sessions`, `sepay_webhook_events` |
| 8 | Khách hàng, KM & CSKH | 6 | `customers`, `point_transactions`, `promotions`, `promotion_branches`, `support_tickets`, `support_messages` |
| 9 | Kho (FEFO) & Nhập hàng NCC | 8 | `ingredients`, `branch_inventories`, `inventory_batches`, `stock_movements`, `suppliers`, `purchase_orders`, `purchase_order_items`, `supplier_payments` |

#### Slide 20: Sơ đồ ERD Cụm Vận hành, Đơn hàng & Thanh toán
- Trình bày sơ đồ Crow's Foot các thực thể `branches`, `areas`, `dining_tables`, `reservations`, `reservation_waitlist`, `dining_sessions`, `customers`, `promotions`, `menu_items`, `orders`, `order_items`, `approval_requests`, `cash_sessions`, `payments`, `payment_tenders`, `refunds`, `sepay_webhook_events` kèm quan hệ `1-1` / `1-N`.

#### Slide 21: Sơ đồ ERD Cụm Kho, HR, RBAC & 6 Điểm nhấn Kỹ thuật CSDL
- Trình bày sơ đồ các thực thể RBAC (`staffs`, `staff_role_assignments`, `roles`, `permissions`, `audit_logs`), HR (`hr_employees`, `hr_work_shifts`, `hr_attendance_records`, `hr_attendance_periods`), và Kho (`ingredients`, `recipes`, `branch_inventories`, `inventory_batches`, `suppliers`, `purchase_orders`, `purchase_order_items`, `supplier_payments`, `stock_movements`).
- **6 Điểm nhấn kỹ thuật:** (1) Snapshot & `NUMERIC` · (2) Partial unique index chống trùng ở tầng DB (`uq_cash_sessions_open_cashier`, `uq_orders_web_idempotency`, `1` phiên mở/bàn) · (3) Trigger `audit_logs_no_update` bất biến · (4) Tách `staffs` vs `hr_employees` · (5) Index truy vấn nóng & chỉ mục thời gian cho `DataHousekeepingJob` · (6) Quản lý lược đồ chặt bằng Flyway & `ddl-auto: validate`.

---

## PHẦN 5: KIỂM THỬ (SLIDE 22 – SLIDE 23)

#### Slide 22: Chiến lược Kiểm thử 3 tầng & Kết quả Tổng hợp (`381/385` ca đạt · `0` lỗi)
- **Môi trường kiểm thử thực tế:** Toàn bộ integration test Backend chạy trên **PostgreSQL 16 thật** ở schema cô lập `savoris_test` (Flyway dựng sạch lược đồ trước mỗi lượt test, không dùng mock H2).
- **Tổng hợp kết quả hiện tại (commit `21de9b4`):**
  - **Tổng số ca thiết kế:** **`385` ca** (`223` Backend + `159` Frontend + `3` E2E Playwright) → **Đã chạy `381` ca (`98,96%`) · Đạt `381/381` (`100%` trên số đã chạy, `0` lỗi) · Chưa chạy `4` ca (`1` tải cao + `3` E2E)**.
  - **Tầng 1 — Backend (`.\mvnw.cmd -B test`):** **54 file test / 223 test case → `222 PASS`, `0 FAIL`, `0 ERROR`, `1 SKIP` có chủ đích (`PeakLoadTest`)**.
  - **Tầng 2 — Frontend (`vitest` + `oxlint` + `tsc` + `vite build`):** **39 file test → `159/159 PASS`**, `oxlint` **0 lỗi**, `typecheck` **0 lỗi**, `vite build` **thành công**.
  - **Tầng 3 — E2E & Trực quan:** Bộ kịch bản Playwright (`e2e/admin-roles.spec.ts` — 3 kịch bản theo vai trò) & kiểm tra trực quan giao diện/bản in hóa đơn.
- **Số ca theo 7 nhóm phân hệ (`385` ca):** (1) Bảo mật, JWT & RBAC: **`87`** · (2) Website, Đặt bàn & Hội viên: **`76`** · (3) POS, Sơ đồ bàn & KDS Bếp/Bar: **`66`** · (4) Đặt mang về trả trước, SePay & SSE: **`48`** · (5) Thanh toán, Split & Duyệt 2 cấp: **`40`** · (6) Kho FEFO, NCC & Nhân sự HR: **`36`** · (7) Quản trị, Tải cao & E2E: **`32`** (`28` đạt + `4` chưa chạy).

#### Slide 23: Danh mục 12 Test Case Tiêu biểu

| Mã TC | Phân hệ | Kịch bản kiểm thử | Kết quả kỳ vọng & Thực tế |
|---|---|---|---|
| **TC-01** | JWT 3 miền | Dùng token `CUSTOMER` / `EMPLOYEE` gọi `/orders/manage` | Chặn `403 FORBIDDEN` (**Pass**) |
| **TC-02** | RBAC Scope | `CASHIER` CN01 thao tác đơn của CN02 | Chặn `403` qua `BranchAccessGuard` (**Pass**) |
| **TC-03** | RBAC KDS | `KITCHEN` lấy danh sách thực đơn chi nhánh | `200 OK`, toàn bộ trường giá bị xóa trắng (**Pass**) |
| **TC-04** | Mật khẩu | Tài khoản `mustChangePassword = true` gọi API nghiệp vụ | `PasswordChangeGate` chặn tới khi đổi MK mạnh (**Pass**) |
| **TC-05** | Đặt bàn | 2 request đồng thời đặt chỗ cuối cùng của khung giờ | Khóa dòng CN: 1 thành công, 1 trả `409` (**Pass**) |
| **TC-06** | POS & Két | Tạo đơn khi chưa mở ca; mở 2 ca két cùng thu ngân | Từ chối tạo đơn; DB chặn tối đa 1 ca mở/người (**Pass**) |
| **TC-07** | KDS 1 chạm | Đơn gồm món ăn + đồ uống Bar; 2 đầu bếp bấm `Ra món` cùng lúc | Định tuyến `KITCHEN`/`BAR`; CAS 1 thắng, trừ FEFO & tự báo `READY_FOR_PICKUP` (**Pass**) |
| **TC-08** | Duyệt 2 cấp | Giảm `10%` vs `15%`; Quản lý tự gọi `approve` đơn của chính mình | `10%` áp thẳng; `15%` khóa thu tiền chờ duyệt; tự duyệt bị chặn `403` (**Pass**) |
| **TC-09** | Thanh toán | Gửi 2 lần `POST /payments` cùng `Idempotency-Key` (Split) | Chỉ ghi 1 `payments` + 2 `payment_tenders` (**Pass**) |
| **TC-10** | SePay & Web | Đặt Web chưa cài VietQR; SePay trùng `sepay_tx_id`; tiền về sau hủy `30p` | Khóa đặt online; chống replay `sepay_webhook_events`; gắn `refund_due_at` (**Pass**) |
| **TC-11** | Kho & Lãi | Hủy món đã nấu hoàn lại kho; nhập 2 lô khác giá -> bán -> báo hủy `WASTE` | Hoàn kho chuẩn; `grossProfit = Net - COGS - WASTE` (**Pass**) |
| **TC-12** | HR & Dọn rác | Tăng lương sau chốt công; nghỉ việc; chạy `HousekeepingJob` | Kỳ cũ giữ snapshot; khóa `/nhan-vien`; giữ `audit_logs` (**Pass**) |

---

## TỔNG KẾT & CHUYỂN SANG PHẦN 6: DEMO SẢN PHẨM THỰC TẾ (SLIDE 24 – SLIDE 25)

#### Slide 24: Tổng kết Kết quả đạt được & Hướng phát triển
- **Kết quả đạt được:** Hoàn thiện nền tảng vận hành chuỗi nhà hàng 4 cơ sở khép kín, bảo mật 3 miền JWT RS256, 40 quyền theo phạm vi, KDS Bếp/Bar 1 chạm trừ kho FEFO, đặt mang về trả trước VietQR/SePay tự động chuyển giai đoạn, SSE sau commit, 52 bảng PostgreSQL (`554` cột), **`222/223` BE test** & **`159/159` FE test** đạt chuẩn (`0` lỗi).
- **Hạn chế & Hướng phát triển mở rộng:** Tích hợp SMS/Zalo OA & OTP; Đặt cọc đặt bàn online & hoàn điểm theo tỷ lệ; Driver máy in nhiệt ESC/POS trực tiếp & quy đổi đa đơn vị tính kho; Hạch toán chi phí cố định vào lãi ròng & chạy tự động trọn bộ Playwright E2E trên CI.

#### Slide 25: Phần 6 — Demo Sản phẩm Thực tế
- **5 Kịch bản trình diễn trực tiếp (`http://localhost:5173`):**
  1. **Website đặt mang về trả trước VietQR:** Khách đặt món tại `/mang-ve` -> Xem mã VietQR tại `/don-mang-ve/:token` -> Thu ngân xác nhận CK (hoặc SePay) đẩy thẳng sang KDS.
  2. **POS tại bàn ↔ KDS Bếp & Bar 1 chạm:** `thungan` nhận khách 1 chạm, mở ca & gọi món ăn + đồ uống (`/admin/pos`) ↔ `daubep` lọc trạm `Bếp` / `Bar`, bấm **`Ra món`** trừ kho FEFO & nổ chuông POS (`/admin/kitchen`).
  3. **Giá trị biên giảm giá & Phê duyệt 2 cấp:** `thungan` nhập giảm `15%` (vượt `10%`, khóa thu tiền) -> `quanly` duyệt trên Billing -> Thu tiền `Split Tender`, in hóa đơn (`window.print()`) & bấm `Hoàn tất đơn, trả bàn` (`CLEANING → Đã dọn`).
  4. **Kho FEFO, Chấm công HR & Cổng nhân viên:** Xem lô hạn FEFO & giá vốn BQ (`/admin/stock`) -> Chấm công snapshot (`/admin/hr`) -> Nhân viên tra cứu tại `/nhan-vien`.
  5. **Quản trị Chuỗi (`admin`):** Xem Dashboard toàn chuỗi, Báo cáo Doanh thu – COGS – Lãi gộp (xuất Excel) & tra cứu `Audit Log` bất biến.
- **Tài khoản mẫu (Mật khẩu chung `Savoris@Dev2026`):** `admin` (`OWNER`), `quanly` (`BRANCH_MANAGER`), `thungan` (`CASHIER`), `daubep` (`KITCHEN`), Khách `0910000001`.
