# Test Report — Baseline Phase 0

Ngày chạy: 24/11/2026.

| Suite | Kết quả |
|---|---|
| Frontend `npm run test` | 14 file, 63 test passed |
| Frontend `npm run build` | Passed; cảnh báo chunk > 500 kB |
| Frontend `npm run lint` | Exit 0; còn cảnh báo React, không có lint error |
| Backend `mvnw test` lần đầu | BLOCKED: database cấu hình `savoris_main_verify` không tồn tại; 97 context errors, không tính là lỗi nghiệp vụ |
| Backend `mvnw test` trên DB riêng `savoris_audit_test` | 104 test, 0 failures, 0 errors, 1 skipped; BUILD SUCCESS |
| E2E Playwright | Chưa chạy toàn bộ; chỉ có 1 spec hiện hữu |

Database test được tạo riêng và Flyway chỉ clean schema `savoris_test`; không đụng database ứng dụng. Test skip là peak load, nên performance vẫn UNVERIFIED.

Sau SEC-001 phải chạy lại full backend test, quét jar không chứa PEM, frontend test/build và browser regression cho anchor navigation.
