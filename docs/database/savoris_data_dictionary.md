# SAVORIS – Từ điển Dữ liệu (Data Dictionary)

> **Cơ sở dữ liệu:** PostgreSQL (tổng hợp từ Flyway `V1` → `V52`)  
> **Tổng số bảng đang hoạt động:** **52 bảng nghiệp vụ** · **554 cột** (chia thành **9 phân hệ**; + `flyway_schema_history` hệ thống)  
> **Tài liệu liên quan:** [savoris_schema.dbml](./savoris_schema.dbml) · [savoris_erd.md](./savoris_erd.md)

---

## Nhóm 1: Chi nhánh & Cấu hình hệ thống (6 bảng)

### 1.1 `branches` — Thông tin chi nhánh
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã định danh chi nhánh |
| `code` | `varchar(20)` | NOT NULL, UNIQUE | Mã chi nhánh (vd: `CN01`, `CN02`) |
| `name` | `varchar(255)` | NOT NULL | Tên chi nhánh |
| `address` | `varchar(255)` | NOT NULL | Địa chỉ chi tiết |
| `city` | `varchar(100)` | NOT NULL | Tỉnh / Thành phố |
| `phone` | `varchar(20)` | NULL | Số điện thoại liên hệ |
| `status` | `varchar(255)` | NOT NULL, CHECK | Trạng thái: `ACTIVE`, `INACTIVE`, `CLOSED` |
| `manager_id` | `integer` | FK → `staffs(id)` | Quản lý chi nhánh phụ trách |
| `kitchen_capacity` | `integer` | NULL | Công suất phục vụ của bếp |
| `latitude` | `double precision` | CHECK (-90..90) | Vĩ độ GPS (tìm chi nhánh gần nhất) |
| `longitude` | `double precision` | CHECK (-180..180) | Kinh độ GPS |
| `day_cutoff` | `time` | NOT NULL, DEFAULT `'00:00'` | Giờ chốt ngày kinh doanh (vd `02:00`) |
| `takeaway_enabled` | `boolean` | NOT NULL, DEFAULT `true` | Bật/tắt nhận đơn mang về |
| `online_booking_enabled` | `boolean` | NOT NULL, DEFAULT `true` | Bật/tắt đặt bàn trực tuyến |
| `discount_approval_percent` | `numeric(5,2)` | NULL | Ngưỡng % giảm giá thủ công tối đa không cần duyệt |
| `reservation_slot_minutes` | `integer` | NOT NULL, DEFAULT `30`, CHECK (5..240) | Bước nhảy khung giờ đặt bàn (phút) |
| `reservation_duration_minutes` | `integer` | NOT NULL, DEFAULT `120`, CHECK (15..720) | Thời lượng giữ bàn mặc định (phút) |
| `reservation_capacity` | `integer` | NULL, CHECK (>= 0) | Tổng số khách tối đa nhận đặt cùng lúc (`NULL` = tổng ghế) |
| `reservation_pending_hold_minutes` | `integer` | NOT NULL, DEFAULT `1440`, CHECK (5..10080) | Thời gian giữ đơn đặt bàn `PENDING` trước khi hết hạn |
| `reservation_no_show_grace_minutes` | `integer` | NOT NULL, DEFAULT `30`, CHECK (0..240) | Thời gian chờ khách trễ trước khi chuyển `NO_SHOW` |
| `created_at` | `timestamp(6)` | NOT NULL | Thời điểm tạo |
| `updated_at` | `timestamp(6)` | NOT NULL | Thời điểm cập nhật gần nhất |

### 1.2 `branch_opening_hours` — Khung giờ mở cửa theo ngày trong tuần
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã bản ghi |
| `branch_id` | `integer` | NOT NULL, FK → `branches(id)` | Chi nhánh áp dụng |
| `day_of_week` | `smallint` | NOT NULL, CHECK (1..7) | Thứ trong tuần (`1` = Thứ 2 … `7` = Chủ nhật) |
| `open_time` | `time` | NOT NULL | Giờ bắt đầu ca mở cửa |
| `close_time` | `time` | NOT NULL, CHECK (`> open_time`) | Giờ kết thúc ca mở cửa |

### 1.3 `branch_closures` — Lịch đóng cửa đặc biệt của chi nhánh
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã bản ghi |
| `branch_id` | `integer` | NOT NULL, FK → `branches(id)`, UQ(branch_id, closure_date) | Chi nhánh |
| `closure_date` | `date` | NOT NULL | Ngày đóng cửa |
| `reason` | `varchar(200)` | NULL | Lý do đóng cửa (nghỉ lễ, bảo trì...) |
| `created_by` | `integer` | FK → `staffs(id)` | Nhân viên tạo lịch |
| `created_at` | `timestamp(6)` | NOT NULL | Thời điểm tạo |

### 1.4 `settings` — Cấu hình hệ thống & từng chi nhánh
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã bản ghi |
| `branch_id` | `integer` | FK → `branches(id)` | Chi nhánh (`NULL` nếu cấu hình toàn chuỗi) |
| `scope_key` | `integer` | NOT NULL, UQ(scope_key, setting_key) | `0` = toàn chuỗi; `= branch_id` cho cấu hình chi nhánh |
| `setting_key` | `varchar(100)` | NOT NULL | Tên khóa cấu hình (vd: `BANK_CODE`, `BANK_ACCOUNT`...) |
| `setting_value` | `varchar(255)` | NOT NULL | Giá trị cấu hình |
| `description` | `varchar(255)` | NULL | Mô tả cấu hình |
| `updated_by` | `integer` | FK → `staffs(id)` | Người cập nhật gần nhất |
| `updated_at` | `timestamp(6)` | NOT NULL | Thời điểm cập nhật |

### 1.5 `code_sequences` — Bộ đếm sinh mã tự động theo ngày/chi nhánh
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã bản ghi |
| `branch_id` | `integer` | NOT NULL, FK → `branches(id)`, UQ(branch_id, type, seq_date) | Chi nhánh |
| `type` | `varchar(20)` | NOT NULL | Loại chứng từ (đơn hàng, phiếu nhập, chuyển kho...) |
| `seq_date` | `timestamp(6)` | NOT NULL | Ngày áp dụng bộ đếm |
| `last_value` | `integer` | NOT NULL | Số thứ tự gần nhất đã cấp |

### 1.6 `stored_images` — Ảnh lưu trực tiếp trong DB (QR ngân hàng...)
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `image_key` | `varchar(50)` | PK | Khóa định danh ảnh |
| `content_type` | `varchar(50)` | NOT NULL | MIME type (`image/png`, `image/jpeg`...) |
| `data` | `bytea` | NOT NULL | Dữ liệu nhị phân của ảnh |
| `updated_by` | `integer` | FK → `staffs(id)` | Người tải lên / cập nhật |
| `updated_at` | `timestamp(6)` | NOT NULL | Thời điểm cập nhật |

---

## Nhóm 2: Tài khoản vận hành, Phân quyền RBAC & Kiểm toán (8 bảng)

### 2.1 `staffs` — Tài khoản nhân viên
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã nhân viên |
| `code` | `varchar(20)` | NOT NULL, UNIQUE | Mã nhân sự hiển thị |
| `username` | `varchar(100)` | NOT NULL, UNIQUE | Tên đăng nhập |
| `password_hash` | `varchar(255)` | NOT NULL | Mật khẩu băm (BCrypt) |
| `full_name` | `varchar(255)` | NOT NULL | Họ và tên |
| `email` | `varchar(255)` | UNIQUE | Email liên hệ |
| `phone` | `varchar(20)` | NULL | Số điện thoại |
| `role` | `varchar(255)` | NOT NULL, CHECK | Vai trò chính (legacy): `OWNER`, `BRANCH_MANAGER`, `CASHIER`, `KITCHEN` |
| `status` | `varchar(255)` | NOT NULL, CHECK | Trạng thái: `ACTIVE`, `ON_LEAVE`, `LOCKED`, `RESIGNED` |
| `branch_id` | `integer` | FK → `branches(id)` | Chi nhánh trực thuộc chính |
| `last_login_at` | `timestamp(6)` | NULL | Lần đăng nhập gần nhất |
| `must_change_password` | `boolean` | NOT NULL, DEFAULT `false` | Bắt buộc đổi mật khẩu ở lần đăng nhập kế tiếp |
| `password_changed_at` | `timestamp(6)` | NULL | Thời điểm đổi mật khẩu gần nhất |
| `created_at` | `timestamp(6)` | NOT NULL | Thời điểm tạo |
| `updated_at` | `timestamp(6)` | NOT NULL | Thời điểm cập nhật |
| `deleted_at` | `timestamp(6)` | NULL | Thời điểm xóa mềm |

