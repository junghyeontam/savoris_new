# 09 – ENDPOINT POLICY CONTRACT

Sinh từ mã nguồn ngày 2026-11-24 bằng quét tĩnh controller + service (`@PreAuthorize` và việc gọi `BranchAccessGuard` trong luồng xử lý, tối đa 3 tầng gọi). Tổng: **174** endpoint.

## Quy ước

- **BRANCH-GUARD**: service gọi `BranchAccessGuard.check/scope/checkAny/checkGlobal(..., Permission)`. Quyền và chi nhánh phải đến từ **cùng một** assignment.
- **GLOBAL-ONLY**: `Can.*_CHAIN`. Quyền phải đến từ assignment phạm vi GLOBAL (`Authz.global`). Quyền gắn ở một chi nhánh không đủ.
- **OWN**: chỉ dữ liệu của chính người gọi (lọc theo staffId trong service).
- **PUBLIC**: không cần đăng nhập, xem `SecurityConfig`.
- **CHAIN-SHARED**: dữ liệu dùng chung toàn chuỗi theo thiết kế (danh mục/khách hàng); chỉ `@PreAuthorize`.
- **REVIEW**: chưa phân loại được tự động.

## Tổng hợp

| Loại | Số endpoint |
|---|---:|
| BRANCH-GUARD | 116 |
| CHAIN-SHARED (CRM) | 6 |
| CHAIN-SHARED (catalog read / policy) | 15 |
| GLOBAL-ONLY | 23 |
| OWN | 6 |
| PUBLIC | 8 |

## Quyết định nghiệp vụ còn mở

- **Nhà cung cấp** (`POST/PUT /suppliers`, `/deactivate`): **ĐÃ CHỐT 2026-11-25 (chủ dự án): giữ danh mục dùng chung**; quản lý chi nhánh có `STOCK_MANAGE` được tạo/sửa/ngừng cho cả chuỗi. Mọi thay đổi phải có audit.
- **Khách hàng** (`/customers/*` trừ xóa): CRM dùng chung toàn chuỗi, nhân viên chi nhánh có `CUSTOMER_MANAGE` tạo/sửa được. Xóa đã chuyển sang GLOBAL-ONLY và có audit (`CUSTOMER_DELETED`).
- **`GET /orders/customer/{id}`**: nhân viên đa chi nhánh bị từ chối (fail-closed) vì endpoint không có bộ chọn chi nhánh.
- **Trạm bếp/bar** (`KitchenServiceImpl.getQueue`): bộ lọc hiển thị lấy theo vai trò chính (`staffs.role`), không theo assignment tại chi nhánh. Không phải lỗ hổng (đã có `KITCHEN_VIEW` tại chi nhánh), nhưng sai UX với nhân viên KITCHEN@A + BAR@B.

## Bổ sung sau khi sinh bảng (2026-11-25)

