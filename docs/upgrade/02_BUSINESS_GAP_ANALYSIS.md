# Business Gap Analysis

Ký hiệu: COMPLETED chỉ dùng khi có code và test; PARTIAL là có luồng nhưng thiếu phần quan trọng; MISSING là chưa có; BROKEN là giao diện/API không khớp; UNVERIFIED là có code nhưng chưa đủ bằng chứng.

| Năng lực | Trạng thái | Ưu tiên | Bằng chứng / khoảng trống |
|---|---|---:|---|
| Staff login, refresh, logout, revoke | COMPLETED | P0 | `AuthServiceImpl`, JWT filter, security tests |
| RBAC theo permission | PARTIAL | P0/P1 | Permission chạy được nhưng grants hardcode, chỉ một role/staff |
| Cross-branch isolation | PARTIAL | P0 | `BranchAccessGuard`, `SecurityRulesTest`; chưa có assignment nhiều branch/scope |
| Audit log | PARTIAL | P1 | Append-only trigger, actor/note; coverage hành động chưa đầy đủ |
| Quản lý chi nhánh | PARTIAL | P1 | CRUD/status/settings + giờ mở cửa, ngày nghỉ, chính sách đặt bàn (V28, 2026-11-25); region chưa có |
| Menu chung + theo chi nhánh | PARTIAL | P1 | base price + branch availability/price *(topping/modifier đã loại khỏi phạm vi ở V34 theo yêu cầu chủ dự án)*; combo/version/approval giá thiếu |
| Đặt bàn | PARTIAL | P1 | Vòng đời đầy đủ + lịch sử + giữ chỗ có hạn + sức chứa theo thời gian + đồng thời (V28) + danh sách chờ waitlist (V32, có test); còn thiếu đặt cọc, thông báo khách (SMS/email) |
| Floor/table/waiter assignment | COMPLETED | P1 | area/table/status/assignment + MAINTENANCE + dining session riêng (V28, RestaurantCoreTest); tách bàn chưa có *(QR gọi món đã loại khỏi phạm vi)* |
| Order tại bàn | COMPLETED | P1 | create/edit/submit/serve/cancel/bill request + tách hóa đơn (V29) + modifier/topping & phí dịch vụ snapshot (V32, có test) |
| KDS | COMPLETED | P1 | station kitchen/bar, start/ready/serve, SSE, dị ứng, báo sự cố + báo hết món, ưu tiên trễ (V29, OperationsTest) |
| POS/payment | PARTIAL | P1 | cash/card/transfer, cash session có trừ tiền hoàn, hoàn tiền một phần, idempotency (V29), phí dịch vụ cấu hình & thanh toán nhiều phương thức split tender (V32, có test); còn thiếu đặt cọc, cổng thanh toán online |
| Approval | PARTIAL | P1 | VOID_ITEM/DISCOUNT/REFUND với vòng đời REQUESTED→APPROVED/REJECTED→EXECUTED/FAILED (V29); thiếu các loại phê duyệt khác |
| Takeaway | PARTIAL | P1 | public menu/order/tracking/transfer flow có; customer identity, cart persistence và delivery thiếu |
| QR ordering | OUT OF SCOPE | — | V21 đã gỡ QR gọi món tại bàn; chủ dự án xác nhận không triển khai tính năng này |
| Customer account | COMPLETED | P2 | V33 customer JWT riêng (`CUSTOMER_ACCESS`) cách ly với staff, đăng ký/đăng nhập SĐT + mật khẩu, kế thừa lịch sử/điểm/hạng, `/tai-khoan` dark fine-dining (CustomerAuthAndReviewTest + FE test) |
| Support ticket | COMPLETED | P1 | V26 `support_tickets`/`support_messages` + token hash + hộp thư `/admin/support` (SupportTicketTest + FE SupportInbox.test) |
| Inventory | PARTIAL | P1 | balance/movement/recipe consumption + giá vốn bình quân, lô/HSD FEFO, báo hủy, snapshot giá vốn món (V30, InventorySupplyAndProfitTest); quy đổi đa đơn vị & giữ kho tạm chưa có |
| Purchase/supplier | PARTIAL | P2 | supplier/PO/nhận hàng từng phần & công nợ NCC AP (V30, InventorySupplyAndProfitTest); phiếu yêu cầu mua hàng (PR) & duyệt vượt hạn mức thiếu |
| Stock transfer | COMPLETED | P2 | V30 `stock_transfers` (`REQUESTED→APPROVED→IN_TRANSIT→RECEIVED/CANCELLED`), trừ FEFO nguồn & cộng giá vốn đích, khóa scope (InventorySupplyAndProfitTest + FE `Stock.tsx`) |
| Employee/HR | PARTIAL | P2 | staff/shift có; employee/user/position/department/leave/transfer tách biệt chưa có |
| Loyalty | PARTIAL | P2 | customer points, point transactions & hạng thành viên BRONZE/SILVER/GOLD/PLATINUM kèm hệ số tích điểm (V31, InventorySupplyAndProfitTest); customer account riêng & hoàn điểm theo tỷ lệ chưa có |
| Promotion | PARTIAL | P2 | promotion/code check có; voucher usage, complex rules và approval lifecycle thiếu |
| Reports/dashboard | PARTIAL | P2 | overview/revenue/report service + báo cáo giá vốn COGS & lợi nhuận gộp `GET /reports/profit` + FE tab Giá vốn & lợi nhuận (V30, InventorySupplyAndProfitTest + ReportsProfit.test); chi phí vận hành ngoài nguyên liệu chưa có |
| Marketing/CMS/review | PARTIAL | P3 | V33 đã có đánh giá món ăn (`dish_reviews`, `verified_purchase`, kiểm duyệt có audit, hiển thị trong `/thuc-don`); CMS bài viết/chiến dịch marketing chưa có |
| Notifications | PARTIAL | P3 | notification/push tồn tại; preference, durable delivery và authorization chưa đủ |

## Phụ thuộc quan trọng

1. Multi-role assignment + scope phải hoàn thành trước khi thêm AREA_MANAGER, HR, marketing hoặc các màn hình tài chính.
2. Dining session và invoice/payment allocation phải ổn định trước split/merge bill và QR ordering.
3. Recipe snapshot + inventory reservation/idempotency phải có trước khi tự động xuất kho theo order.
4. Customer identity/ownership phải có trước lịch sử, voucher cá nhân, review và support ticket có dữ liệu riêng tư.