### 2.2 `roles` — Danh mục vai trò RBAC
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã vai trò |
| `code` | `varchar(50)` | NOT NULL, UNIQUE | Mã vai trò (`OWNER`, `BRANCH_MANAGER`, `CASHIER`, `KITCHEN`; các vai trò cũ `WAITER`, `HOST`, `BAR`, `ACCOUNTANT` có `active = false`) |
| `display_name` | `varchar(100)` | NOT NULL | Tên hiển thị tiếng Việt |
| `active` | `boolean` | NOT NULL, DEFAULT `true` | Trạng thái còn sử dụng |
| `created_at` | `timestamp(6)` | NOT NULL | Thời điểm tạo |

### 2.3 `permissions` — Danh mục quyền hạn chi tiết
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã quyền |
| `code` | `varchar(80)` | NOT NULL, UNIQUE | Mã quyền (vd: `ORDER_TAKE`, `PAYMENT_TAKE`, `APPROVAL_DECIDE`...) |
| `description` | `varchar(255)` | NULL | Mô tả phạm vi quyền |
| `created_at` | `timestamp(6)` | NOT NULL | Thời điểm tạo |

### 2.4 `role_permissions` — Bảng trung gian Vai trò ↔ Quyền
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `role_id` | `integer` | PK, FK → `roles(id)` | Mã vai trò |
| `permission_id` | `integer` | PK, FK → `permissions(id)` | Mã quyền được cấp |

### 2.5 `staff_role_assignments` — Gán vai trò theo phạm vi & thời hạn
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã bản ghi gán quyền |
| `staff_id` | `integer` | NOT NULL, FK → `staffs(id)` | Nhân viên được gán |
| `role_id` | `integer` | NOT NULL, FK → `roles(id)` | Vai trò được gán |
| `scope_type` | `varchar(20)` | NOT NULL, CHECK | Phạm vi: `GLOBAL`, `BRANCH` |
| `branch_id` | `integer` | FK → `branches(id)` | Chi nhánh áp dụng (bắt buộc khi `scope_type = 'BRANCH'`, `NULL` khi `GLOBAL`) |
| `source` | `varchar(30)` | NOT NULL, DEFAULT `'MANUAL'` | Nguồn gán (`MANUAL`, `LEGACY_PRIMARY`...) |
| `status` | `varchar(20)` | NOT NULL, DEFAULT `'ACTIVE'`, CHECK | Trạng thái: `ACTIVE`, `INACTIVE`, `REVOKED` |
| `valid_from` | `timestamp(6)` | NOT NULL | Hiệu lực từ thời điểm |
| `valid_to` | `timestamp(6)` | NULL, CHECK (`> valid_from`) | Hiệu lực đến thời điểm (`NULL` = vô thời hạn) |
| `created_at` | `timestamp(6)` | NOT NULL | Thời điểm tạo |
| `created_by` | `integer` | FK → `staffs(id)` | Người gán quyền |
| `revoked_at` | `timestamp(6)` | NULL | Thời điểm thu hồi |
| `revoked_by` | `integer` | FK → `staffs(id)` | Người thu hồi |

### 2.6 `refresh_tokens` — Refresh token phiên đăng nhập nhân viên
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã token |
| `staff_id` | `integer` | NOT NULL, FK → `staffs(id)` | Nhân viên sở hữu |
| `token_hash` | `varchar(255)` | NOT NULL, UNIQUE | Giá trị băm của refresh token |
| `created_at` | `timestamp(6)` | NOT NULL | Thời điểm cấp |
| `expires_at` | `timestamp(6)` | NOT NULL | Thời điểm hết hạn |
| `revoked_at` | `timestamp(6)` | NULL | Thời điểm thu hồi (đăng xuất / khóa tài khoản) |

### 2.7 `audit_logs` — Nhật ký kiểm toán (Append-only)
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã log (có trigger chặn `UPDATE`/`DELETE`) |
| `branch_id` | `integer` | FK → `branches(id)` | Chi nhánh phát sinh |
| `staff_id` | `integer` | FK → `staffs(id)` | Nhân viên thực hiện |
| `entity_type` | `varchar(50)` | NOT NULL | Loại đối tượng tác động (vd: `ORDER`, `PAYMENT`, `STAFF`) |
| `entity_id` | `integer` | NOT NULL | ID đối tượng tác động (đa hình, không có FK cứng) |
| `action` | `varchar(50)` | NOT NULL | Hành động thực hiện |
| `old_value` | `json` | NULL | Giá trị trước khi thay đổi |
| `new_value` | `json` | NULL | Giá trị sau khi thay đổi |
| `actor_role` | `varchar(30)` | NULL | Vai trò của người thực hiện tại thời điểm thao tác |
| `by_owner` | `boolean` | NOT NULL, DEFAULT `false` | Đánh dấu thao tác bởi chủ chuỗi |
| `note` | `varchar(500)` | NULL | Ghi chú bổ sung |
| `request_id` | `varchar(100)` | NULL | Correlation ID của HTTP request |
| `created_at` | `timestamp(6)` | NOT NULL | Thời điểm ghi nhận |

### 2.8 `idempotency_records` — Chống thực thi trùng lặp giao dịch tiền tệ
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `scope` | `varchar(40)` | PK | Nghiệp vụ áp dụng (vd: `PAYMENT`, `REFUND`) |
| `staff_id` | `integer` | PK, FK → `staffs(id)` | Nhân viên gửi yêu cầu |
| `idempotency_key` | `varchar(100)` | PK | Khóa idempotency từ client |
| `request_hash` | `varchar(64)` | NOT NULL | Hash nội dung request để phát hiện xung đột payload |
| `response_body` | `text` | NOT NULL | Kết quả phản hồi đã lưu để trả lại khi retry |
| `created_at` | `timestamp(6)` | NOT NULL | Thời điểm lưu |

---

## Nhóm 3: Nhân sự, Chấm công & Bảng lương HR (4 bảng — `V44` / `V46`)

### 3.1 `hr_employees` — Hồ sơ nhân viên thực tế theo chi nhánh
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã nhân viên |
| `branch_id` | `integer` | NOT NULL, FK → `branches(id)` | Chi nhánh làm việc |
| `code` | `varchar(30)` | NOT NULL, UNIQUE | Mã nhân viên (`NV001`...), cũng dùng đăng nhập Cổng nhân viên |
| `full_name` | `varchar(150)` | NOT NULL | Họ và tên |
| `phone` | `varchar(20)` | UNIQUE | Số điện thoại liên hệ |
| `position` | `varchar(60)` | NOT NULL | Chức danh thực tế (Phục vụ, Phụ bếp, Rửa bát...) |
| `pay_type` | `varchar(20)` | NOT NULL, CHECK | Kiểu tính lương: `PER_SHIFT`, `HOURLY` |
| `base_rate` | `numeric(12,2)` | NOT NULL, CHECK (`>= 0`) | Đơn giá lương (VNĐ/ca hoặc VNĐ/giờ) |
| `overtime_multiplier` | `numeric(4,2)` | NOT NULL, DEFAULT `1.50`, CHECK (`1.00..5.00`) | Hệ số lương tăng ca |
| `hire_date` | `date` | NOT NULL | Ngày vào làm |
| `terminated_at` | `date` | NULL, CHECK (`>= hire_date`) | Ngày nghỉ việc |
| `status` | `varchar(20)` | NOT NULL, DEFAULT `'ACTIVE'`, CHECK | `ACTIVE`, `ON_LEAVE`, `TERMINATED` |
| `portal_enabled` | `boolean` | NOT NULL, DEFAULT `false` | Bật/tắt quyền truy cập Cổng nhân viên (`/nhan-vien`) |
| `password_hash` | `varchar(255)` | NULL | Mật khẩu Cổng nhân viên |
| `must_change_password` | `boolean` | NOT NULL, DEFAULT `false` | Ép đổi mật khẩu lần đầu |
| `last_login_at` | `timestamp(6)` | NULL | Lần đăng nhập Cổng nhân viên gần nhất |
| `notes` | `varchar(500)` | NULL | Ghi chú hồ sơ HR |
| `created_at` | `timestamp(6)` | NOT NULL | Thời điểm tạo |
| `updated_at` | `timestamp(6)` | NOT NULL | Thời điểm cập nhật |

