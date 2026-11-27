# Audit hệ thống SAVORIS

Ngày audit: 24/11/2026. Phạm vi: trạng thái working tree hiện tại của `savoris_be`, `savoris_fe`, migration và database kiểm thử tách biệt. Không đánh giá dựa riêng vào nhánh remote vì cả hai repository đang có thay đổi chưa commit diện rộng.

## Baseline và kiến trúc

| Thành phần | Bằng chứng thực tế | Đánh giá |
|---|---|---|
| Backend | Java 17, Spring Boot 4.1.1, 27 controller, 171 endpoint, 50 service/interface, 36 entity, 32 repository | Modular monolith theo layer; phù hợp để tiếp tục, chưa cần microservice |
| Frontend | React 19, TypeScript 6, Vite 8, React Router; 45 page, 21 component TSX | Một SPA chứa website khách và portal nhân viên; nhiều màn hình mới đang chưa commit |
| Database | PostgreSQL 16, Flyway V1–V23; schema test có 38 bảng, 79 FK, 30 UNIQUE, 256 CHECK và 99 index | Migration-first, `ddl-auto=validate`; nền tảng dữ liệu tốt nhưng mô hình nghiệp vụ còn thiếu |
| Authentication | BCrypt, JWT RSA, access/refresh token, refresh token lưu dạng SHA-256, khóa tài khoản được kiểm tra mỗi request | Có nền tảng tốt; token phía frontend còn ở `sessionStorage` |
| Authorization | `Permission`, `RolePermissions`, `Can`, `@PreAuthorize`, `BranchAccessGuard` | PARTIAL: một role/staff, grants nằm trong code, scope chỉ GLOBAL/BRANCH |
| Real-time | SSE trong `LiveController`, kitchen/reservation events | PARTIAL: có reconnect frontend; cần kiểm tra scope mọi subscription |
| Tests | Backend 104 test (1 skipped); frontend 63 test; 1 tệp Playwright | Integration test khá rộng; E2E và test tải chưa tạo baseline hoàn chỉnh |

## Git và bảo toàn công việc

- Workspace root là repository chưa có commit và chứa hai repository con.
- Backend `main` theo `origin/main`, có 113 tệp tracked thay đổi cùng nhiều tệp mới (RBAC, approval, reports, live events, V21–V23).
- Frontend `master` theo `origin/master`, có 60 tệp tracked thay đổi cùng các thư mục/trang mới.
- Audit không reset, clean, checkout, merge hoặc push. Tất cả thay đổi hiện hữu được coi là công việc cần bảo toàn.

## Backend

Điểm tốt:

- `SecurityConfig` yêu cầu JWT cho endpoint ngoài nhóm public; method security được bật.
- `JwtAuthenticationFilter` tải lại staff mỗi request, nên `LOCKED`/`RESIGNED` mất quyền ngay.
- `AuthServiceImpl` hash refresh token, rotate token khi refresh và revoke khi đổi mật khẩu.
- Các luồng order, kitchen, payment, reservation và stock có transaction/service riêng và integration test.
- `V22__roles_permissions_approvals.sql` thêm approval, cash session, waiter assignment và trigger audit append-only.

Rủi ro/phát hiện:

