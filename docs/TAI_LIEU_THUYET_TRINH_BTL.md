# TÀI LIỆU PHÂN TÍCH NGHIỆP VỤ, HỆ THỐNG & KỊCH BẢN 25 SLIDE BẢO VỆ BTL — DỰ ÁN SAVORIS

> **Nền tảng công nghệ hiện tại:** Backend Spring Boot `4.1.1` (Java `17`) · Frontend React `19.2` + TypeScript `6.0` + Vite `8.3` · PostgreSQL `16` + Flyway  
> **Mục tiêu tài liệu:** Phân tích sâu, rõ ràng, dễ hiểu toàn bộ nghiệp vụ, kiến trúc, thuật toán, CSDL và kiểm thử của hệ thống **SAVORIS** ở mức độ hoàn chỉnh hiện tại (bao gồm cả **Phần Trong phạm vi & Giới hạn ngoài phạm vi**), chia sẵn thành **25 trang slide** và đồng bộ 100% với file PowerPoint [SAVORIS_Thuyet_Trinh_BTL_Hoan_Chinh.pptx](file:///d:/SAVORIS/docs/SAVORIS_Thuyet_Trinh_BTL_Hoan_Chinh.pptx).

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
| **11** | Phần 2 | Sơ đồ Use Case Tổng quát toàn hệ thống | 0.5p | Sơ đồ UML (7 Tác nhân × 9 Nhóm chức năng) |
| **12** | Phần 2 | Use Case Chi tiết 1: Khách hàng (`GUEST`/`CUSTOMER`) & Quầy/Bếp (`CASHIER`/`KITCHEN`) | 0.5p | 2 sơ đồ song song kèm quan hệ `<<include>>` / `<<extend>>` |
| **13** | Phần 2 | Use Case Chi tiết 2: Quản lý Cơ sở (`BRANCH_MANAGER`), HR (`EMPLOYEE`) & Chuỗi (`OWNER`) | 0.5p | 2 sơ đồ song song theo cấp quản trị cơ sở & chuỗi |
| **14** | Phần 2 | Đặc tả 5 Use Case Trọng tâm | 0.5p | Bảng 5 dòng (Actor, Tiền điều kiện, Luồng chính, Ngoại lệ) |
| **15** | Phần 3 | Activity Diagram 1: Đặt bàn, Waitlist & Ăn tại quán (`DINE_IN`) | 0.5p | Swimlane 3 làn (`POS` – `Backend` – `KDS Bếp/Bar`) + vòng đời bàn |
| **16** | Phần 3 | Activity Diagram 2: Đặt mang về (`WEB_TAKEAWAY`) & SePay/VietQR | 0.5p | Trái: Swimlane Web/SePay · Phải: 2 trục trạng thái độc lập |
| **17** | Phần 3 | Activity Diagram 3: Phê duyệt 2 cấp & Tách nhiệm vụ | 0.5p | Swimlane 3 làn (`CASHIER` – `BRANCH_MANAGER` – 3 Transaction) |
| **18** | Phần 3 | Activity Diagram 4: Kho FEFO – Giá vốn & Nhân sự Chấm công HR | 0.5p | 2 luồng song song (Kho/COGS & Chấm công HR/Cổng `/nhan-vien`) |
| **19** | Phần 4 | Kiến trúc CSDL PostgreSQL 16 & Danh mục 9 Phân hệ (`52 Bảng`) | 0.5p | 4 thẻ chỉ số (`52` bảng, `554` cột, Flyway, `9` phân hệ) + Bảng |
| **20** | Phần 4 | Sơ đồ ERD Cụm Vận hành (Đặt bàn, Đơn hàng, Thanh toán, Duyệt) | 0.5p | Sơ đồ ERD cỡ lớn + Chú thích 1-1 / 1-N |
| **21** | Phần 4 | Sơ đồ ERD Cụm Kho, HR, RBAC & 6 Điểm nhấn Kỹ thuật CSDL | 0.5p | Trái: ERD · Phải: 6 điểm nhấn kỹ thuật tầng DB |
| **22** | Phần 5 | Chiến lược Kiểm thử trên PostgreSQL thật (`savoris_test`) & Kết quả hiện tại | 0.5p | 2 KPI lớn (BE 219/220 pass · FE 153/153 pass) + 8 nhóm test |
| **23** | Phần 5 | Bảng 12 Test Case Tiêu biểu (Bảo mật, Đồng thời, Nghiệp vụ) | 0.5p | Bảng gọn 12 TC phủ Happy path, Race condition & Ngoại lệ |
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
  2. **Usecase Diagram:** 7 tác nhân, sơ đồ tổng quát, sơ đồ chi tiết & bảng đặc tả 5 Use Case trọng tâm.
  3. **Activity Diagram:** Luồng ăn tại quán, mang về VietQR/SePay, phê duyệt 2 cấp, kho FEFO & HR.
  4. **Cơ sở dữ liệu:** Kiến trúc 52 bảng PostgreSQL (`554` cột, `9` phân hệ), sơ đồ ERD & bảo toàn dữ liệu.
  5. **Kiểm thử:** Chiến lược test trên PostgreSQL thật (`savoris_test`): `219/220` BE, `153/153` FE & 12 TC.
  - **→ 6. Demo sản phẩm thực tế:** Trình diễn luồng vận hành trực tiếp sau Slide 25.
- **Lời nói gợi ý:** *"Bài trình bày bám sát đúng 6 yêu cầu bảo vệ của thầy/cô: 5 phần đầu đi sâu vào phân tích nghiệp vụ, thiết kế hệ thống, CSDL và kiểm thử ở mức độ hoàn chỉnh hiện tại; ngay sau đó nhóm sẽ demo trực tiếp sản phẩm đang chạy."*

---

## PHẦN 1: PHÂN TÍCH ĐỀ TÀI & NGHIỆP VỤ HỆ THỐNG (SLIDE 03 – SLIDE 10)

### A. Phân tích nghiệp vụ & Logic hệ thống tổng hợp
1. **Định vị hệ thống:** **SAVORIS** là nền tảng vận hành hợp nhất cho chuỗi nhà hàng nhiều chi nhánh (triển khai mẫu 4 cơ sở tại Hà Nội: `CN01 Hoàn Kiếm`, `CN02 Cầu Giấy`, `CN03 Tây Hồ`, `CN04 Long Biên`), kết nối khép kín từ kênh khách hàng trực tuyến đến quầy POS, màn hình KDS Bếp/Bar, kho FEFO, nhân sự HR và quản trị chuỗi.
2. **Cách hệ thống kết nối các bộ phận:**
   - **Khách hàng** tương tác trên website: xem giá bán và trạng thái còn/hết món *thực tế tại chi nhánh mình chọn*, đặt bàn theo sức chứa khung giờ thực, hoặc đặt món mang về (`WEB_TAKEAWAY`) thanh toán qua VietQR/SePay hay tiền mặt.
   - **Chi nhánh (`BRANCH`)** vận hành khép kín: Đặt bàn/Waitlist, POS & Sơ đồ bàn (`CASHIER`), Màn hình KDS chung điều phối cả món ăn trạm `KITCHEN` và đồ uống/pha chế trạm `BAR` (`KITCHEN`), Kho FEFO – Phê duyệt 2 cấp – Chấm công HR (`BRANCH_MANAGER`).
   - **Nhân viên thực tế (`EMPLOYEE`)** đăng nhập cổng riêng `/nhan-vien` để tự xem bảng công và thu nhập dự kiến hàng tháng.
   - **Chủ chuỗi (`OWNER`)** quản trị tập trung từ xa (`GLOBAL`): cấu hình thực đơn gốc, khuyến mãi, VAT/Phí dịch vụ/VietQR, kiểm duyệt đánh giá, xem báo cáo doanh thu – giá vốn – lãi gộp và tra cứu nhật ký kiểm toán bất biến.
3. **Phạm vi & Giới hạn đồ án:** Hệ thống tập trung trọn vẹn vào 2 kênh bán hàng cốt lõi `DINE_IN` (tại bàn) và `TAKEAWAY` (tự đến lấy), gọi món qua nhân viên POS và công thức định lượng chuẩn 1-1 để đảm bảo giá vốn FEFO chính xác; các dịch vụ bên ngoài như giao hàng qua shipper, gọi món QR tại bàn, tùy biến topping/combo, SMS/Zalo OTP, đặt cọc online, quy đổi đa đơn vị kho, chi phí cố định mặt bằng và API LLM ngoài được xác định nằm ngoài phạm vi BTL để làm hướng phát triển mở rộng.

---

### B. Nội dung chi tiết từng trang Slide (Phần 1)

#### Slide 03: Giới thiệu đề tài
- **Tiêu đề Slide:** **GIỚI THIỆU ĐỀ TÀI — CHUỖI NHÀ HÀNG SAVORIS**
- **Bố cục:** Trái: Định vị & 4 cơ sở mẫu · Phải: 3 Lớp giá trị khép kín & 3 Giá trị cốt lõi.
- **Nội dung đặt lên Slide:**
  - **Tổng quan:** SAVORIS là nền tảng quản lý chuỗi nhà hàng đa chi nhánh hợp nhất trên web (dữ liệu mẫu 4 cơ sở `CN01–CN04`: Hoàn Kiếm, Cầu Giấy, Tây Hồ, Long Biên).
  - **Kết nối khép kín 3 lớp:**
    1. **Kênh Khách hàng:** Xem thực đơn theo giá & tồn kho từng cơ sở, đặt bàn trực tuyến, đặt mang về VietQR/SePay, hội viên & hỗ trợ.
    2. **Vận hành Cơ sở (`BRANCH`):** Sơ đồ bàn, Waitlist, POS, KDS Bếp & Bar realtime, thu ngân & ca két, kho FEFO, chấm công HR.
    3. **Quản trị Chuỗi (`GLOBAL`):** Thực đơn gốc, khuyến mãi, báo cáo lãi gộp, mở khóa kỳ công & kiểm toán bất biến.
  - **3 Giá trị cốt lõi:** Phân quyền Authoritative tại Backend · Đồng bộ realtime **SSE & Web Push** sau commit · **Snapshot giao dịch & Kho FEFO** chống thất thoát.
- **Lời nói gợi ý:** *"Mở đầu Phần 1, nhóm xin giới thiệu đề tài SAVORIS — hệ thống quản lý chuỗi nhà hàng đa chi nhánh hợp nhất, kết nối liền mạch từ trải nghiệm khách hàng trên website đến POS, bếp và quầy bar KDS, kho FEFO, chấm công nhân sự và báo cáo quản trị chuỗi."*

#### Slide 04: Bối cảnh & 5 Bài toán thực tế
- **Tiêu đề Slide:** **BỐI CẢNH & 5 BÀI TOÁN THỰC TẾ CẦN GIẢI QUYẾT**
- **Bố cục:** 5 thẻ ngang nêu rõ Vấn đề thực tế → Cơ chế giải quyết của SAVORIS.
- **Nội dung đặt lên Slide:**
  1. **Rò rỉ quyền hạn & thất thoát nội bộ:** Thu ngân tự hủy món đã nấu, giảm giá sâu hoặc hoàn tiền mặt không qua kiểm soát; nhân viên chi nhánh A truy cập dữ liệu chi nhánh B → *RBAC 40 quyền + `BranchAccessGuard` + Duyệt 2 cấp cấm tự duyệt + Audit bất biến*.
  2. **Đứt gãy thông tin Khách – Quầy – Bếp & Bar:** Bếp quá tải giờ cao điểm nhưng web vẫn nhận đơn mang về; hết nguyên liệu nhưng quầy và khách vẫn đặt nhầm → *Điều tiết tải bếp (`OVERLOADED` khóa mang về) + SSE cập nhật hết món tức thì*.
  3. **Hỏng nguyên liệu & sai lệch giá vốn:** Không xuất theo hạn dùng (FEFO); giá nhập biến động làm sai lệch lãi gộp → *Nhập kho giá bình quân gia quyền + Xuất lô FEFO (hết hạn sớm trước) + Snapshot COGS*.
  4. **Rủi ro giao dịch tài chính & dữ liệu cũ:** Bấm đúp thu tiền 2 lần, webhook ngân hàng gửi lại, mở nhiều ca két; sửa giá món hoặc tăng lương làm sai hóa đơn/bảng công cũ → *`Idempotency-Key` + `sepay_webhook_events` + Khóa 1 ca mở/thu ngân + Snapshot giá & lương*.
  5. **Chồng chéo tài khoản máy trạm & nhân sự HR:** Nhiều người dùng chung máy POS/KDS hoặc nhân viên thời vụ không có tài khoản quản trị → *Tách hoàn toàn bảng `staffs` (máy trạm) và `hr_employees` (hồ sơ HR) + Cổng `/nhan-vien`*.
- **Lời nói gợi ý:** *"Trong thực tế vận hành chuỗi nhà hàng, nếu dùng các công cụ rời rạc sẽ dễ gặp 5 vấn đề lớn trên. Toàn bộ kiến trúc phân quyền, khóa giao dịch, kho FEFO và bảng nhân sự HR của SAVORIS được thiết kế để giải quyết trực diện 5 bài toán này."*

#### Slide 05: Mục tiêu, Phạm vi triển khai & Giới hạn đề tài
- **Tiêu đề Slide:** **MỤC TIÊU, PHẠM VI TRIỂN KHAI & GIỚI HẠN ĐỀ TÀI**
- **Bố cục:** Hàng trên: 4 Mục tiêu cốt lõi · Hàng dưới chia 2 cột đối xứng (`IN SCOPE` bên trái · `OUT OF SCOPE` bên phải).
- **Nội dung đặt lên Slide:**
  - **4 Mục tiêu cốt lõi:** (1) Hợp nhất toàn chuỗi trên 1 nền tảng · (2) Đồng bộ realtime Khách – POS – Bếp/Bar – SePay · (3) Kiểm soát chặt phân quyền, duyệt 2 cấp & kho FEFO · (4) Minh bạch tài chính & nhân sự bằng `BigDecimal` và snapshot.
  - **Trong phạm vi triển khai (`IN SCOPE` — Đã hoàn thiện):**
    - **Khách hàng:** Web đa chi nhánh, đặt bàn theo sức chứa, đặt mang về (`WEB_TAKEAWAY`), VietQR/SePay, Web Push, hội viên & đánh giá, phiếu hỗ trợ (`support_tickets`).
    - **Cơ sở (`BRANCH`):** Sơ đồ bàn, Waitlist, POS (`DINE_IN`/`TAKEAWAY`), KDS chung Bếp & Bar, thu ngân & ca két, duyệt 2 cấp, kho FEFO & PO NCC, chấm công HR & cổng `/nhan-vien`.
    - **Chuỗi (`GLOBAL`):** Thực đơn gốc, khuyến mãi, kiểm duyệt đánh giá, báo cáo doanh thu – COGS – lãi gộp (Excel/CSV), mở khóa kỳ công, cấu hình VAT/VietQR, Audit Log.
  - **Giới hạn ngoài phạm vi (`OUT OF SCOPE`):**
    - *Giới hạn mô hình nghiệp vụ:* Giao hàng qua đội ngũ shipper (tập trung `DINE_IN` & `TAKEAWAY`), gọi món QR tại bàn, tùy biến topping/combo phức tạp (giữ định lượng công thức chuẩn 1-1 để chính xác giá vốn), điều chuyển kho liên chi nhánh (mỗi cơ sở nhập trực tiếp NCC).
    - *Tích hợp dịch vụ bên ngoài:* Cổng SMS/Zalo OTP & thu cọc đặt bàn online, quy đổi đa đơn vị tính kho (thùng↔kg), hạch toán chi phí cố định mặt bằng/điện nước vào lãi ròng, kết nối API LLM bên ngoài.
- **Lời nói gợi ý:** *"Slide 5 trình bày 4 mục tiêu trọng tâm cùng ranh giới rõ ràng của đồ án. Hệ thống bao phủ trọn vẹn 3 khối chức năng từ khách hàng, vận hành cơ sở đến quản trị chuỗi; đồng thời xác định rõ những giới hạn ngoài phạm vi như giao hàng qua shipper, tùy biến topping hay cổng SMS OTP để làm hướng mở rộng."*

#### Slide 06: Toàn cảnh 8 Phân hệ Nghiệp vụ SAVORIS
- **Tiêu đề Slide:** **TOÀN CẢNH 8 PHÂN HỆ NGHIỆP VỤ & MỐI LIÊN KẾT**
- **Bố cục:** 8 thẻ đánh số chia 2 hàng + thanh luồng liên thông ở đáy.
- **Nội dung đặt lên Slide:**
  1. **Website & Đặt bàn / Waitlist:** Thực đơn giá & tồn kho theo CN; đặt bàn khóa dòng chống trùng chỗ; hàng chờ Waitlist tự hết hạn sau 240 phút.
  2. **Đặt mang về (`WEB_TAKEAWAY`) & SePay:** Ước tính giờ nhận theo tải bếp & lịch mở cửa 7 ngày; sinh VietQR động; SePay tự gạch nợ; theo dõi `/don-mang-ve/:token` + Web Push.
  3. **POS & Sơ đồ bàn (`DINE_IN`):** Quản lý khu vực/bàn, mở `DiningSession`, gọi món kèm ghi chú dị ứng, bưng món (`SERVE`), đổi/gộp bàn & tách hóa đơn.
  4. **Màn hình Bếp & Bar (`KDS`):** Hàng đợi chung lọc 2 trạm `KITCHEN` (món ăn) & `BAR` (đồ uống/pha chế); nhận làm CAS trừ kho FEFO; báo sự cố tự khóa món.
  5. **Thu ngân, Ca két & Phê duyệt 2 cấp:** Bắt buộc mở ca mới tạo đơn/thu tiền; thanh toán Split Tender; hoàn tiền & duyệt 2 cấp (`VOID_ITEM`, `DISCOUNT >10%`, `REFUND`).
  6. **Kho FEFO & Công nợ NCC:** Nhập hàng PO nhận từng phần hoặc nhập trực tiếp 1 bước; giá vốn bình quân gia quyền; xuất lô FEFO; kiểm kho & báo hủy `WASTE`.
  7. **Nhân sự, Chấm công & `/nhan-vien`:** Hồ sơ `PER_SHIFT`/`HOURLY`; ca mẫu; điểm danh snapshot đơn giá; chốt/mở khóa kỳ công; cổng nhân viên tự xem công & thu nhập.
  8. **CRM, CSKH, Báo cáo & Audit:** 4 hạng hội viên tích/tiêu điểm; khuyến mãi; đánh giá món *Đã dùng bữa*; ticket hỗ trợ; báo cáo lãi gộp & nhật ký bất biến.
- **Lời nói gợi ý:** *"Toàn bộ nghiệp vụ của SAVORIS vận hành trên 8 phân hệ liên kết chặt chẽ: dữ liệu từ Website và POS đổ về KDS cả trạm Bếp lẫn trạm Bar, KDS trừ trực tiếp Kho FEFO, Kho và Thanh toán đổ về Báo cáo Lãi gộp, còn Nhân sự HR tách riêng nhưng đồng bộ với quản lý cơ sở."*

#### Slide 07: Các đối tượng sử dụng Trang web & Hệ thống SAVORIS
- **Tiêu đề Slide:** **CÁC ĐỐI TƯỢNG SỬ DỤNG TRANG WEB & HỆ THỐNG SAVORIS**
- **Bố cục:** Trái: Nhóm 1 (3 đối tượng Trang Web & Cổng Tự phục vụ) · Phải: Nhóm 2 (4 vai trò Vận hành & Quản trị Hệ thống) · Đáy: Thanh cách ly bảo mật 3 miền JWT.
- **Nội dung đặt lên Slide:**
  - **Nhóm 1 — Trang Web Khách hàng & Cổng Tự phục vụ (3 đối tượng):**
    1. **Khách vãng lai (`GUEST` — `/`, `/thuc-don`, `/dat-ban`, `/mang-ve`, `/ho-tro`):** Không cần đăng nhập. Xem 4 chi nhánh, thực đơn theo giá & tồn kho cơ sở; đặt bàn trực tuyến; đặt mang về (VietQR/tiền mặt) & theo dõi qua link `publicToken`; gửi phiếu hỗ trợ khách hàng.
    2. **Khách hàng Hội viên (`CUSTOMER` — `/tai-khoan`):** Đăng ký/đăng nhập bằng SĐT (`CUSTOMER_ACCESS`). Đủ quyền khách vãng lai, cộng thêm: tự điền hồ sơ đặt đơn, tích điểm & thăng 4 hạng (`BRONZE → PLATINUM`), đổi điểm giảm giá (`1 điểm = 1.000đ`), xem lịch sử đơn/đặt bàn & đánh giá món (*Đã dùng bữa*).
    3. **Nhân sự Nhà hàng (`EMPLOYEE` — Cổng `/nhan-vien`):** Nhân viên làm việc thực tế tại cơ sở (phục vụ, phụ bếp, pha chế, tạp vụ...). Đăng nhập bằng Mã NV hoặc SĐT (`EMPLOYEE_ACCESS`) để tự xem bảng chấm công, số ca/giờ làm, tăng ca & thu nhập dự kiến theo tháng (tự khóa ngay khi nghỉ việc).
  - **Nhóm 2 — Vận hành & Quản trị Hệ thống (`/nha-hang/dang-nhap` → `/admin/*`, 4 đối tượng):**
    4. **Chủ chuỗi (`OWNER` — Toàn chuỗi `GLOBAL` · 23 quyền):** Quản lý chi nhánh, thực đơn gốc & giá chuẩn, khuyến mãi, kiểm duyệt đánh giá, tài khoản chuỗi, cài đặt VAT/Phí DV/VietQR, mở khóa kỳ công, xem báo cáo lãi gộp & Audit Log. *(Chỉ giám sát, không trực tiếp bán/thu tiền).*
    5. **Quản lý cơ sở (`BRANCH_MANAGER` — 1 Chi nhánh · 27 quyền):** Điều hành cơ sở: thiết kế sơ đồ bàn, phê duyệt 2 cấp (hủy món, giảm giá >10%, hoàn tiền), kho FEFO & nhập hàng NCC, quản lý nhân sự HR & chấm công, lịch mở cửa, bật/tắt món & tạo tài khoản tại CN.
    6. **Thu ngân & Quầy POS (`CASHIER` — 1 Chi nhánh · 19 quyền):** Đón khách, đặt bàn & `Waitlist`, xếp bàn, mở đơn `DINE_IN`/`TAKEAWAY`, gọi & bưng món, đóng gói/giao đơn web, mở/chốt ca két, thu tiền (Tiền mặt/Thẻ/VietQR/Split Tender) & phản hồi hỗ trợ khách hàng.
    7. **Nhân viên Bếp & Bar (`KITCHEN` — 1 Chi nhánh · 4 quyền):** Dùng màn hình KDS (`/admin/kitchen`) lọc trạm **Bếp (`KITCHEN`)** & **Quầy Bar (`BAR`)**: nhận chế biến (trừ kho FEFO), báo xong ra POS, báo sự cố nguyên liệu & bật/tắt hết món. *(Ẩn hoàn toàn giá bán & doanh thu).*
  - **Cách ly bảo mật:** 3 miền JWT RS256 độc lập (`CUSTOMER`, `EMPLOYEE`, `STAFF`) + Token bí mật cho `GUEST`, chặn tuyệt đối truy cập chéo.
- **Lời nói gợi ý:** *"Slide 7 làm rõ toàn bộ 7 đối tượng sử dụng trang web và hệ thống quản trị SAVORIS. Phía ngoài trang web phục vụ 3 đối tượng là Khách vãng lai, Khách hội viên và Nhân sự tự tra cứu bảng công; phía trong hệ thống vận hành phục vụ 4 đối tượng nhân viên theo phạm vi toàn chuỗi hoặc từng chi nhánh, được cách ly bảo mật bằng 3 miền JWT độc lập."*

#### Slide 08: Ma trận Phân quyền (`40 Permission × 4 Role`) & Bảo mật Authoritative
- **Tiêu đề Slide:** **MA TRẬN PHÂN QUYỀN (40 PERMISSION × 4 ROLE) & BẢO MẬT**
- **Bố cục:** Trái (65%): Bảng Ma trận 40 quyền × 4 vai trò · Phải (35%): 4 Chốt chặn bảo mật Backend.
- **Nội dung đặt lên Slide:** *(Bảng ma trận 40 quyền × 4 vai trò `OWNER`, `BRANCH_MANAGER`, `CASHIER`, `KITCHEN` + 4 Chốt chặn Backend: Backend Authoritative, Không nâng quyền chéo CN, Separation of Duties, Idempotency & Audit bất biến).*
- **Lời nói gợi ý:** *"Mọi quyền hạn trong bảng đều được kiểm tra bắt buộc tại Backend theo từng endpoint và từng chi nhánh thông qua `BranchAccessGuard`. Ngay cả khi người dùng sửa code trình duyệt để bấm nút ẩn, Backend vẫn trả về lỗi 403."*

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

- **Lời nói gợi ý:** *"Hệ thống chia thành 4 tầng rõ ràng. Điểm kỹ thuật đáng chú ý là các sự kiện SSE chỉ được phát sau khi transaction DB commit thành công qua `LiveEntityListener`, tránh tình trạng màn hình Bếp/Bar hoặc POS hiển thị nhầm dữ liệu khi transaction bị rollback."*

#### Slide 10: Các Logic & Công thức Nghiệp vụ cốt lõi
- **Tiêu đề Slide:** **CÁC LOGIC & CÔNG THỨC NGHIỆP VỤ CỐT LÕI**
- **Bố cục:** 5 khối logic ngắn gọn kèm công thức và ngưỡng cụ thể.
- **Nội dung đặt lên Slide:**
  1. **Tính tiền 9 bước (`BigDecimal`, `HALF_UP`):** Tra giá chi nhánh -> trừ mã KM -> trừ điểm (`1 điểm = 1.000đ`) -> giảm thủ công -> cộng Phí dịch vụ *(chỉ `DINE_IN`)* -> cộng VAT (`8%`) = `TotalAmount`.
  2. **Hội viên 4 hạng (`LoyaltyTier`):** `10.000đ = 1 điểm` × hệ số hạng: `BRONZE` (`0đ`, `×1.00`), `SILVER` (`>= 1tr`, `×1.10`), `GOLD` (`>= 5tr`, `×1.25`), `PLATINUM` (`>= 10tr`, `×1.50`).
  3. **Điều tiết tải bếp (`kitchen_capacity = 40`):** `NORMAL (<70%)` · `BUSY (70–99%)` tăng phút chờ ASAP · `OVERLOADED (>=100%)` khóa đặt mang về (`409 BRANCH_BUSY`) bảo vệ khách tại bàn.
  4. **Kho FEFO, Giá vốn BQ & Lợi nhuận gộp:** Xuất lô `expiry_date ASC`, lưu `unit_cost_snapshot`, tính:
     $$\text{Lợi nhuận gộp} = \text{Doanh thu thuần} - \text{COGS} - \text{Chi phí hao hụt (WASTE)}$$
  5. **3 Job nền tự động:** `ReservationExpiryJob` (`60s`: hết hạn đặt bàn & waitlist `240p`) · `TakeawayExpiryJob` (`60s`: hủy đơn web quá `30p` chưa trả) · `DataHousekeepingJob` (`6h`: dọn token/idempotency/push dư thừa, giữ nguyên `audit_logs`).
- **Lời nói gợi ý:** *"Mọi con số tiền tệ và giá vốn đều được tính bằng `BigDecimal` tại server và đóng băng dưới dạng snapshot. Song song với vận hành trực tiếp, 3 job nền tự động giúp giải phóng hàng chờ quá giờ, hủy đơn online treo quá 30 phút và giữ cho CSDL luôn sạch."*

---

## PHẦN 2: USECASE DIAGRAM (SLIDE 11 – SLIDE 14)

#### Slide 11: Sơ đồ Use Case Tổng quát
- **Tiêu đề Slide:** **SƠ ĐỒ USE CASE TỔNG QUÁT HỆ THỐNG SAVORIS**
- **Nội dung:** 7 tác nhân (`GUEST`, `CUSTOMER`, `EMPLOYEE`, `CASHIER`, `KITCHEN`, `BRANCH_MANAGER`, `OWNER`) tương tác với 9 cụm Use Case nghiệp vụ của hệ thống SAVORIS.

```mermaid
flowchart LR
    Guest(["GUEST"])
    Customer(["CUSTOMER"])
    EmpHR(["EMPLOYEE"])
    Cashier(["CASHIER"])
    Kitchen(["KITCHEN"])
    Manager(["BRANCH_MANAGER"])
    Owner(["OWNER"])

    subgraph SAVORIS["Hệ thống Quản lý Chuỗi Nhà hàng SAVORIS"]
        UC1["1. Thực đơn, Đặt bàn & Đặt mang về"]
        UC2["2. Hội viên, Tích điểm & Đánh giá"]
        UC3["3. Gửi & Xử lý Hỗ trợ (Tickets)"]
        UC4["4. Đặt bàn, Hàng chờ & Sơ đồ bàn"]
        UC5["5. Bán hàng POS, Thu tiền & Ca két"]
        UC6["6. KDS Bếp/Bar & Trạng thái còn món"]
        UC7["7. Phê duyệt 2 cấp & Kho FEFO"]
        UC8["8. Nhân sự, Chấm công & Cổng /nhan-vien"]
        UC9["9. Quản trị Chuỗi, Báo cáo & Audit"]
    end

    Guest --> UC1 & UC3
    Customer -->|Kế thừa| Guest
    Customer --> UC2
    EmpHR --> UC8
    Cashier --> UC3 & UC4 & UC5
    Kitchen --> UC6
    Manager --> UC3 & UC4 & UC5 & UC6 & UC7 & UC8
    Owner --> UC9
    Owner -->|"Xem & Mở khóa kỳ công"| UC8
```

#### Slide 12: Use Case Chi tiết 1 — Khách hàng & Vận hành Quầy/Bếp
- **Tiêu đề Slide:** **USE CASE CHI TIẾT: KHÁCH HÀNG & VẬN HÀNH QUẦY – BẾP**
- **Nội dung:** `UC-1` (Khách vãng lai & Hội viên: xem thực đơn chi nhánh, đặt bàn `<<include>>` kiểm tra sức chứa, đặt mang về `<<include>>` tải bếp & `<<extend>>` VietQR/đổi điểm) và `UC-2` (POS Quầy & KDS Bếp/Bar: mở/gọi món/thu tiền `<<include>>` mở ca thu ngân, xin duyệt `<<extend>>`, KDS lọc trạm Bếp/Bar & trừ FEFO).

#### Slide 13: Use Case Chi tiết 2 — Quản lý Cơ sở, HR & Quản trị Chuỗi
- **Tiêu đề Slide:** **USE CASE CHI TIẾT: QUẢN LÝ CƠ SỞ, HR & QUẢN TRỊ CHUỖI**
- **Nội dung:** `UC-3` (Quản lý cơ sở & Nhân viên HR xem `/nhan-vien`) và `UC-4` (Quản trị chuỗi `OWNER` với `CHAIN_SCOPE`, báo cáo lãi gộp, mở khóa kỳ công & giám sát chi nhánh chỉ xem).

#### Slide 14: Bảng Đặc tả 5 Use Case Trọng tâm

| Use Case | Actor | Tiền điều kiện | Luồng sự kiện chính | Ngoại lệ & Hậu điều kiện |
|---|---|---|---|---|
| **1. Đặt bàn Online** | `GUEST` / `CUSTOMER` | CN `ACTIVE`, bật booking | Chọn CN, ngày, giờ, số khách -> Khóa dòng CN kiểm tra giờ mở cửa & sức chứa -> Lưu `PENDING` + SSE về quầy. | Ngoài giờ/ngày nghỉ hoặc kín chỗ -> `409`; quá hạn -> Job chuyển `EXPIRED`. |
| **2. Mở đơn & KDS 2 trạm** | `CASHIER` + `KITCHEN` | Đã mở `cash_sessions`; quyền `KITCHEN_WORK` | POS chọn bàn & gửi món (phân luồng trạm `KITCHEN` / `BAR` vào `PENDING`) -> KDS CAS `start` trừ lô FEFO `expiry_date ASC` -> `ready` báo chuông POS. | Chưa mở ca -> chặn; 2 người bấm cùng lúc -> chỉ 1 thành công; `OUT_OF_STOCK` -> tắt bán món CN; lưu `unit_cost_snapshot`. |
| **3. Đặt mang về & SePay** | `GUEST` / `CUSTOMER` + `CASHIER` | CN `ACTIVE`, bật takeaway, bếp `< 100%` | Gọi `estimate` -> Tạo đơn (`Idempotency-Key`) ở `AWAITING_PAYMENT` -> SePay webhook gạch nợ `PAID` & đẩy KDS -> Đóng gói -> Web Push -> Bàn giao. | Quá `30p` chưa trả -> hủy + hoàn điểm/KM; tiền về muộn sau hủy -> gắn `refund_due_at`. |
| **4. Phê duyệt 2 cấp** | `CASHIER` (tạo), `BRANCH_MANAGER` (duyệt) | Yêu cầu `VOID_ITEM` / `DISCOUNT > ngưỡng` / `REFUND` ở `PENDING` | Thu ngân gửi yêu cầu kèm lý do -> Quản lý duyệt/từ chối -> Chuyển `APPROVED -> EXECUTED` (hoàn kho / áp giảm giá / thực chi hoàn). | Chặn tự duyệt (`403`); đang chờ duyệt giảm giá/hủy món -> khóa nút thu tiền; từ chối -> khôi phục trạng thái cũ. |
| **5. Chấm công & Cổng HR** | `BRANCH_MANAGER`, `OWNER`, `EMPLOYEE` | Đã có `hr_employees` & ca mẫu `hr_work_shifts` | Quản lý chấm công lưu snapshot ca & đơn giá -> Cuối tháng chốt `LOCKED` -> Nhân viên xem công tại `/nhan-vien`. | Kỳ công `LOCKED` -> chỉ `OWNER` mở khóa kèm lý do; nhân viên `TERMINATED` -> khóa cổng ngay lập tức. |

---

## PHẦN 3: ACTIVITY DIAGRAM (SLIDE 15 – SLIDE 18)

#### Slide 15: AD-1 — Đặt bàn, Waitlist & Ăn tại quán (`DINE_IN`)
- **Tiêu đề Slide:** **ACTIVITY DIAGRAM 1: ĐẶT BÀN, WAITLIST & ĂN TẠI QUÁN (`DINE_IN`)**
- **Luồng chính:** Mở ca thu ngân -> Đặt bàn / Waitlist / Walk-in vào bàn `AVAILABLE` -> Mở `DiningSession` (`OCCUPIED`) -> Phân luồng món ăn sang trạm `KITCHEN` và đồ uống pha chế sang trạm `BAR` trên KDS (`PENDING`, còn đồ đóng chai/bán sẵn trừ FEFO ra `READY` ngay) -> Bếp/Bar nhận làm CAS (`COOKING`, trừ lô FEFO + lưu `unit_cost_snapshot`) -> Báo `READY` (SSE + `BroadcastChannel` chuông POS) -> Bưng món (`SERVED`) -> Thu tiền (`KM + Điểm + VAT 8% + Phí DV`) -> Hoàn tất đơn & dọn bàn (`CLEANING -> AVAILABLE`).

#### Slide 16: AD-2 — Đặt món Mang về trực tuyến (`WEB_TAKEAWAY`) & SePay
- **Tiêu đề Slide:** **ACTIVITY DIAGRAM 2: ĐẶT MANG VỀ (`WEB_TAKEAWAY`) & SEPAY / VIETQR**
- **Luồng chính:** Kiểm tra tải bếp (`/estimate`) -> Tạo đơn (`Idempotency-Key`, `AWAITING_PAYMENT / PENDING`) -> Nếu VietQR/SePay: webhook kiểm tra `sepay_tx_id` chống replay trong 30p -> `PAID + OPEN/CONFIRMED` (nếu quá 30p chưa trả & chưa báo CK thì `TakeawayExpiryJob` tự hủy; tiền về muộn sau hủy gắn `refund_due_at`); nếu tiền mặt: `TakeawayWatcher` báo POS xác nhận -> KDS Bếp/Bar chế biến (`PREPARING` + FEFO) -> Quầy đóng gói (`PACKING`) -> Sẵn sàng (`READY_FOR_PICKUP` + Web Push) -> Bàn giao (`COMPLETED` + xóa `push_subscriptions`).
- **2 Trục trạng thái độc lập:** Tiến độ (`takeaway_stage`) và Thanh toán (`PaymentStatus`) tách biệt hoàn toàn.

#### Slide 17: AD-3 — Phê duyệt 2 cấp & Tách nhiệm vụ
- **Tiêu đề Slide:** **ACTIVITY DIAGRAM 3: PHÊ DUYỆT 2 CẤP & TÁCH NHIỆM VỤ**
- **Luồng chính:** `CASHIER` gửi `VOID_ITEM` / `DISCOUNT > 10%` / `REFUND` kèm lý do bắt buộc -> `BRANCH_MANAGER` kiểm tra `ApprovalPolicy.canDecide()` (`requestedBy != decidedBy` & đúng `branchId`, tự duyệt chặn `403`) -> Chạy 3 Transaction tách biệt: Tx1 ghi quyết định (`APPROVED` / `REJECTED`), Tx2 thực thi nghiệp vụ (hủy & hoàn kho / áp giảm giá / trừ két hoặc chốt hoàn tiền & thu hồi điểm), Tx3 ghi kết quả `EXECUTED`/`FAILED` & `audit_logs`.

#### Slide 18: AD-4 — Kho FEFO – Giá vốn & Nhân sự Chấm công HR
- **Tiêu đề Slide:** **ACTIVITY DIAGRAM 4: KHO FEFO – GIÁ VỐN & CHẤM CÔNG HR**
- **2 Luồng song song:**
  1. *Kho FEFO → Giá vốn → Lãi gộp:* Nhập PO/trực tiếp -> Tạo lô `inventory_batches` & tính giá BQ gia quyền -> KDS Bếp/Bar nhận làm trừ lô `expiry_date ASC` (FEFO) & lưu `unit_cost_snapshot` -> Ghi nhận hao hụt `WASTE` -> Báo cáo Lãi gộp (`NetRevenue - COGS - WASTE`).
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
- Trình bày sơ đồ vector các thực thể `branches`, `areas`, `dining_tables`, `reservations`, `dining_sessions`, `customers`, `promotions`, `orders`, `order_items`, `approval_requests`, `cash_sessions`, `payments`, `payment_tenders`, `refunds`, `sepay_webhook_events` kèm quan hệ `1-1` / `1-N`.

#### Slide 21: Sơ đồ ERD Cụm Kho, HR, RBAC & 6 Điểm nhấn Kỹ thuật CSDL
- Trình bày sơ đồ vector các thực thể RBAC (`staffs`, `staff_role_assignments`, `roles`, `permissions`), HR (`hr_employees`, `hr_work_shifts`, `hr_attendance_records`, `hr_attendance_periods`), và Kho (`ingredients`, `recipes`, `branch_inventories`, `inventory_batches`, `suppliers`, `purchase_orders`, `purchase_order_items`, `supplier_payments`, `stock_movements`).
- **6 Điểm nhấn kỹ thuật:** (1) Snapshot & `NUMERIC` · (2) Partial unique index chống trùng ở tầng DB (`uq_cash_sessions_open_cashier`, `uq_orders_web_idempotency`, `1` phiên mở/bàn) · (3) Trigger `audit_logs_no_update` bất biến · (4) Tách `staffs` vs `hr_employees` · (5) Index truy vấn nóng & chỉ mục thời gian cho `DataHousekeepingJob` · (6) Quản lý lược đồ chặt bằng Flyway & `ddl-auto: validate`.

---

## PHẦN 5: KIỂM THỬ (SLIDE 22 – SLIDE 23)

#### Slide 22: Chiến lược Kiểm thử & Kết quả Tổng hợp
- **Môi trường kiểm thử thực tế:** Toàn bộ integration test Backend chạy trên **PostgreSQL 16 thật** ở schema cô lập `savoris_test` (Flyway dựng sạch lược đồ trước mỗi lượt test, không dùng mock H2).
- **Kết quả hiện tại:**
  - **Backend (`.\mvnw.cmd -B test`):** **54 file test / 220 test case → 219 PASS, 0 FAIL, 0 ERROR, 1 SKIP có chủ đích (`PeakLoadTest`)**.
  - **Frontend (`vitest` + `oxlint` + `tsc` + `vite build`):** **39 file test → 153/153 PASS**, `oxlint` **0 lỗi**, `typecheck` **0 lỗi**, `vite build` **thành công**; bộ E2E Playwright (`e2e/admin-roles.spec.ts`).
- **8 Nhóm Backend Test (54 file):** Bảo mật & RBAC (9) · Kiểm toán theo role (5) · POS & Đặt bàn (6) · Mang về, SePay & SSE (5) · KDS Bếp/Bar & Kho FEFO (7, gồm `BeverageKdsWorkflowTest`) · Thanh toán & Waitlist (4) · Public, Hội viên & CSKH (6) · HR & Housekeeping (2) + các lớp nền tảng.

#### Slide 23: Danh mục 12 Test Case Tiêu biểu

| Mã TC | Phân hệ | Kịch bản kiểm thử | Kết quả kỳ vọng & Thực tế |
|---|---|---|---|
| **TC-01** | JWT 3 miền | Dùng token `CUSTOMER` / `EMPLOYEE` gọi `/orders/manage` | Chặn `403 FORBIDDEN` (**Pass**) |
| **TC-02** | RBAC Scope | `CASHIER` CN01 thao tác đơn của CN02 | Chặn `403` qua `BranchAccessGuard` (**Pass**) |
| **TC-03** | RBAC KDS | `KITCHEN` lấy danh sách thực đơn chi nhánh | `200 OK`, toàn bộ trường giá bị xóa trắng (**Pass**) |
| **TC-04** | Mật khẩu | Tài khoản `mustChangePassword = true` gọi API nghiệp vụ | `PasswordChangeGate` chặn tới khi đổi MK mạnh (**Pass**) |
| **TC-05** | Đặt bàn | 2 request đồng thời đặt chỗ cuối cùng của khung giờ | Khóa dòng CN: 1 thành công, 1 trả `409` (**Pass**) |
| **TC-06** | POS & Két | Tạo đơn khi chưa mở ca; mở 2 ca két cùng thu ngân | Từ chối tạo đơn; DB chặn tối đa 1 ca mở/người (**Pass**) |
| **TC-07** | KDS 2 trạm | Đơn gồm món ăn + đồ uống; 2 người bấm `start` cùng lúc | Định tuyến đúng `KITCHEN`/`BAR`; CAS 1 nhận & trừ FEFO (**Pass**) |
| **TC-08** | Duyệt 2 cấp | Quản lý tự gọi `approve` cho yêu cầu giảm `>10%` của mình | `ApprovalPolicy.canDecide()` trả `false` -> `403` (**Pass**) |
| **TC-09** | Thanh toán | Gửi 2 lần `POST /payments` cùng `Idempotency-Key` (Split) | Chỉ ghi 1 `payments` + 2 `payment_tenders` (**Pass**) |
| **TC-10** | SePay & Web | SePay gửi trùng `sepay_tx_id`; tiền về muộn sau hủy `30p` | Chống replay `sepay_webhook_events`; gắn `refund_due_at` (**Pass**) |
| **TC-11** | Kho & Lãi | Nhập 2 lô khác giá -> bán -> báo hủy `WASTE` -> xem `/reports` | Giá BQ chuẩn; `grossProfit = Net - COGS - WASTE` (**Pass**) |
| **TC-12** | HR & Dọn rác | Tăng lương sau chốt công; nghỉ việc; chạy `HousekeepingJob` | Kỳ cũ giữ snapshot; khóa `/nhan-vien`; giữ `audit_logs` (**Pass**) |

---

## TỔNG KẾT & CHUYỂN SANG PHẦN 6: DEMO SẢN PHẨM THỰC TẾ (SLIDE 24 – SLIDE 25)

#### Slide 24: Tổng kết Kết quả đạt được & Hướng phát triển
- **Kết quả đạt được:** Hoàn thiện nền tảng vận hành chuỗi nhà hàng khép kín, bảo mật 3 miền JWT RS256, 40 quyền theo phạm vi, SSE sau commit, 52 bảng PostgreSQL (`554` cột), `219/220` BE test & `153/153` FE test đạt chuẩn.
- **Hạn chế & Hướng phát triển mở rộng:** Tích hợp SMS/Zalo OA & OTP; Đặt cọc đặt bàn online & hoàn điểm theo tỷ lệ; Quy đổi đa đơn vị tính kho & chi phí cố định; Kết nối API LLM và mở rộng bộ Playwright E2E.

#### Slide 25: Phần 6 — Demo Sản phẩm Thực tế
- **5 Kịch bản trình diễn trực tiếp (`http://localhost:5173`):** (1) Website khách đặt mang về & VietQR -> SSE về POS; (2) `thungan` mở ca & gọi món ↔ `daubep` lọc trạm Bếp/Bar, nhận làm trừ FEFO & báo xong; (3) Phê duyệt giảm giá `20%` (`quanly`) & thu tiền Split Tender + trả bàn; (4) Kho FEFO, Chấm công HR & cổng `/nhan-vien`; (5) `admin` xem Dashboard chuỗi, Báo cáo Lợi nhuận gộp & Audit Log.
- **Tài khoản mẫu (Mật khẩu chung `Savoris@Dev2026`):** `admin` (`OWNER`), `quanly` (`BRANCH_MANAGER`), `thungan` (`CASHIER`), `daubep` (`KITCHEN`), Khách `0910000001`.