### 3.2 `hr_work_shifts` — Ca làm việc mẫu của chi nhánh
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã ca mẫu |
| `branch_id` | `integer` | NOT NULL, FK → `branches(id)`, UQ(branch_id, name) | Chi nhánh |
| `name` | `varchar(80)` | NOT NULL | Tên ca (Ca Sáng, Ca Chiều...) |
| `start_time` | `time(6)` | NOT NULL | Giờ bắt đầu |
| `end_time` | `time(6)` | NOT NULL | Giờ kết thúc |
| `standard_hours` | `numeric(4,2)` | NOT NULL, CHECK (`> 0 AND <= 24`) | Số giờ chuẩn của ca |
| `work_units` | `numeric(4,2)` | NOT NULL, DEFAULT `1.00`, CHECK (`> 0 AND <= 3`) | Số công quy đổi chuẩn của ca |
| `active` | `boolean` | NOT NULL, DEFAULT `true` | Trạng thái còn sử dụng |
| `created_at` | `timestamp(6)` | NOT NULL | Thời điểm tạo |
| `updated_at` | `timestamp(6)` | NOT NULL | Thời điểm cập nhật |

### 3.3 `hr_attendance_records` — Bảng điểm danh & tính công/lương hàng ngày
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã bản ghi chấm công |
| `branch_id` | `integer` | NOT NULL, FK → `branches(id)` | Chi nhánh |
| `employee_id` | `integer` | NOT NULL, FK → `hr_employees(id)`, UQ(employee_id, work_date, shift_id) | Nhân viên |
| `shift_id` | `integer` | NOT NULL, FK → `hr_work_shifts(id)` | Ca làm việc |
| `work_date` | `date` | NOT NULL | Ngày làm việc |
| `status` | `varchar(25)` | NOT NULL, CHECK | `PRESENT`, `LATE`, `HALF_DAY`, `ABSENT_EXCUSED`, `ABSENT_UNEXCUSED` |
| `work_units` | `numeric(4,2)` | NOT NULL, DEFAULT `0.00`, CHECK (`0..3`) | Số công thực tế ghi nhận |
| `worked_hours` | `numeric(5,2)` | NOT NULL, DEFAULT `0.00`, CHECK (`0..24`) | Số giờ làm thực tế |
| `overtime_hours` | `numeric(5,2)` | NOT NULL, DEFAULT `0.00`, CHECK (`0..12`) | Số giờ tăng ca |
| `late_minutes` | `integer` | NOT NULL, DEFAULT `0`, CHECK (`0..600`) | Số phút đi muộn |
| `shift_name_snapshot` | `varchar(80)` | NOT NULL | Snapshot tên ca |
| `shift_standard_hours_snapshot` | `numeric(4,2)` | NOT NULL, CHECK (`> 0`) | Snapshot giờ chuẩn của ca |
| `shift_work_units_snapshot` | `numeric(4,2)` | NOT NULL, DEFAULT `1.00`, CHECK (`> 0 AND <= 3`) | Snapshot công quy đổi của ca |
| `pay_type_snapshot` | `varchar(20)` | NOT NULL, CHECK | Snapshot kiểu tính lương (`PER_SHIFT`, `HOURLY`) |
| `rate_snapshot` | `numeric(12,2)` | NOT NULL, CHECK (`>= 0`) | Snapshot đơn giá lương |
| `overtime_multiplier_snapshot` | `numeric(4,2)` | NOT NULL, DEFAULT `1.50`, CHECK (`>= 1.00`) | Snapshot hệ số tăng ca |
| `regular_pay_amount` | `numeric(14,2)` | NOT NULL, DEFAULT `0.00` | Tiền công thường làm tròn VNĐ |
| `overtime_pay_amount` | `numeric(14,2)` | NOT NULL, DEFAULT `0.00` | Tiền tăng ca làm tròn VNĐ |
| `total_pay_amount` | `numeric(14,2)` | NOT NULL, DEFAULT `0.00` | Tổng tiền công ngày |
| `note` | `varchar(500)` | NULL | Ghi chú giải trình |
| `marked_by_staff_id` | `integer` | FK → `staffs(id)` | Quản lý chấm công |
| `created_at` | `timestamp(6)` | NOT NULL | Thời điểm tạo |
| `updated_at` | `timestamp(6)` | NOT NULL | Thời điểm cập nhật |

### 3.4 `hr_attendance_periods` — Khóa / chốt kỳ công tháng
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã kỳ công |
| `branch_id` | `integer` | NOT NULL, FK → `branches(id)`, UQ(branch_id, year_month) | Chi nhánh |
| `year_month` | `varchar(7)` | NOT NULL, CHECK (`^[0-9]{4}-(0[1-9]|1[0-2])$`) | Tháng (`YYYY-MM`) |
| `status` | `varchar(16)` | NOT NULL, DEFAULT `'OPEN'`, CHECK | `OPEN`, `LOCKED` |
| `locked_by_staff_id` | `integer` | FK → `staffs(id)` | Nhân viên chốt khóa |
| `locked_at` | `timestamp(6)` | NULL | Thời điểm chốt khóa |
| `reopened_by_staff_id` | `integer` | FK → `staffs(id)` | Chủ chuỗi mở khóa điều chỉnh |
| `reopened_at` | `timestamp(6)` | NULL | Thời điểm mở khóa |
| `reopen_reason` | `varchar(500)` | NULL | Lý do mở khóa |
| `created_at` | `timestamp(6)` | NOT NULL | Thời điểm tạo |
| `updated_at` | `timestamp(6)` | NOT NULL | Thời điểm cập nhật |

---

## Nhóm 4: Sơ đồ bàn, Đặt bàn & Phiên ăn (6 bảng)

### 4.1 `areas` — Khu vực bàn ăn trong chi nhánh
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã khu vực |
| `branch_id` | `integer` | NOT NULL, FK → `branches(id)`, UQ(branch_id, name) | Chi nhánh |
| `name` | `varchar(100)` | NOT NULL | Tên khu vực (vd: Tầng 1, Phòng VIP, Sân vườn) |

### 4.2 `dining_tables` — Bàn ăn
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã bàn |
| `area_id` | `integer` | NOT NULL, FK → `areas(id)`, UQ(area_id, name) | Khu vực chứa bàn |
| `name` | `varchar(20)` | NOT NULL | Tên / số bàn (vd: `B01`, `VIP1`) |
| `capacity` | `integer` | NOT NULL | Số ghế tối đa |
| `status` | `varchar(255)` | NOT NULL, CHECK | Trạng thái: `AVAILABLE`, `RESERVED`, `OCCUPIED`, `AWAITING_PAYMENT`, `CLEANING`, `MAINTENANCE` |

### 4.3 `reservations` — Đơn đặt bàn
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã đặt bàn |
| `branch_id` | `integer` | NOT NULL, FK → `branches(id)` | Chi nhánh đặt bàn |
| `table_id` | `integer` | FK → `dining_tables(id)` | Bàn được gán (nếu đã xếp) |
| `customer_id` | `integer` | FK → `customers(id)` | Khách hàng thành viên (nếu có) |
| `dining_session_id` | `integer` | FK → `dining_sessions(id)` | Phiên ăn được mở khi khách đến |
| `customer_name` | `varchar(255)` | NOT NULL | Tên khách đặt |
| `customer_phone` | `varchar(20)` | NOT NULL | SĐT liên hệ |
| `guest_count` | `integer` | NOT NULL | Số lượng khách |
| `reserved_at` | `timestamp(6)` | NOT NULL | Thời gian hẹn đến |
| `duration_minutes` | `integer` | NOT NULL, DEFAULT `120`, CHECK (15..720) | Thời lượng giữ bàn chốt lúc đặt |
| `hold_expires_at` | `timestamp(6)` | NULL | Hạn giữ chỗ cho trạng thái `PENDING` |
| `status` | `varchar(255)` | NOT NULL, CHECK | `PENDING`, `CONFIRMED`, `CHECKED_IN`, `SEATED`, `COMPLETED`, `CANCELLED`, `REJECTED`, `NO_SHOW`, `EXPIRED` |
| `source` | `varchar(20)` | NOT NULL, DEFAULT `'STAFF'`, CHECK | Kênh đặt: `STAFF`, `ONLINE` |
| `status_reason` | `varchar(500)` | NULL | Lý do hủy / từ chối / thay đổi trạng thái |
| `note` | `text` | NULL | Ghi chú yêu cầu của khách |
| `created_by` | `integer` | FK → `staffs(id)` | Nhân viên tạo (`NULL` nếu khách đặt online) |
| `checked_in_at` | `timestamp(6)` | NULL | Thời điểm khách check-in tại quầy |
| `seated_at` | `timestamp(6)` | NULL | Thời điểm khách vào bàn |
| `completed_at` | `timestamp(6)` | NULL | Thời điểm hoàn tất |
| `created_at` | `timestamp(6)` | NOT NULL | Thời điểm tạo |
| `updated_at` | `timestamp(6)` | NOT NULL | Thời điểm cập nhật |

