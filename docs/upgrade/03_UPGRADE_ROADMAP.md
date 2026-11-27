# Roadmap nâng cấp

## Phase 0 — Audit & Baseline (đang thực hiện)

- Bảo toàn dirty worktree; ghi kiến trúc, gap, database, API, role matrix và baseline test.
- Nghiệm thu: bộ tài liệu 01–08 + progress có bằng chứng; test report không che blocker.

## Phase 1 — Foundation & Security

1. SEC-001: loại secret/default credential khỏi source, rotate khóa đã lộ, tách profile local/prod.
2. Thiết kế migration additive cho `roles`, `permissions`, `staff_role_assignments`, assignment scope/branch. Giữ cột role hiện tại trong giai đoạn chuyển đổi.
3. Chuyển authority resolution sang assignment hợp lệ trong DB, có hiệu lực thời gian và trạng thái.
4. Tạo `DataScopeGuard` chung; bắt buộc guard ở service/repository cho branch/resource ownership.
5. Contract test endpoint-permission, cross-branch, inactive assignment, multi-role cross-branch và SSE.
6. Chuẩn hóa error response, correlation ID và audit action/before/after.

Nghiệm thu: không có key/credential trong source; một người có role khác nhau tại hai branch mà quyền không trộn scope; toàn bộ security regression pass.

## Phase 2 — Restaurant Core

- Branch hours/holidays/regions, menu modifier/combo, reservation state history/deposit/waitlist, dining session.
- Migration additive, backfill rõ ràng; API pagination/filter; test overlap/capacity/concurrency.

## Phase 3 — Operations

- Order state machine, session-safe QR, KDS station, invoice/payment allocation, split/merge, refund và approval EXECUTED/FAILED.
- Test idempotency payment/refund/webhook và concurrent table session.

## Phase 4 — Inventory & Supply

- Unit conversion, batch/expiry, stock reservation/consumption, recipe snapshot, purchase request/partial receive/AP, stock transfer.

## Phase 5 — Business Management

- Employee model, customer auth/ownership, loyalty ledger/tier, voucher concurrency, reviews/support tickets.

## Phase 6 — Reporting & Advanced

- Cost model trước profit, scoped reports/export, durable notification/outbox, performance/observability.

## Phase 7 — UI/UX & Quality

- Hợp nhất route/permission UI, responsive/touch/a11y, code splitting, E2E theo role, deployment readiness và rollback rehearsal.

Mỗi phase chỉ bắt đầu thay đổi diện rộng sau khi migration/API phụ thuộc của phase trước có test và tiêu chí nghiệm thu.
