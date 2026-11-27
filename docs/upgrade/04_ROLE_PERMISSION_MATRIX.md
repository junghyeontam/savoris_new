# Role & Permission Matrix

## Hiện trạng đã chạy

Nguồn sự thật hiện tại là `RolePermissions.java`; mỗi `StaffEntity` chỉ có một role và một `branchId`.

| Role hiện tại | Scope | Quyền chính |
|---|---|---|
| OWNER | Toàn chuỗi | dashboard/report, branch/staff/menu, audit, payment view/settings; không vận hành POS/KDS |
| ACCOUNTANT | Toàn chuỗi | report/export, payment/price/menu read |
| BRANCH_MANAGER | Một branch | reservation, floor, approval, kitchen view, menu availability, staff/shift/stock |
| HOST | Một branch | reservation, seating, table assign, customer/menu read |
| WAITER | Bàn được giao | own floor/order, take order, bill/void request, serve |
| CASHIER | Một branch | order/floor read, payment, discount, refund request, cash session |
| KITCHEN | Một branch/station | kitchen work, availability; không price/payment |
| BAR | Một branch/station | giống kitchen, lọc station |

## Khoảng cách mục tiêu

- Thiếu SUPER_ADMIN, CHAIN_MANAGER/AREA_MANAGER, INVENTORY_STAFF, HR_MANAGER, MARKETING_STAFF và mô hình CUSTOMER.
- Không thêm enum role đơn thuần. Cần assignment: `(staff, role, scope_type, scope_id, valid_from, valid_to, status)`.
- Permission phải lấy từ cùng assignment đã tạo scope. Không union permission toàn cục rồi dùng ở branch khác.

Ví dụ bắt buộc cần test: WAITER tại branch A + CASHIER tại branch B chỉ có `PAYMENT_TAKE` khi resource thuộc B; tại A chỉ có quyền waiter.

## Permission mục tiêu ưu tiên Phase 1

Giữ tương thích authority hiện tại trong lúc chuyển đổi và bổ sung action granularity: `reservation.create/confirm/checkin/cancel`, `order.create/update/submit/item.serve/item.cancel`, `payment.create/confirm/refund.request/refund.approve`, `inventory.receive/issue/adjust/adjust.approve`, `staff.view/update`, `role.assign`, `audit.view`.

Frontend dùng permissions để trình bày; backend controller + service + query scope là nơi quyết định quyền cuối cùng.