| ID | Mức | Trạng thái | Phát hiện và bằng chứng |
|---|---|---|---|
| SEC-001 | P0 | FIXED IN WORKTREE | RSA private key từng được track tại `src/main/resources/certs/private_key.pem`; `application.yml` có default DB/bootstrap password. Đã chuyển key local ra `.local-run`, xóa khỏi source hiện tại, bắt buộc env và tắt bootstrap mặc định. Git history vẫn chứa key cũ nên phải rotate ở mọi môi trường và xử lý history bằng quy trình riêng. |
| SEC-002 | P0 | FIXED (V27 + PasswordChangeGate, 2026-11-25) | Migration bất biến `V18__reset_all_passwords.sql` chứa một BCrypt hash cho mật khẩu mặc định đã biết và từng áp dụng cho toàn bộ staff. Không sửa migration đã chạy và không tự khóa tài khoản hiện tại. Mọi tài khoản còn dùng mật khẩu mặc định phải đổi ngay; cần thiết kế forced-password-change an toàn ở Phase 1. |
| AUTH-001 | P1 | PARTIAL | `StaffEntity.role` chỉ chứa một role; `RolePermissions.GRANTS` hardcode grants. Chưa có assignment theo role + branch + scope như yêu cầu mục tiêu. |
| AUTH-002 | P1 | PARTIAL | `BranchAccessGuard` chỉ phân biệt `CHAIN_SCOPE` và branch của staff; chưa có REGION, DEPARTMENT, ASSIGNED, OWN ở mô hình dữ liệu chung. |
| AUTH-003 | P1 | UNVERIFIED | 171 mapping và 141 `@PreAuthorize` không thể so trực tiếp vì public/auth mapping hợp lệ; cần contract test tự động để bảo đảm mọi endpoint nhạy cảm có policy và service guard. |
| CFG-001 | P1 | PARTIAL | Swagger/OpenAPI đang public trong `SecurityConfig`; cần bật theo profile thay vì mặc định production. |
| LOG-001 | P2 | PARTIAL | Có audit log và trigger append-only; chưa có correlation ID và chưa chứng minh mọi hành động nhạy cảm đều ghi before/after. |
| CODE-001 | P2 | PARTIAL | Maven báo nhiều cảnh báo Lombok `@Builder` bỏ qua giá trị khởi tạo; có thể tạo entity với default null ngoài ý muốn. |

## Frontend

Điểm tốt:

- Route công khai tách khỏi route nhân viên; portal `/admin` dựng menu từ permissions do backend trả về.
- Có loading/error/empty state và design system dùng lại ở nhiều trang.
- Website khách có nội dung/ảnh frontend, còn đặt bàn và món đang bán lấy dữ liệu thật.

Rủi ro/phát hiện:

| ID | Mức | Trạng thái | Phát hiện và bằng chứng |
|---|---|---|---|
| FE-001 | P1 | PARTIAL | Có hai hệ route/guard (`App.tsx` cũ theo role và `AdminApp` theo permission), dễ lệch quyền/UX. Backend vẫn là lớp kiểm soát cuối. |
| FE-002 | P1 | FIXED (V26 + SupportTicketController, 2026-11-25) | `CustomerSupport.tsx` gọi `/public/support-tickets`, nhưng backend hiện không có controller tương ứng. |
| FE-003 | P1 | MISSING | Chưa có customer registration/login/profile/history; chỉ có staff auth. |
| FE-004 | P2 | FIXED IN WORKTREE | Anchor menu website trước đây dùng `scrollIntoView` vào đầu section có padding lớn, làm ảnh nằm ngoài viewport. Đã thêm thuật toán căn heading + ảnh theo viewport; cần regression browser test. |
| FE-005 | P2 | PARTIAL | Lint thành công nhưng có cảnh báo set-state-in-effect, dependency effect và impure render. |
| FE-006 | P2 | PARTIAL | Build có chunk JS khoảng 656 kB; chưa code-split portal và website khách. |

## Database

- 38 bảng hiện hữu bao phủ branch, staff, menu, order, payment, reservation, stock, purchase, promotion, customer, approval và cash session.
- FK/check/index tương đối dày; schema test được xây hoàn toàn từ Flyway và Hibernate chỉ validate.
- MISSING/PARTIAL: role assignments nhiều scope, region, dining session, invoice chuẩn hóa, inventory batch/expiry/reservation, stock transfer, refunds riêng, loyalty account, voucher usage chống concurrency, customer account, full approval lifecycle.
- V17 `site_config` được tạo nhưng code CMS đang bị loại khỏi working tree; cần migration retire rõ ràng nếu quyết định bỏ, không để bảng mồ côi lâu dài.

## Deployment và vận hành

- `start-local.ps1` khởi động PostgreSQL, backend và Vite; dữ liệu local nằm ở DB riêng.
- Chưa thấy pipeline CI đầy đủ chứng minh build/test/security scan cho hai repository.
- Không có bằng chứng production secret manager, backup/restore rehearsal, health/metrics hoặc rollback migration.

## Kết luận Phase 0

SAVORIS đã có core vận hành nhà hàng đáng kể và test integration tốt hơn một prototype. Khoảng cách lớn nhất tới hệ thống mục tiêu là authorization theo assignment/scope, customer identity, dining/invoice/refund chuẩn hóa và supply chain. Không nên thêm hàng loạt trang trước khi hoàn thành mô hình quyền và data scope.