| Method | Path | @PreAuthorize | Loại |
|---|---|---|---|
| POST | `/public/support-tickets` | - | PUBLIC (giới hạn 3 yêu cầu chưa xong / SĐT) |
| GET, POST | `/public/support-tickets/{referenceCode}/messages` | - | PUBLIC + token sở hữu (`X-Support-Token`) |
| GET | `/support-tickets` | SUPPORT_HANDLE | BRANCH-GUARD (chi nhánh có SUPPORT_HANDLE + yêu cầu chưa có chi nhánh) |
| GET, POST | `/support-tickets/{ticketId}/messages` | SUPPORT_HANDLE | BRANCH-GUARD |
| PATCH | `/support-tickets/{ticketId}` | SUPPORT_HANDLE | BRANCH-GUARD + audit |
| GET, POST, DELETE | `/staff/{staffId}/assignments...` | -, STAFF_MANAGE | BRANCH-GUARD (RoleAssignmentServiceImpl) |
| GET | `/branches/{branchId}/opening-hours`, `/closures`, `/reservation-policy` | - | BRANCH-GUARD (BRANCH_SETTINGS hoặc RESERVATION_VIEW tại chi nhánh) |
| PUT, POST, DELETE | `/branches/{branchId}/opening-hours`, `/closures...`, `/reservation-policy` | BRANCH_SETTINGS | BRANCH-GUARD + audit |
| PUT | `/reservations/{id}/reject`, `/check-in` | RESERVATION_MANAGE | BRANCH-GUARD + lịch sử trạng thái |
| PUT | `/reservations/{id}/table` | TABLE_ASSIGN | BRANCH-GUARD + audit |
| GET | `/reservations/{id}/history` | RESERVATION_VIEW | BRANCH-GUARD |
| GET | `/branches/{branchId}/dining-sessions`, `/dining-sessions/{id}` | FLOOR_VIEW | BRANCH-GUARD |
| POST | `/tables/{tableId}/dining-session`, `/dining-sessions/{id}/close` | FLOOR_MANAGE | BRANCH-GUARD + audit |
| PUT | `/payments/{paymentId}/refund` (thêm `amount`) | REFUND_REQUEST | BRANCH-GUARD + khóa order + không vượt số còn hoàn được |
| GET | `/payments/{paymentId}/refunds` | PAYMENT_VIEW | BRANCH-GUARD |
| PUT | `/payments/refunds/{refundId}/complete`, `/fail` | PAYMENT_TAKE | BRANCH-GUARD + audit |
| POST | `/payments` (header `Idempotency-Key`) | PAYMENT_TAKE | BRANCH-GUARD + idempotency theo nhân viên |
| GET | `/payments/orders/{orderId}/vietqr` | PAYMENT_TAKE | BRANCH-GUARD + kiểm tra số tiền server-side |
| POST | `/orders/{orderId}/split` | FLOOR_MANAGE / ORDER_TAKE / PAYMENT_TAKE | BRANCH-GUARD + bàn của mình + audit |
| PUT | `/kitchen/items/{itemId}/issue` | KITCHEN_WORK | BRANCH-GUARD + audit |
| PUT | `/kitchen/items/{itemId}/issue/resolve` | KITCHEN_WORK / SERVE | BRANCH-GUARD + audit |

Mọi endpoint có xác thực (trừ `GET /auth/me`, `PUT /auth/me/password`, `POST /auth/logout`) còn đi qua `PasswordChangeGate`.

## Bảng chi tiết

