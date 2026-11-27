# API Audit & Specification Direction

Base path hiện tại: `/api/v1`. Có 171 request mapping trong 27 controller.

## Nhóm API hiện có

- Public: branch/menu/takeaway tracking, transfer QR, reservation slot/create.
- Auth: login, refresh, logout, current staff, change password.
- Operations: reservations, tables/floor, orders/items, kitchen, payments/cash session.
- Management: branch, staff, menu/category/branch menu, stock/purchase, promotion, settings, report/audit/approval.
- Live: SSE theo branch và module.

## Chuẩn bắt buộc cho thay đổi mới

- Request/response DTO, Bean Validation, không expose entity.
- 400 validation; 401 token; 403 permission/scope; 404 resource; 409 state/concurrency; 500 không stack trace.
- List quản trị dùng pagination/filter/sort có whitelist.
- Resource có branch phải resolve resource trước rồi kiểm tra assignment scope ở service; không tin `branchId` từ client.
- Mutation payment/stock/webhook có idempotency và transaction.
- SSE xác thực lúc subscribe, scope payload và tải lại snapshot sau reconnect.

## Gap hợp đồng

- `/public/support-tickets` và `/support-tickets`: đã có backend (V26, `SupportTicketController`), xem 09_ENDPOINT_POLICY.md.
- Customer auth/profile/history chưa có API.
- OpenAPI/Postman cần sinh/đối chiếu lại sau khi working tree ổn định; collection hiện chứa dữ liệu demo cũ.
- Cần automated endpoint policy inventory để phát hiện mapping nhạy cảm thiếu `@PreAuthorize` hoặc guard service.