### 4.4 `reservation_status_history` — Lịch sử chuyển trạng thái đặt bàn
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã lịch sử |
| `reservation_id` | `integer` | NOT NULL, FK → `reservations(id)` | Đơn đặt bàn |
| `from_status` | `varchar(20)` | NULL | Trạng thái cũ (`NULL` khi khởi tạo) |
| `to_status` | `varchar(20)` | NOT NULL | Trạng thái mới |
| `changed_by` | `integer` | FK → `staffs(id)` | Người thay đổi (`NULL` nếu tác vụ tự động của hệ thống) |
| `reason` | `varchar(500)` | NULL | Lý do chuyển trạng thái |
| `changed_at` | `timestamp(6)` | NOT NULL | Thời điểm chuyển |

### 4.5 `reservation_waitlist` — Danh sách chờ bàn
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã hàng đợi |
| `branch_id` | `integer` | NOT NULL, FK → `branches(id)` | Chi nhánh |
| `guest_name` | `varchar(120)` | NOT NULL | Tên khách chờ |
| `guest_phone` | `varchar(20)` | NOT NULL | SĐT liên hệ |
| `guest_count` | `integer` | NOT NULL, CHECK (`> 0`) | Số khách |
| `note` | `varchar(500)` | NULL | Ghi chú (ưu tiên ghế trẻ em, khu vực...) |
| `status` | `varchar(20)` | NOT NULL, DEFAULT `'WAITING'`, CHECK | `WAITING`, `NOTIFIED`, `SEATED`, `CANCELLED`, `EXPIRED` |
| `created_by` | `integer` | FK → `staffs(id)` | Nhân viên ghi nhận |
| `created_at` | `timestamp(6)` | NOT NULL | Thời điểm vào hàng chờ |
| `notified_at` | `timestamp(6)` | NULL | Thời điểm gọi thông báo có bàn |
| `seated_at` | `timestamp(6)` | NULL | Thời điểm xếp vào bàn |

### 4.6 `dining_sessions` — Phiên phục vụ tại bàn
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã phiên ăn |
| `branch_id` | `integer` | NOT NULL, FK → `branches(id)` | Chi nhánh |
| `table_id` | `integer` | NOT NULL, FK → `dining_tables(id)` | Bàn ăn (unique partial index: tối đa 1 phiên chưa `CLOSED`/bàn) |
| `reservation_id` | `integer` | FK → `reservations(id)` | Đơn đặt bàn liên kết (nếu có) |
| `status` | `varchar(20)` | NOT NULL, DEFAULT `'OPEN'`, CHECK | `OPEN`, `SERVING`, `CHECKOUT_REQUESTED`, `CLOSED` |
| `guest_count` | `integer` | NULL | Số khách thực tế ngồi tại bàn |
| `opened_by` | `integer` | FK → `staffs(id)` | Nhân viên mở phiên |
| `opened_at` | `timestamp(6)` | NOT NULL | Thời điểm mở phiên |
| `closed_by` | `integer` | FK → `staffs(id)` | Nhân viên đóng phiên |
| `closed_at` | `timestamp(6)` | NULL, CHECK | Thời điểm đóng phiên (bắt buộc khi `status = 'CLOSED'`) |
| `close_reason` | `varchar(100)` | NULL | Lý do đóng phiên |

---

## Nhóm 5: Thực đơn, Định lượng & Đánh giá (5 bảng)

### 5.1 `menu_categories` — Danh mục món ăn
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã danh mục |
| `name` | `varchar(100)` | NOT NULL | Tên danh mục (Khai vị, Món chính, Đồ uống...) |
| `sort_order` | `integer` | NOT NULL | Thứ tự hiển thị |
| `is_active` | `boolean` | NOT NULL | Bật/tắt hiển thị danh mục |

### 5.2 `menu_items` — Món ăn / Đồ uống toàn chuỗi
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã món |
| `code` | `varchar(30)` | NOT NULL, UNIQUE | Mã món hiển thị |
| `name` | `varchar(255)` | NOT NULL | Tên món |
| `category_id` | `integer` | NOT NULL, FK → `menu_categories(id)` | Danh mục món |
| `base_price` | `numeric(12,0)` | NOT NULL | Giá niêm yết chuẩn toàn chuỗi (VNĐ) |
| `unit` | `varchar(20)` | NOT NULL | Đơn vị tính (Phần, Đĩa, Ly, Chai...) |
| `description` | `text` | NULL | Mô tả chi tiết món |
| `image_url` | `varchar(500)` | NULL | Đường dẫn ảnh món |
| `is_active` | `boolean` | NOT NULL | Trạng thái kinh doanh toàn chuỗi |
| `needs_kitchen` | `boolean` | NOT NULL, DEFAULT `true` | `true` = chuyển qua bếp/bar chế biến; `false` = đồ làm sẵn |
| `station` | `varchar(10)` | NOT NULL, DEFAULT `'KITCHEN'`, CHECK | Trạm chế biến: `KITCHEN`, `BAR` |
| `takeaway_available` | `boolean` | NOT NULL, DEFAULT `true` | Cho phép bán mang về hay không |
| `created_at` | `timestamp(6)` | NOT NULL | Thời điểm tạo |
| `updated_at` | `timestamp(6)` | NOT NULL | Thời điểm cập nhật |
| `deleted_at` | `timestamp(6)` | NULL | Thời điểm xóa mềm |

### 5.3 `branch_menu_items` — Ghi đè giá & trạng thái món theo chi nhánh
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã bản ghi |
| `branch_id` | `integer` | NOT NULL, FK → `branches(id)`, UQ(branch_id, menu_item_id) | Chi nhánh |
| `menu_item_id` | `integer` | NOT NULL, FK → `menu_items(id)` | Món ăn |
| `price` | `numeric(12,0)` | NULL | Giá riêng tại chi nhánh (`NULL` = dùng `base_price`) |
| `is_available` | `boolean` | NOT NULL | Còn hàng hay tạm hết trong ngày |
| `offered` | `boolean` | NOT NULL, DEFAULT `true` | Chi nhánh có kinh doanh món này hay không |

### 5.4 `recipes` — Công thức định lượng nguyên liệu của món
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã định lượng |
| `menu_item_id` | `integer` | NOT NULL, FK → `menu_items(id)`, UQ(menu_item_id, ingredient_id) | Món ăn |
| `ingredient_id` | `integer` | NOT NULL, FK → `ingredients(id)` | Nguyên liệu cấu thành |
| `quantity` | `numeric(12,3)` | NOT NULL | Định lượng nguyên liệu cho 1 đơn vị món |

### 5.5 `dish_reviews` — Đánh giá & nhận xét món ăn của khách hàng
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `serial` | PK | Mã đánh giá |
| `menu_item_id` | `integer` | NOT NULL, FK → `menu_items(id)`, UQ(menu_item_id, customer_id) | Món được đánh giá |
| `customer_id` | `integer` | NOT NULL, FK → `customers(id)` | Khách hàng đánh giá |
| `rating` | `smallint` | NOT NULL, CHECK (1..5) | Điểm sao từ 1 đến 5 |
| `comment` | `varchar(1000)` | NULL | Nội dung bình luận |
| `verified_purchase` | `boolean` | NOT NULL, DEFAULT `false` | Xác thực khách đã từng mua món |
| `hidden` | `boolean` | NOT NULL, DEFAULT `false` | Ẩn đánh giá vi phạm |
| `moderated_by` | `integer` | FK → `staffs(id)` | Nhân viên kiểm duyệt |
| `created_at` | `timestamp` | NOT NULL | Thời điểm tạo |
| `updated_at` | `timestamp` | NOT NULL | Thời điểm cập nhật |