| Method | Path | @PreAuthorize | Controller | Loại |
|---|---|---|---|---|
| GET | `/approvals` | APPROVAL_VIEW | Approval | BRANCH-GUARD |
| GET | `/approvals/mine` | - | Approval | OWN |
| PUT | `/approvals/{id}/approve` | APPROVAL_DECIDE | Approval | BRANCH-GUARD |
| PUT | `/approvals/{id}/reject` | APPROVAL_DECIDE | Approval | BRANCH-GUARD |
| GET | `/approvals/events` | - | Approval | BRANCH-GUARD |
| GET | `/audit-logs` | AUDIT_VIEW | AuditLog | BRANCH-GUARD |
| POST | `/auth/login` | - | Auth | PUBLIC |
| POST | `/auth/refresh` | - | Auth | PUBLIC |
| POST | `/auth/logout` | - | Auth | PUBLIC |
| GET | `/auth/me` | - | Auth | OWN |
| PUT | `/auth/me/password` | - | Auth | OWN |
| POST | `/branches` | BRANCH_MANAGE_CHAIN | Branch | GLOBAL-ONLY |
| GET | `/branches/{branchId}` | - | Branch | CHAIN-SHARED (catalog read / policy) |
| PUT | `/branches/{branchId}` | BRANCH_MANAGE | Branch | BRANCH-GUARD |
| DELETE | `/branches/{branchId}` | BRANCH_MANAGE | Branch | BRANCH-GUARD |
| GET | `/branches` | - | Branch | BRANCH-GUARD |
| GET | `/branches/search` | - | Branch | CHAIN-SHARED (catalog read / policy) |
| PUT | `/branches/{branchId}/status` | BRANCH_MANAGE | Branch | BRANCH-GUARD |
| PUT | `/branches/{branchId}/manager` | BRANCH_MANAGE | Branch | BRANCH-GUARD |
| GET | `/branches/{branchId}/menu` | MENU_VIEW | BranchMenu | BRANCH-GUARD |
| PUT | `/branches/{branchId}/menu/{menuItemId}/availability` | MENU_AVAILABILITY | BranchMenu | BRANCH-GUARD |
| PUT | `/branches/{branchId}/menu/{menuItemId}/price` | MENU_MANAGE | BranchMenu | BRANCH-GUARD |
| POST | `/customers` | CUSTOMER_MANAGE | Customer | CHAIN-SHARED (CRM) |
| GET | `/customers/{customerId}` | CUSTOMER_MANAGE | Customer | CHAIN-SHARED (CRM) |
| PUT | `/customers/{customerId}` | CUSTOMER_MANAGE | Customer | CHAIN-SHARED (CRM) |
| DELETE | `/customers/{customerId}` | STAFF_MANAGE_CHAIN | Customer | GLOBAL-ONLY |
| GET | `/customers/search` | CUSTOMER_MANAGE | Customer | CHAIN-SHARED (CRM) |
| GET | `/customers/by-phone` | CUSTOMER_MANAGE | Customer | CHAIN-SHARED (CRM) |
| GET | `/customers/{customerId}/points` | CUSTOMER_MANAGE | Customer | CHAIN-SHARED (CRM) |
| GET | `/dashboard/chain` | DASHBOARD_VIEW + " and " + Can.CHAIN_SCOPE | Dashboard | BRANCH-GUARD |
| GET | `/dashboard/overview` | DASHBOARD_VIEW | Dashboard | BRANCH-GUARD |
| GET | `/dashboard/alerts` | DASHBOARD_VIEW | Dashboard | BRANCH-GUARD |
| GET | `/reports/revenue` | REPORT_VIEW | Dashboard | BRANCH-GUARD |
| GET | `/menu-items/{itemId}/branches` | MENU_MANAGE_CHAIN | DishBranch | GLOBAL-ONLY |
| PUT | `/menu-items/{itemId}/branches` | MENU_MANAGE_CHAIN | DishBranch | GLOBAL-ONLY |
| GET | `/menu-items/branch-exclusions` | MENU_MANAGE_CHAIN | DishBranch | GLOBAL-ONLY |
| GET | `/public/images/transfer-qr/{branchId}` | - | GuestTakeaway | BRANCH-GUARD |
| GET | `/public/branches` | - | GuestTakeaway | BRANCH-GUARD |
| GET | `/public/branches/{branchId}/menu` | - | GuestTakeaway | PUBLIC |
| POST | `/public/takeaway-orders` | - | GuestTakeaway | BRANCH-GUARD |
| POST | `/public/takeaway-orders/{token}/transferred` | - | GuestTakeaway | BRANCH-GUARD |
| GET | `/public/push/public-key` | - | GuestTakeaway | PUBLIC |
| POST | `/public/takeaway-orders/{token}/push-subscriptions` | - | GuestTakeaway | PUBLIC |
| GET | `/public/takeaway-orders/{token}` | - | GuestTakeaway | BRANCH-GUARD |
| POST | `/images` | MENU_MANAGE_CHAIN | Image | GLOBAL-ONLY |
| GET | `/inventory/branch/{branchId}/ingredient/{ingredientId}` | STOCK_READ | Inventory | BRANCH-GUARD |
| PUT | `/inventory/branch/{branchId}/ingredient/{ingredientId}` | STOCK_MANAGE | Inventory | BRANCH-GUARD |
| POST | `/inventory/branch/{branchId}/import` | STOCK_MANAGE | Inventory | BRANCH-GUARD |
| GET | `/inventory/branch/{branchId}` | STOCK_READ | Inventory | BRANCH-GUARD |
| GET | `/inventory/branch/{branchId}/low-stock` | STOCK_READ | Inventory | BRANCH-GUARD |
| GET | `/kitchen/branches/{branchId}/events` | KITCHEN_VIEW | Kitchen | BRANCH-GUARD |
| GET | `/kitchen/branches/{branchId}/queue` | KITCHEN_VIEW | Kitchen | BRANCH-GUARD |
| GET | `/kitchen/branches/{branchId}/void-queue` | KITCHEN_VIEW | Kitchen | BRANCH-GUARD |
| GET | `/kitchen/branches/{branchId}/load` | KITCHEN_VIEW | Kitchen | BRANCH-GUARD |
| PUT | `/kitchen/items/{itemId}/start` | KITCHEN_WORK | Kitchen | BRANCH-GUARD |
| PUT | `/kitchen/items/{itemId}/ready` | KITCHEN_WORK | Kitchen | BRANCH-GUARD |
| PUT | `/kitchen/items/{itemId}/served` | SERVE | Kitchen | BRANCH-GUARD |
| GET | `/live/branches/{branchId}/events` | - | Live | BRANCH-GUARD |
| POST | `/menu-categories` | MENU_MANAGE_CHAIN | MenuCategory | GLOBAL-ONLY |
| GET | `/menu-categories/{categoryId}` | - | MenuCategory | CHAIN-SHARED (catalog read / policy) |
| PUT | `/menu-categories/{categoryId}` | MENU_MANAGE_CHAIN | MenuCategory | GLOBAL-ONLY |
| DELETE | `/menu-categories/{categoryId}` | MENU_MANAGE_CHAIN | MenuCategory | GLOBAL-ONLY |
| GET | `/menu-categories/search` | - | MenuCategory | CHAIN-SHARED (catalog read / policy) |
| POST | `/menu-items` | MENU_MANAGE_CHAIN | MenuItem | GLOBAL-ONLY |
| GET | `/menu-items/{itemId}` | MENU_VIEW | MenuItem | CHAIN-SHARED (catalog read / policy) |
| PUT | `/menu-items/{itemId}` | MENU_MANAGE_CHAIN | MenuItem | GLOBAL-ONLY |
| DELETE | `/menu-items/{itemId}` | MENU_MANAGE_CHAIN | MenuItem | GLOBAL-ONLY |
| GET | `/menu-items/category/{categoryId}` | MENU_VIEW | MenuItem | CHAIN-SHARED (catalog read / policy) |
| GET | `/menu-items/search` | MENU_VIEW | MenuItem | CHAIN-SHARED (catalog read / policy) |
| POST | `/orders` | ORDER_TAKE | Order | BRANCH-GUARD |
| GET | `/orders/{orderId}` | ORDER_VIEW | Order | BRANCH-GUARD |
| PUT | `/orders/{orderId}/complete` | PAYMENT_TAKE | Order | BRANCH-GUARD |
| PUT | `/orders/{orderId}/cancel` | ORDER_CANCEL | Order | BRANCH-GUARD |
| GET | `/orders/branch/{branchId}` | ORDER_VIEW | Order | BRANCH-GUARD |
| GET | `/orders/branch/{branchId}/refunds-due` | PAYMENT_TAKE | Order | BRANCH-GUARD |
| PUT | `/orders/{orderId}/refund-settled` | PAYMENT_TAKE | Order | BRANCH-GUARD |
| GET | `/orders/customer/{customerId}` | ORDER_VIEW | Order | BRANCH-GUARD |
| POST | `/orders/{orderId}/items` | ORDER_TAKE | Order | BRANCH-GUARD |
| PUT | `/orders/{orderId}/items/{itemId}/cancel` | ORDER_TAKE | Order | BRANCH-GUARD |
| PUT | `/orders/{orderId}/items/{itemId}/void-request` | VOID_REQUEST | Order | BRANCH-GUARD |
| PUT | `/orders/{orderId}/request-bill` | BILL_REQUEST | Order | BRANCH-GUARD |
| PUT | `/orders/{orderId}/discount` | DISCOUNT_APPLY | Order | BRANCH-GUARD |
| PUT | `/orders/{orderId}/promotion` | DISCOUNT_APPLY | Order | BRANCH-GUARD |
| PUT | `/orders/{orderId}/move-table` | ORDER_MOVE | Order | BRANCH-GUARD |
| PUT | `/orders/{orderId}/merge` | ORDER_MOVE | Order | BRANCH-GUARD |
| POST | `/payments` | PAYMENT_TAKE | Payment | BRANCH-GUARD |
| GET | `/payments` | PAYMENT_VIEW | Payment | BRANCH-GUARD |
| GET | `/payments/{paymentId}` | PAYMENT_VIEW | Payment | BRANCH-GUARD |
| GET | `/payments/order/{orderId}` | PAYMENT_VIEW | Payment | BRANCH-GUARD |
| GET | `/payments/orders/{orderId}/vietqr` | PAYMENT_TAKE | Payment | BRANCH-GUARD |
| PUT | `/payments/{paymentId}/refund` | REFUND_REQUEST | Payment | BRANCH-GUARD |
| GET | `/payments/cash-session` | CASH_SESSION | Payment | BRANCH-GUARD |
| POST | `/payments/cash-session` | CASH_SESSION | Payment | BRANCH-GUARD |
| PUT | `/payments/cash-session/close` | CASH_SESSION | Payment | BRANCH-GUARD |
| GET | `/payments/cash-sessions` | PAYMENT_VIEW | Payment | BRANCH-GUARD |
| POST | `/promotions` | MENU_MANAGE_CHAIN | Promotion | GLOBAL-ONLY |
| PUT | `/promotions/{promotionId}` | MENU_MANAGE_CHAIN | Promotion | GLOBAL-ONLY |
| PUT | `/promotions/{promotionId}/deactivate` | MENU_MANAGE_CHAIN | Promotion | GLOBAL-ONLY |
| GET | `/promotions` | DISCOUNT_CODES | Promotion | CHAIN-SHARED (catalog read / policy) |
| GET | `/promotions/check` | DISCOUNT_CODES | Promotion | BRANCH-GUARD |
| GET | `/public/menu` | - | PublicMenu | PUBLIC |
| POST | `/suppliers` | STOCK_MANAGE | Purchasing | CHAIN-SHARED (catalog read / policy) |
| PUT | `/suppliers/{supplierId}` | STOCK_MANAGE | Purchasing | CHAIN-SHARED (catalog read / policy) |
| PUT | `/suppliers/{supplierId}/deactivate` | STOCK_MANAGE | Purchasing | CHAIN-SHARED (catalog read / policy) |
| GET | `/suppliers` | STOCK_MANAGE | Purchasing | CHAIN-SHARED (catalog read / policy) |
| POST | `/ingredients` | MENU_MANAGE_CHAIN | Purchasing | GLOBAL-ONLY |
| GET | `/ingredients` | STOCK_READ | Purchasing | CHAIN-SHARED (catalog read / policy) |
| POST | `/purchase-orders` | STOCK_MANAGE | Purchasing | BRANCH-GUARD |
| GET | `/purchase-orders/{purchaseOrderId}` | STOCK_MANAGE | Purchasing | BRANCH-GUARD |
| GET | `/purchase-orders/branch/{branchId}` | STOCK_MANAGE | Purchasing | BRANCH-GUARD |
| PUT | `/purchase-orders/{purchaseOrderId}/order` | STOCK_MANAGE | Purchasing | BRANCH-GUARD |
| PUT | `/purchase-orders/{purchaseOrderId}/receive` | STOCK_MANAGE | Purchasing | BRANCH-GUARD |
| PUT | `/purchase-orders/{purchaseOrderId}/cancel` | STOCK_MANAGE | Purchasing | BRANCH-GUARD |
| GET | `/menu-items/{menuItemId}/recipe` | STOCK_READ | Recipe | CHAIN-SHARED (catalog read / policy) |
| PUT | `/menu-items/{menuItemId}/recipe` | MENU_MANAGE_CHAIN | Recipe | GLOBAL-ONLY |
| GET | `/reservations/events` | RESERVATION_VIEW_CHAIN | Reservation | BRANCH-GUARD |
| GET | `/reservations/branch/{branchId}/events` | RESERVATION_VIEW | Reservation | BRANCH-GUARD |
| POST | `/reservations` | RESERVATION_MANAGE | Reservation | BRANCH-GUARD |
| GET | `/reservations/{reservationId}` | RESERVATION_VIEW | Reservation | BRANCH-GUARD |
| PUT | `/reservations/{reservationId}/confirm` | RESERVATION_MANAGE | Reservation | BRANCH-GUARD |
| PUT | `/reservations/{reservationId}/cancel` | RESERVATION_MANAGE | Reservation | BRANCH-GUARD |
| PUT | `/reservations/{reservationId}/no-show` | RESERVATION_MANAGE | Reservation | BRANCH-GUARD |
| GET | `/reservations/branch/{branchId}` | RESERVATION_VIEW | Reservation | BRANCH-GUARD |
| GET | `/reservations` | RESERVATION_VIEW_CHAIN | Reservation | BRANCH-GUARD |
| GET | `/reservations/customer/{customerId}` | RESERVATION_VIEW | Reservation | BRANCH-GUARD |
| GET | `/reservations/guest/slots` | - | Reservation | PUBLIC |
| POST | `/reservations/guest` | - | Reservation | BRANCH-GUARD |
| PUT | `/reservations/{reservationId}` | RESERVATION_MANAGE | Reservation | BRANCH-GUARD |
| PUT | `/reservations/{reservationId}/seat` | RESERVATION_MANAGE | Reservation | BRANCH-GUARD |
| GET | `/staff/{staffId}/assignments` | - | RoleAssignment | BRANCH-GUARD |
| POST | `/staff/{staffId}/assignments` | STAFF_MANAGE | RoleAssignment | BRANCH-GUARD |
| DELETE | `/staff/{staffId}/assignments/{assignmentId}` | STAFF_MANAGE | RoleAssignment | BRANCH-GUARD |
| POST | `/public/sepay/webhook` | - | SepayWebhook | BRANCH-GUARD |
| GET | `/settings/bank-account` | PAYMENT_SETTINGS_CHAIN | Setting | GLOBAL-ONLY |
| PUT | `/settings/bank-account` | PAYMENT_SETTINGS_CHAIN | Setting | GLOBAL-ONLY |
| GET | `/settings/branches/{branchId}/bank-account` | PAYMENT_SETTINGS | Setting | BRANCH-GUARD |
| PUT | `/settings/branches/{branchId}/bank-account` | PAYMENT_SETTINGS | Setting | BRANCH-GUARD |
| GET | `/settings/transfer-qr` | PAYMENT_SETTINGS_CHAIN | Setting | GLOBAL-ONLY |
| PUT | `/settings/transfer-qr` | PAYMENT_SETTINGS_CHAIN | Setting | GLOBAL-ONLY |
| PUT | `/settings/transfer-qr/image` | PAYMENT_SETTINGS_CHAIN | Setting | GLOBAL-ONLY |
| GET | `/settings/branches/{branchId}/transfer-qr` | PAYMENT_SETTINGS | Setting | BRANCH-GUARD |
| PUT | `/settings/branches/{branchId}/transfer-qr` | PAYMENT_SETTINGS | Setting | BRANCH-GUARD |
| PUT | `/settings/branches/{branchId}/transfer-qr/image` | PAYMENT_SETTINGS | Setting | BRANCH-GUARD |
| GET | `/settings/vat` | - | Setting | CHAIN-SHARED (catalog read / policy) |
| PUT | `/settings/vat` | BRANCH_MANAGE_CHAIN | Setting | GLOBAL-ONLY |
| POST | `/branches/{branchId}/shifts` | SHIFT_MANAGE | Shift | BRANCH-GUARD |
| GET | `/branches/{branchId}/shifts` | SHIFT_MANAGE | Shift | BRANCH-GUARD |
| POST | `/shifts/{shiftId}/assignments` | SHIFT_MANAGE | Shift | BRANCH-GUARD |
| DELETE | `/shift-assignments/{assignmentId}` | SHIFT_MANAGE | Shift | BRANCH-GUARD |
| GET | `/branches/{branchId}/schedule` | SHIFT_MANAGE | Shift | BRANCH-GUARD |
| GET | `/shifts/me` | - | Shift | OWN |
| PUT | `/shift-assignments/{assignmentId}/check-in` | - | Shift | OWN |
| PUT | `/shift-assignments/{assignmentId}/check-out` | - | Shift | OWN |
| GET | `/branches/{branchId}/timesheet` | SHIFT_MANAGE | Shift | BRANCH-GUARD |
| POST | `/staff` | STAFF_MANAGE | Staff | BRANCH-GUARD |
| GET | `/staff/{staffId}` | - | Staff | BRANCH-GUARD |
| PUT | `/staff/{staffId}` | STAFF_MANAGE | Staff | BRANCH-GUARD |
| DELETE | `/staff/{staffId}` | STAFF_MANAGE | Staff | BRANCH-GUARD |
| GET | `/staff/branch/{branchId}` | STAFF_VIEW | Staff | BRANCH-GUARD |
| GET | `/staff/search` | STAFF_VIEW | Staff | BRANCH-GUARD |
| GET | `/staff` | STAFF_VIEW | Staff | BRANCH-GUARD |
| PUT | `/staff/{staffId}/lock` | STAFF_MANAGE | Staff | BRANCH-GUARD |
| PUT | `/staff/{staffId}/unlock` | STAFF_MANAGE | Staff | BRANCH-GUARD |
| PUT | `/staff/{staffId}/password` | STAFF_MANAGE | Staff | BRANCH-GUARD |
| GET | `/branches/{branchId}/tables` | FLOOR_VIEW | Table | BRANCH-GUARD |
| GET | `/branches/{branchId}/areas` | FLOOR_VIEW | Table | BRANCH-GUARD |
| POST | `/branches/{branchId}/areas` | FLOOR_LAYOUT | Table | BRANCH-GUARD |
| PUT | `/areas/{areaId}` | FLOOR_LAYOUT | Table | BRANCH-GUARD |
| DELETE | `/areas/{areaId}` | FLOOR_LAYOUT | Table | BRANCH-GUARD |
| POST | `/areas/{areaId}/tables` | FLOOR_LAYOUT | Table | BRANCH-GUARD |
| PUT | `/tables/{tableId}` | FLOOR_LAYOUT | Table | BRANCH-GUARD |
| DELETE | `/tables/{tableId}` | FLOOR_LAYOUT | Table | BRANCH-GUARD |
| PUT | `/tables/{tableId}/assignee` | TABLE_ASSIGN | Table | BRANCH-GUARD |
| PUT | `/tables/{tableId}/status` | TABLE_STATE | Table | BRANCH-GUARD |
| GET | `/branches/{branchId}/waiters` | TABLE_ASSIGN | Table | BRANCH-GUARD |
| POST | `/customer/auth/register` | - | CustomerAuth | PUBLIC |
| POST | `/customer/auth/login` | - | CustomerAuth | PUBLIC |
| GET | `/customer/me` | ROLE_CUSTOMER | CustomerAuth | CUSTOMER-OWN |
| PUT | `/customer/me` | ROLE_CUSTOMER | CustomerAuth | CUSTOMER-OWN |
| PUT | `/customer/me/password` | ROLE_CUSTOMER | CustomerAuth | CUSTOMER-OWN |
| GET | `/customer/me/reservations` | ROLE_CUSTOMER | CustomerAuth | CUSTOMER-OWN |
| GET | `/customer/me/orders` | ROLE_CUSTOMER | CustomerAuth | CUSTOMER-OWN |
| GET | `/public/reviews/summary` | - | DishReview | PUBLIC |
| GET | `/public/reviews/dish/{menuItemId}` | - | DishReview | PUBLIC |
| POST | `/customer/reviews` | ROLE_CUSTOMER | DishReview | CUSTOMER-OWN |
| DELETE | `/customer/reviews/{reviewId}` | ROLE_CUSTOMER | DishReview | CUSTOMER-OWN |
| GET | `/reviews` | MENU_MANAGE_CHAIN | DishReview | GLOBAL-ONLY |
| PATCH | `/reviews/{reviewId}/visibility` | MENU_MANAGE_CHAIN | DishReview | GLOBAL-ONLY |