---

## Nhóm 6: Đơn hàng, Bếp & Phê duyệt (4 bảng)

### 6.1 `orders` — Đơn hàng (Tại bàn & Mang về)
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã đơn hàng |
| `code` | `varchar(30)` | NOT NULL, UNIQUE | Mã đơn hiển thị |
| `branch_id` | `integer` | NOT NULL, FK → `branches(id)` | Chi nhánh xử lý đơn |
| `type` | `varchar(255)` | NOT NULL, CHECK | Loại đơn: `DINE_IN`, `TAKEAWAY` |
| `status` | `varchar(255)` | NOT NULL, CHECK | Trạng thái tổng: `AWAITING_PAYMENT`, `OPEN`, `COMPLETED`, `CANCELLED` |
| `order_source` | `varchar(20)` | NOT NULL, DEFAULT `'POS'`, CHECK | Nguồn tạo: `POS`, `WEB_TAKEAWAY` |
| `table_id` | `integer` | FK → `dining_tables(id)` | Bàn ăn (với `DINE_IN`) |
| `dining_session_id` | `integer` | FK → `dining_sessions(id)` | Phiên ăn chứa đơn |
| `reservation_id` | `integer` | FK → `reservations(id)` | Đơn đặt bàn liên kết |
| `customer_id` | `integer` | FK → `customers(id)` | Khách hàng thành viên |
| `promotion_id` | `integer` | FK → `promotions(id)` | Chương trình khuyến mãi áp dụng |
| `guest_name` | `varchar(100)` | NULL | Tên khách đặt mang về web |
| `guest_phone` | `varchar(20)` | NULL | SĐT khách đặt mang về web |
| `pay_method` | `varchar(20)` | CHECK | Phương thức khách chọn trên web: `CASH`, `BANK_TRANSFER` |
| `public_token` | `varchar(64)` | UNIQUE | Token bí mật trong link theo dõi đơn mang về |
| `idempotency_key` | `varchar(100)` | UQ(branch_id, idempotency_key) WHERE NOT NULL | Khóa chống gửi trùng đơn web takeaway |
| `subtotal` | `numeric(14,0)` | NOT NULL | Tạm tính trước giảm giá/phí/thuế |
| `discount_amount` | `numeric(14,0)` | NOT NULL | Tổng tiền giảm giá (KM + điểm + giảm thủ công) |
| `manual_discount_percent` | `numeric(5,2)` | NOT NULL, DEFAULT `0` | % giảm giá thủ công |
| `manual_discount_amount` | `numeric(12,0)` | NOT NULL, DEFAULT `0` | Số tiền giảm giá thủ công |
| `manual_discount_by` | `integer` | FK → `staffs(id)` | Nhân viên áp dụng giảm thủ công |
| `manual_discount_reason` | `varchar(255)` | NULL | Lý do giảm giá thủ công |
| `service_charge_percent` | `numeric(5,2)` | NOT NULL, DEFAULT `0` | % phí phục vụ snapshot |
| `service_charge_amount` | `numeric(14,0)` | NOT NULL, DEFAULT `0` | Số tiền phí phục vụ |
| `vat_amount` | `numeric(14,0)` | NOT NULL | Tiền thuế VAT |
| `total_amount` | `numeric(14,0)` | NOT NULL | Tổng tiền thanh toán cuối cùng |
| `points_used` | `integer` | NOT NULL | Số điểm tích lũy đã đổi |
| `note` | `text` | NULL | Ghi chú chung của đơn |
| `cancel_reason` | `varchar(255)` | NULL | Lý do hủy đơn |
| `takeaway_stage` | `varchar(30)` | CHECK | Vòng đời mang về: `PENDING`, `CONFIRMED`, `PREPARING`, `PACKING`, `READY_FOR_PICKUP`, `COMPLETED`, `CANCELLED`, `REJECTED` |
| `pickup_at` | `timestamp(6)` | NULL | Thời gian khách hẹn lấy đồ mang về |
| `confirmed_by` | `integer` | FK → `staffs(id)` | Nhân viên xác nhận đơn mang về |
| `confirmed_at` | `timestamp(6)` | NULL | Thời điểm xác nhận |
| `packed_by` | `integer` | FK → `staffs(id)` | Nhân viên đóng gói |
| `packed_at` | `timestamp(6)` | NULL | Thời điểm đóng gói |
| `ready_for_pickup_at` | `timestamp(6)` | NULL | Thời điểm sẵn sàng giao khách |
| `transfer_claimed_at` | `timestamp(6)` | NULL | Thời điểm khách báo "Đã chuyển khoản" |
| `refund_due_at` | `timestamp(6)` | NULL | Mốc phát sinh nghĩa vụ hoàn tiền chuyển khoản |
| `refund_settled_at` | `timestamp(6)` | NULL | Thời điểm đã hoàn tất hoàn tiền cho khách |
| `refund_settled_by` | `integer` | FK → `staffs(id)` | Nhân viên xác nhận đã hoàn tiền |
| `opened_by` | `integer` | FK → `staffs(id)` | Nhân viên mở đơn (`NULL` nếu web takeaway) |
| `opened_at` | `timestamp(6)` | NOT NULL | Thời điểm mở đơn |
| `closed_by` | `integer` | FK → `staffs(id)` | Nhân viên đóng đơn |
| `closed_at` | `timestamp(6)` | NULL | Thời điểm đóng đơn |
| `updated_at` | `timestamp(6)` | NOT NULL | Thời điểm cập nhật |

### 6.2 `order_items` — Chi tiết dòng món trong đơn hàng
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã dòng món |
| `order_id` | `integer` | NOT NULL, FK → `orders(id)` | Đơn hàng chứa món |
| `menu_item_id` | `integer` | NOT NULL, FK → `menu_items(id)` | Tham chiếu món trong thực đơn |
| `item_name` | `varchar(255)` | NOT NULL | Snapshot tên món tại thời điểm gọi |
| `unit_price` | `numeric(12,0)` | NOT NULL | Snapshot đơn giá bán tại thời điểm gọi |
| `quantity` | `integer` | NOT NULL | Số lượng |
| `amount` | `numeric(14,0)` | NOT NULL | Thành tiền dòng món (`unit_price * quantity`) |
| `unit_cost_snapshot` | `numeric(12,2)` | NULL | Snapshot giá vốn đơn vị (ghi nhận khi bếp bắt đầu nấu để tính COGS) |
| `status` | `varchar(255)` | NOT NULL, CHECK | `PENDING`, `COOKING`, `VOID_REQUESTED`, `READY`, `SERVED`, `CANCELLED` |
| `station` | `varchar(10)` | NOT NULL, DEFAULT `'KITCHEN'` | Trạm chế biến snapshot (`KITCHEN` / `BAR`) |
| `needs_kitchen` | `boolean` | NOT NULL, DEFAULT `true` | Snapshot cờ qua bếp |
| `note` | `varchar(255)` | NULL | Ghi chú chế biến (ít cay, không hành...) |
| `allergy_note` | `varchar(255)` | NULL | Cảnh báo dị ứng hiển thị nổi bật cho bếp |
| `cancel_reason` | `varchar(255)` | NULL | Lý do hủy món |
| `void_reason` | `varchar(255)` | NULL | Lý do xin hủy/trả món sau khi bếp đã nhận |
| `void_requested_by` | `integer` | FK → `staffs(id)` | Nhân viên yêu cầu hủy món |
| `cooked_by` | `integer` | FK → `staffs(id)` | Đầu bếp / pha chế nhận làm |
| `served_by` | `integer` | FK → `staffs(id)` | Phục vụ bưng món |
| `issue_type` | `varchar(20)` | CHECK | Loại sự cố bếp báo: `OUT_OF_STOCK`, `DELAYED`, `CANNOT_PREPARE`, `OTHER` |
| `issue_note` | `varchar(500)` | NULL | Chi tiết sự cố |
| `issue_reported_by` | `integer` | FK → `staffs(id)` | Người báo sự cố |
| `issue_reported_at` | `timestamp(6)` | NULL | Thời điểm báo sự cố |
| `issue_resolved_at` | `timestamp(6)` | NULL | Thời điểm xử lý xong sự cố |
| `ordered_at` | `timestamp(6)` | NOT NULL | Thời điểm gọi món |
| `ready_at` | `timestamp(6)` | NULL | Thời điểm bếp báo xong |
| `updated_at` | `timestamp(6)` | NOT NULL | Thời điểm cập nhật |

### 6.3 `push_subscriptions` — Đăng ký Web Push cho khách mang về
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã đăng ký |
| `order_id` | `integer` | NOT NULL, FK → `orders(id)` ON DELETE CASCADE, UQ(order_id, endpoint) | Đơn mang về theo dõi |
| `endpoint` | `varchar(1000)` | NOT NULL | URL push endpoint của trình duyệt |
| `p256dh` | `varchar(200)` | NOT NULL | Khóa công khai mã hóa Web Push |
| `auth` | `varchar(100)` | NOT NULL | Secret xác thực Web Push |
| `created_at` | `timestamp(6)` | NOT NULL | Thời điểm đăng ký |

### 6.4 `approval_requests` — Yêu cầu phê duyệt nghiệp vụ nhạy cảm
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã yêu cầu duyệt |
| `branch_id` | `integer` | NOT NULL, FK → `branches(id)` | Chi nhánh phạm vi duyệt |
| `type` | `varchar(20)` | NOT NULL, CHECK | Loại yêu cầu: `VOID_ITEM`, `DISCOUNT`, `REFUND` |
| `status` | `varchar(20)` | NOT NULL, DEFAULT `'PENDING'`, CHECK | `PENDING`, `APPROVED`, `REJECTED`, `EXECUTED`, `FAILED` |
| `order_id` | `integer` | FK → `orders(id)` | Đơn hàng liên quan |
| `order_item_id` | `integer` | FK → `order_items(id)` | Dòng món xin hủy (nếu `VOID_ITEM`) |
| `payment_id` | `integer` | FK → `payments(id)` | Giao dịch thanh toán liên quan (nếu `REFUND`) |
| `refund_id` | `integer` | FK → `refunds(id)` | Bản ghi hoàn tiền liên kết |
| `discount_percent` | `numeric(5,2)` | NULL | % giảm giá đề xuất |
| `amount` | `numeric(12,0)` | NULL | Số tiền giảm hoặc hoàn đề xuất |
| `reason` | `varchar(500)` | NOT NULL | Lý do xin duyệt |
| `item_previous_status` | `varchar(20)` | NULL | Trạng thái món trước khi `VOID_REQUESTED` để khôi phục nếu bị từ chối |
| `requested_by` | `integer` | NOT NULL, FK → `staffs(id)` | Người tạo yêu cầu |
| `requested_at` | `timestamp(6)` | NOT NULL | Thời điểm yêu cầu |
| `decided_by` | `integer` | FK → `staffs(id)` | Quản lý phê duyệt / từ chối (tách biệt với `requested_by`) |
| `decided_at` | `timestamp(6)` | NULL | Thời điểm quyết định |
| `decision_note` | `varchar(500)` | NULL | Ghi chú quyết định |
| `executed_at` | `timestamp(6)` | NULL | Thời điểm thực thi sau khi duyệt |
| `execution_result` | `varchar(500)` | NULL | Kết quả thực thi hoặc thông báo lỗi |

---

## Nhóm 7: Thanh toán, Hoàn tiền, Webhook & Ca thu ngân (5 bảng)

### 7.1 `payments` — Giao dịch thanh toán hóa đơn (1-1 với đơn hàng)
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã thanh toán |
| `order_id` | `integer` | NOT NULL, UNIQUE, FK → `orders(id)` | Đơn hàng được thanh toán |
| `amount` | `numeric(14,0)` | NOT NULL | Tổng số tiền thanh toán |
| `method` | `varchar(255)` | NOT NULL, CHECK | Phương thức chính: `CASH`, `CARD`, `BANK_TRANSFER`, `E_WALLET` |
| `status` | `varchar(255)` | NOT NULL, CHECK | Trạng thái: `PENDING`, `PAID`, `REFUNDED` |
| `cash_received` | `numeric(14,0)` | NULL | Tiền mặt khách đưa |
| `change_amount` | `numeric(14,0)` | NULL | Tiền thừa trả lại khách |
| `reference_code` | `varchar(100)` | NULL | Mã tham chiếu giao dịch ngân hàng / POS / ví |
| `received_by` | `integer` | FK → `staffs(id)` | Thu ngân nhận tiền (`NULL` nếu tự động xác nhận qua SePay webhook) |
| `paid_at` | `timestamp(6)` | NOT NULL | Thời điểm thanh toán |
| `refunded_by` | `integer` | FK → `staffs(id)` | Người hoàn tiền (legacy) |
| `refunded_at` | `timestamp(6)` | NULL | Thời điểm hoàn tiền (legacy) |

### 7.2 `payment_tenders` — Chi tiết tách phương thức thanh toán (Split Tender)
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã dòng phương thức |
| `payment_id` | `integer` | NOT NULL, FK → `payments(id)` ON DELETE CASCADE | Giao dịch thanh toán cha |
| `method` | `varchar(20)` | NOT NULL, CHECK | `CASH`, `CARD`, `BANK_TRANSFER`, `E_WALLET` |
| `amount` | `numeric(14,0)` | NOT NULL, CHECK (`> 0`) | Số tiền trả bằng phương thức này |
| `cash_received` | `numeric(14,0)` | NULL | Tiền mặt khách đưa (nếu `CASH`) |
| `change_amount` | `numeric(14,0)` | NULL | Tiền thừa (nếu `CASH`) |
| `reference_code` | `varchar(100)` | NULL | Mã giao dịch đối chiếu |

### 7.3 `refunds` — Bản ghi hoàn tiền (hỗ trợ hoàn từng phần)
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã hoàn tiền |
| `payment_id` | `integer` | NOT NULL, FK → `payments(id)` | Giao dịch thanh toán gốc |
| `order_id` | `integer` | NOT NULL, FK → `orders(id)` | Đơn hàng gốc |
| `branch_id` | `integer` | NOT NULL, FK → `branches(id)` | Chi nhánh thực hiện |
| `amount` | `numeric(12,0)` | NOT NULL, CHECK (`> 0`) | Số tiền hoàn |
| `method` | `varchar(20)` | NOT NULL, CHECK | Phương thức hoàn: `CASH`, `CARD`, `BANK_TRANSFER`, `E_WALLET` |
| `status` | `varchar(20)` | NOT NULL, DEFAULT `'REQUESTED'`, CHECK | `REQUESTED`, `APPROVED`, `PROCESSING`, `REFUNDED`, `REJECTED`, `FAILED` |
| `reason` | `varchar(500)` | NOT NULL | Lý do hoàn tiền |
| `approval_request_id` | `integer` | FK → `approval_requests(id)` | Yêu cầu phê duyệt liên kết |
| `requested_by` | `integer` | FK → `staffs(id)` | Người yêu cầu hoàn |
| `requested_at` | `timestamp(6)` | NOT NULL | Thời điểm yêu cầu |
| `decided_by` | `integer` | FK → `staffs(id)` | Quản lý duyệt hoàn |
| `decided_at` | `timestamp(6)` | NULL | Thời điểm duyệt |
| `refunded_by` | `integer` | FK → `staffs(id)` | Nhân viên thực chi hoàn tiền |
| `refunded_at` | `timestamp(6)` | NULL, CHECK | Thời điểm hoàn tất (bắt buộc khi `status = 'REFUNDED'`) |
| `external_reference` | `varchar(100)` | NULL | Mã giao dịch hoàn tiền ngân hàng/thẻ |
| `failure_reason` | `varchar(500)` | NULL | Lý do lỗi nếu hoàn tiền thất bại |
| `cash_session_id` | `integer` | FK → `cash_sessions(id)` | Ca thu ngân phát sinh khoản hoàn tiền |

### 7.4 `cash_sessions` — Ca két tiền của thu ngân
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã ca két |
| `branch_id` | `integer` | NOT NULL, FK → `branches(id)` | Chi nhánh |
| `cashier_id` | `integer` | NOT NULL, FK → `staffs(id)` | Thu ngân phụ trách ca |
| `opened_at` | `timestamp(6)` | NOT NULL | Thời điểm mở ca |
| `opening_cash` | `numeric(12,0)` | NOT NULL, DEFAULT `0` | Tiền mặt đầu ca |
| `closed_at` | `timestamp(6)` | NULL | Thời điểm chốt ca |
| `invoice_count` | `integer` | NULL | Số hóa đơn đã thu trong ca |
| `total_cash` | `numeric(12,0)` | NULL | Tổng thu tiền mặt |
| `total_card` | `numeric(12,0)` | NULL | Tổng thu thẻ |
| `total_transfer` | `numeric(12,0)` | NULL | Tổng thu chuyển khoản |
| `total_other` | `numeric(12,0)` | NULL | Tổng thu ví điện tử / khác |
| `total_refunded_cash` | `numeric(12,0)` | NULL | Tổng tiền mặt đã hoàn trả khách trong ca |
| `expected_cash` | `numeric(12,0)` | NULL | Tiền mặt lý thuyết cuối ca (`opening + total_cash - total_refunded_cash`) |
| `counted_cash` | `numeric(12,0)` | NULL | Tiền mặt thực tế kiểm đếm lúc chốt ca |
| `note` | `varchar(500)` | NULL | Ghi chú chênh lệch két |

### 7.5 `sepay_webhook_events` — Nhật ký chống trùng lặp webhook SePay
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `bigint` | PK, IDENTITY | Mã bản ghi |
| `sepay_tx_id` | `bigint` | NOT NULL, UNIQUE | Mã giao dịch SePay gửi sang |
| `reference_code` | `varchar(100)` | NULL | Mã tham chiếu ngân hàng |
| `order_code` | `varchar(50)` | NULL | Mã đơn hàng khớp nội dung chuyển khoản |
| `transfer_amount` | `numeric(14,0)` | NOT NULL | Số tiền chuyển khoản nhận được |
| `outcome` | `varchar(40)` | NOT NULL | Kết quả xử lý webhook |
| `received_at` | `timestamp` | NOT NULL, DEFAULT `CURRENT_TIMESTAMP` | Thời điểm nhận webhook |

---

## Nhóm 8: Khách hàng, Khuyến mãi & CSKH (6 bảng)

### 8.1 `customers` — Hồ sơ khách hàng thành viên
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã khách hàng |
| `phone` | `varchar(20)` | NOT NULL, UNIQUE | Số điện thoại định danh |
| `email` | `varchar(255)` | UNIQUE | Email |
| `full_name` | `varchar(255)` | NULL | Họ và tên |
| `birth_date` | `timestamp(6)` | NULL | Ngày sinh |
| `points` | `integer` | NOT NULL | Điểm tích lũy hiện có |
| `total_spent` | `numeric(14,0)` | NOT NULL | Tổng chi tiêu tích lũy |
| `tier` | `varchar(20)` | NOT NULL, DEFAULT `'BRONZE'`, CHECK | Hạng thành viên: `BRONZE`, `SILVER`, `GOLD`, `PLATINUM` |
| `password_hash` | `varchar(255)` | NULL | Mật khẩu đăng nhập cổng khách hàng (nếu đã đăng ký) |
| `last_login_at` | `timestamp` | NULL | Lần đăng nhập gần nhất |
| `registered_branch_id` | `integer` | FK → `branches(id)` | Chi nhánh tạo/sở hữu hồ sơ khách hàng |
| `created_at` | `timestamp(6)` | NOT NULL | Thời điểm tạo hồ sơ |

### 8.2 `point_transactions` — Lịch sử tích / tiêu điểm thưởng
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã giao dịch điểm |
| `customer_id` | `integer` | NOT NULL, FK → `customers(id)` | Khách hàng |
| `order_id` | `integer` | FK → `orders(id)` | Đơn hàng phát sinh |
| `points` | `integer` | NOT NULL | Số điểm biến động (`+` tích điểm, `-` đổi điểm) |
| `note` | `varchar(255)` | NULL | Diễn giải giao dịch |
| `created_at` | `timestamp(6)` | NOT NULL | Thời điểm phát sinh |

### 8.3 `promotions` — Chương trình khuyến mãi / mã giảm giá
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã khuyến mãi |
| `code` | `varchar(30)` | UNIQUE | Mã nhập giảm giá |
| `name` | `varchar(255)` | NOT NULL | Tên chương trình |
| `discount_type` | `varchar(255)` | NOT NULL, CHECK | Kiểu giảm: `PERCENT`, `FIXED_AMOUNT` |
| `discount_value` | `numeric(12,0)` | NOT NULL | Giá trị giảm (% hoặc số tiền) |
| `max_discount` | `numeric(12,0)` | NULL | Mức giảm tối đa (áp dụng cho `PERCENT`) |
| `min_order_amount` | `numeric(12,0)` | NOT NULL | Giá trị đơn hàng tối thiểu để áp dụng |
| `usage_limit` | `integer` | NULL | Tổng số lượt sử dụng tối đa (`NULL` = không giới hạn) |
| `used_count` | `integer` | NOT NULL | Số lượt đã sử dụng |
| `start_at` | `timestamp(6)` | NOT NULL | Thời điểm bắt đầu hiệu lực |
| `end_at` | `timestamp(6)` | NOT NULL | Thời điểm hết hiệu lực |
| `is_active` | `boolean` | NOT NULL | Bật/tắt chương trình |

### 8.4 `promotion_branches` — Phạm vi chi nhánh áp dụng khuyến mãi
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã bản ghi |
| `promotion_id` | `integer` | NOT NULL, FK → `promotions(id)`, UQ(promotion_id, branch_id) | Chương trình khuyến mãi |
| `branch_id` | `integer` | NOT NULL, FK → `branches(id)` | Chi nhánh được áp dụng |

### 8.5 `support_tickets` — Phiếu hỗ trợ / chăm sóc khách hàng
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã phiếu hỗ trợ |
| `reference_code` | `varchar(20)` | NOT NULL, UNIQUE | Mã tra cứu hiển thị cho khách |
| `access_token_hash` | `varchar(64)` | NOT NULL | SHA-256 hash của token xác thực khách không cần tài khoản |
| `customer_name` | `varchar(100)` | NOT NULL | Tên khách gửi yêu cầu |
| `customer_phone` | `varchar(20)` | NOT NULL | SĐT khách |
| `customer_id` | `integer` | FK → `customers(id)` | Tự liên kết hồ sơ CRM nếu khớp SĐT |
| `branch_id` | `integer` | FK → `branches(id)` | Chi nhánh tiếp nhận xử lý |
| `issue` | `varchar(2000)` | NOT NULL | Mô tả vấn đề ban đầu |
| `status` | `varchar(20)` | NOT NULL, DEFAULT `'OPEN'`, CHECK | `OPEN`, `IN_PROGRESS`, `RESOLVED` |
| `assigned_staff_id` | `integer` | FK → `staffs(id)` | Nhân viên đang phụ trách |
| `created_at` | `timestamp(6)` | NOT NULL | Thời điểm tạo |
| `updated_at` | `timestamp(6)` | NOT NULL | Thời điểm cập nhật |
| `resolved_at` | `timestamp(6)` | NULL, CHECK | Thời điểm giải quyết xong (bắt buộc khi `status = 'RESOLVED'`) |
| `resolved_by` | `integer` | FK → `staffs(id)` | Nhân viên đóng phiếu |

### 8.6 `support_messages` — Tin nhắn trao đổi trong phiếu hỗ trợ
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã tin nhắn |
| `ticket_id` | `integer` | NOT NULL, FK → `support_tickets(id)` | Phiếu hỗ trợ |
| `sender_type` | `varchar(20)` | NOT NULL, CHECK | Người gửi: `CUSTOMER`, `STAFF` |
| `staff_id` | `integer` | FK → `staffs(id)`, CHECK | Nhân viên gửi (bắt buộc khi `sender_type = 'STAFF'`, ngược lại `NULL`) |
| `body` | `varchar(2000)` | NOT NULL | Nội dung tin nhắn |
| `created_at` | `timestamp(6)` | NOT NULL | Thời điểm gửi |

---

## Nhóm 9: Kho, Nhập hàng & Giá vốn (8 bảng)

### 9.1 `ingredients` — Danh mục nguyên liệu
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã nguyên liệu |
| `code` | `varchar(30)` | NOT NULL, UNIQUE | Mã nguyên liệu hiển thị |
| `name` | `varchar(255)` | NOT NULL | Tên nguyên liệu |
| `unit` | `varchar(20)` | NOT NULL | Đơn vị tính chuẩn (`kg`, `g`, `l`, `ml`, `quả`...) |
| `min_stock` | `numeric(12,3)` | NOT NULL | Ngưỡng tồn kho tối thiểu cảnh báo sắp hết |

### 9.2 `branch_inventories` — Tồn kho & giá vốn bình quân theo chi nhánh
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã bản ghi tồn kho |
| `branch_id` | `integer` | NOT NULL, FK → `branches(id)`, UQ(branch_id, ingredient_id) | Chi nhánh |
| `ingredient_id` | `integer` | NOT NULL, FK → `ingredients(id)` | Nguyên liệu |
| `quantity` | `numeric(12,3)` | NOT NULL | Số lượng tồn hiện tại |
| `avg_unit_cost` | `numeric(14,2)` | NOT NULL, DEFAULT `0` | Giá vốn bình quân gia quyền tại chi nhánh |
| `updated_at` | `timestamp(6)` | NOT NULL | Thời điểm cập nhật tồn gần nhất |

### 9.3 `inventory_batches` — Lô hàng tồn kho theo hạn sử dụng (FEFO)
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã lô hàng |
| `branch_id` | `integer` | NOT NULL, FK → `branches(id)` | Chi nhánh lưu kho |
| `ingredient_id` | `integer` | NOT NULL, FK → `ingredients(id)` | Nguyên liệu |
| `purchase_order_id` | `integer` | FK → `purchase_orders(id)` | Đơn nhập hàng tạo lô (nếu nhập từ NCC) |
| `batch_code` | `varchar(60)` | NOT NULL | Mã lô |
| `received_quantity` | `numeric(12,3)` | NOT NULL, CHECK (`> 0`) | Số lượng nhập ban đầu của lô |
| `remaining_quantity` | `numeric(12,3)` | NOT NULL, CHECK (`0..received_quantity`) | Số lượng còn lại trong lô |
| `unit_cost` | `numeric(14,2)` | NOT NULL, DEFAULT `0` | Đơn giá vốn của lô |
| `expiry_date` | `date` | NULL | Hạn sử dụng (phục vụ xuất trước theo FEFO) |
| `received_at` | `timestamp(6)` | NOT NULL | Thời điểm nhập lô |
| `created_by` | `integer` | FK → `staffs(id)` | Nhân viên nhập lô |

### 9.4 `stock_movements` — Sổ cái xuất / nhập / điều chỉnh kho
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã bút toán kho |
| `branch_id` | `integer` | NOT NULL, FK → `branches(id)` | Chi nhánh phát sinh |
| `ingredient_id` | `integer` | NOT NULL, FK → `ingredients(id)` | Nguyên liệu |
| `type` | `varchar(255)` | NOT NULL, CHECK | `IMPORT`, `EXPORT_USAGE`, `EXPORT_KITCHEN`, `WASTE`, `ADJUSTMENT` |
| `quantity` | `numeric(12,3)` | NOT NULL | Số lượng biến động |
| `unit_cost` | `numeric(12,0)` | NULL | Đơn giá tại thời điểm giao dịch |
| `order_id` | `integer` | FK → `orders(id)` | Đơn hàng trừ kho (nếu `EXPORT_USAGE`) |
| `purchase_order_id` | `integer` | FK → `purchase_orders(id)` | Phiếu nhập NCC (nếu `IMPORT`) |
| `note` | `varchar(255)` | NULL | Ghi chú / lý do hao hụt, điều chỉnh |
| `created_by` | `integer` | FK → `staffs(id)` | Nhân viên thực hiện |
| `created_at` | `timestamp(6)` | NOT NULL | Thời điểm ghi nhận |

### 9.5 `suppliers` — Danh mục nhà cung cấp
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã nhà cung cấp |
| `name` | `varchar(255)` | NOT NULL | Tên nhà cung cấp |
| `phone` | `varchar(20)` | NULL | Số điện thoại |
| `email` | `varchar(255)` | UNIQUE | Email |
| `tax_code` | `varchar(20)` | NULL | Mã số thuế |
| `address` | `varchar(500)` | NULL | Địa chỉ |
| `is_active` | `boolean` | NOT NULL | Trạng thái còn hợp tác |

### 9.6 `purchase_orders` — Đơn đặt nhập hàng (PO) & theo dõi công nợ NCC
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã đơn nhập |
| `code` | `varchar(30)` | NOT NULL, UNIQUE | Mã chứng từ PO |
| `branch_id` | `integer` | NOT NULL, FK → `branches(id)` | Chi nhánh nhập hàng |
| `supplier_id` | `integer` | NOT NULL, FK → `suppliers(id)` | Nhà cung cấp |
| `status` | `varchar(255)` | NOT NULL, CHECK | `DRAFT`, `ORDERED`, `PARTIALLY_RECEIVED`, `RECEIVED`, `CANCELLED` |
| `total_amount` | `numeric(14,0)` | NOT NULL | Tổng giá trị đặt mua |
| `received_amount` | `numeric(14,0)` | NOT NULL, DEFAULT `0` | Tổng giá trị hàng đã thực nhận |
| `paid_amount` | `numeric(14,0)` | NOT NULL, DEFAULT `0`, CHECK (`>= 0`) | Tổng số tiền đã thanh toán cho NCC |
| `payment_status` | `varchar(20)` | NOT NULL, DEFAULT `'UNPAID'`, CHECK | Trạng thái công nợ: `UNPAID`, `PARTIAL`, `PAID` |
| `note` | `text` | NULL | Ghi chú đơn hàng |
| `created_by` | `integer` | NOT NULL, FK → `staffs(id)` | Nhân viên tạo PO |
| `created_at` | `timestamp(6)` | NOT NULL | Thời điểm tạo |
| `ordered_at` | `timestamp(6)` | NULL | Thời điểm gửi đặt hàng |
| `received_at` | `timestamp(6)` | NULL | Thời điểm nhận đủ hàng |

### 9.7 `purchase_order_items` — Chi tiết nguyên liệu trong đơn nhập
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã dòng chi tiết |
| `purchase_order_id` | `integer` | NOT NULL, FK → `purchase_orders(id)`, UQ(purchase_order_id, ingredient_id) | Đơn nhập hàng |
| `ingredient_id` | `integer` | NOT NULL, FK → `ingredients(id)` | Nguyên liệu |
| `quantity` | `numeric(12,3)` | NOT NULL | Số lượng đặt mua |
| `received_quantity` | `numeric(12,3)` | NULL | Tổng số lượng đã thực nhận |
| `unit_price` | `numeric(12,0)` | NOT NULL | Đơn giá nhập |

### 9.8 `supplier_payments` — Lịch sử thanh toán công nợ nhà cung cấp
| Cột | Kiểu dữ liệu | Ràng buộc / Khóa | Mô tả |
|---|---|---|---|
| `id` | `integer` | PK, IDENTITY | Mã phiếu chi NCC |
| `purchase_order_id` | `integer` | NOT NULL, FK → `purchase_orders(id)` | Đơn nhập hàng được thanh toán |
| `supplier_id` | `integer` | NOT NULL, FK → `suppliers(id)` | Nhà cung cấp |
| `branch_id` | `integer` | NOT NULL, FK → `branches(id)` | Chi nhánh |
| `amount` | `numeric(14,0)` | NOT NULL, CHECK (`> 0`) | Số tiền thanh toán đợt này |
| `method` | `varchar(20)` | NOT NULL, DEFAULT `'BANK_TRANSFER'`, CHECK | `CASH`, `BANK_TRANSFER`, `CARD`, `OTHER` |
| `reference` | `varchar(100)` | NULL | Mã ủy nhiệm chi / chứng từ |
| `note` | `varchar(500)` | NULL | Ghi chú |
| `paid_by` | `integer` | NOT NULL, FK → `staffs(id)` | Nhân viên ghi nhận thanh toán |
| `paid_at` | `timestamp(6)` | NOT NULL | Thời điểm thanh toán |
