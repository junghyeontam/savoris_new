// What the signed-in account may do, as sent by the server (StaffResponse.permissions). Screens and menus are built
// from permissions, never from the job title; the server enforces the same permissions on every call.
export type Permission =
  | 'CHAIN_SCOPE' | 'DASHBOARD_VIEW' | 'REPORT_VIEW' | 'REPORT_EXPORT'
  | 'RESERVATION_VIEW' | 'RESERVATION_MANAGE'
  | 'FLOOR_VIEW' | 'FLOOR_VIEW_OWN' | 'FLOOR_MANAGE' | 'FLOOR_LAYOUT' | 'TABLE_ASSIGN'
  | 'ORDER_VIEW' | 'ORDER_VIEW_OWN' | 'ORDER_TAKE' | 'BILL_REQUEST' | 'VOID_REQUEST' | 'SERVE'
  | 'APPROVAL_VIEW' | 'APPROVAL_DECIDE'
  | 'KITCHEN_VIEW' | 'KITCHEN_WORK'
  | 'MENU_VIEW' | 'MENU_MANAGE' | 'MENU_AVAILABILITY' | 'PRICE_VIEW'
  | 'PAYMENT_VIEW' | 'PAYMENT_TAKE' | 'DISCOUNT_APPLY' | 'REFUND_REQUEST' | 'CASH_SESSION' | 'PAYMENT_SETTINGS'
  | 'BRANCH_MANAGE' | 'BRANCH_SETTINGS' | 'STAFF_VIEW' | 'STAFF_MANAGE' | 'SHIFT_MANAGE' | 'AUDIT_VIEW'
  | 'CUSTOMER_MANAGE' | 'SUPPORT_HANDLE' | 'STOCK_MANAGE'
  | 'TAKEAWAY_VIEW' | 'TAKEAWAY_MANAGE'

export type Can = (permission: Permission) => boolean

export const ROLES = ['OWNER', 'BRANCH_MANAGER', 'HOST', 'WAITER', 'CASHIER', 'KITCHEN', 'BAR', 'ACCOUNTANT'] as const
export type Role = typeof ROLES[number]

export const ROLE_NAME: Record<string, string> = {
  OWNER: 'Chủ chuỗi',
  BRANCH_MANAGER: 'Quản lý chi nhánh',
  HOST: 'Lễ tân',
  WAITER: 'Phục vụ',
  CASHIER: 'Thu ngân',
  KITCHEN: 'Bếp',
  BAR: 'Bar',
  ACCOUNTANT: 'Kế toán',
}

// Roles a branch manager may create in their own branch; the owner creates any role
export const BRANCH_TEAM: Role[] = ['HOST', 'WAITER', 'CASHIER', 'KITCHEN', 'BAR']
// Roles that work on the whole chain and belong to no branch
export const CHAIN_ROLES: Role[] = ['OWNER', 'ACCOUNTANT']

export function canFrom(permissions?: string[]): Can {
  const set = new Set(permissions ?? [])
  return (permission) => set.has(permission)
}

/** The owner runs the chain: sees branches' screens only through a branch, in view mode */
export const isOwner = (can: Can) => can('BRANCH_MANAGE')
/** Owner and accountant read every branch */
export const isChainWide = (can: Can) => can('CHAIN_SCOPE')
/** The waiter works from the phone screen */
export const isWaiter = (can: Can) => can('ORDER_TAKE')

export interface MenuEntry { to: string; label: string; group: 'Vận hành' | 'Kinh doanh' | 'Hệ thống'; icon: string; show: (can: Can) => boolean }

// The admin menu, in order. Each entry appears only when the account may use it.
export const MENU: MenuEntry[] = [
  // Vận hành hằng ngày
  { to: '/admin/overview', label: 'Tổng quan', group: 'Vận hành', icon: 'overview', show: (can) => can('DASHBOARD_VIEW') },
  { to: '/admin/orders', label: 'Đơn hàng & Mang về', group: 'Vận hành', icon: 'orders', show: (can) => (can('ORDER_VIEW') || can('TAKEAWAY_VIEW')) && !isWaiter(can) },
  { to: '/admin/reservations', label: 'Đặt bàn & Hàng chờ', group: 'Vận hành', icon: 'reservations', show: (can) => can('RESERVATION_VIEW') && !isWaiter(can) },
  { to: '/admin/floor', label: 'Sơ đồ bàn', group: 'Vận hành', icon: 'floor', show: (can) => can('FLOOR_VIEW') && !isOwner(can) },
  { to: '/admin/kitchen', label: 'Màn hình bếp', group: 'Vận hành', icon: 'kitchen', show: (can) => can('KITCHEN_VIEW') && !isOwner(can) },
  { to: '/admin/billing', label: 'Thanh toán', group: 'Vận hành', icon: 'billing', show: (can) => can('PAYMENT_VIEW') && !isOwner(can) },
  { to: '/admin/stock', label: 'Kho & Cung ứng', group: 'Vận hành', icon: 'stock', show: (can) => can('STOCK_MANAGE') },
  { to: '/admin/shifts', label: 'Ca làm & Bảng công', group: 'Vận hành', icon: 'shifts', show: (can) => can('SHIFT_MANAGE') },
  { to: '/admin/my-shifts', label: 'Ca của tôi', group: 'Vận hành', icon: 'myShifts', show: (can) => !isChainWide(can) && !isWaiter(can) },
  { to: '/admin/support', label: 'Hỗ trợ khách hàng', group: 'Vận hành', icon: 'support', show: (can) => can('SUPPORT_HANDLE') },

  // Kinh doanh, Thực đơn & Khách hàng
  { to: '/admin/reports', label: 'Báo cáo & Lợi nhuận', group: 'Kinh doanh', icon: 'reports', show: (can) => can('REPORT_VIEW') },
  { to: '/admin/menu', label: 'Thực đơn', group: 'Kinh doanh', icon: 'menu', show: (can) => can('MENU_MANAGE') || (can('MENU_AVAILABILITY') && can('STAFF_MANAGE')) },
  { to: '/admin/promotions', label: 'Mã giảm giá', group: 'Kinh doanh', icon: 'promotions', show: (can) => can('MENU_MANAGE') && can('CHAIN_SCOPE') },
  { to: '/admin/reviews', label: 'Đánh giá món ăn', group: 'Kinh doanh', icon: 'reviews', show: (can) => can('MENU_MANAGE') && can('CHAIN_SCOPE') },
  { to: '/admin/customers', label: 'Khách hàng & Hội viên', group: 'Kinh doanh', icon: 'customers', show: (can) => can('CUSTOMER_MANAGE') },

  // Hệ thống, Cơ sở & Bảo mật
  { to: '/admin/branch-schedule', label: 'Giờ mở cửa & đặt bàn', group: 'Hệ thống', icon: 'schedule', show: (can) => can('BRANCH_SETTINGS') },
  { to: '/admin/branches', label: 'Chi nhánh', group: 'Hệ thống', icon: 'branches', show: (can) => can('BRANCH_MANAGE') },
  { to: '/admin/staff', label: 'Tài khoản & Phân quyền', group: 'Hệ thống', icon: 'staff', show: (can) => can('STAFF_VIEW') },
  { to: '/admin/audit', label: 'Nhật ký hoạt động', group: 'Hệ thống', icon: 'audit', show: (can) => can('AUDIT_VIEW') },
  { to: '/admin/settings', label: 'Cài đặt hệ thống', group: 'Hệ thống', icon: 'settings', show: (can) => can('PAYMENT_SETTINGS') && can('CHAIN_SCOPE') },
]

/** Where an account lands right after signing in */
export function homePath(can: Can): string {
  if (isWaiter(can)) return '/phuc-vu'
  if (can('DASHBOARD_VIEW')) return '/admin/overview'
  if (can('RESERVATION_MANAGE')) return '/admin/reservations'
  if (can('PAYMENT_TAKE')) return '/admin/billing'
  if (can('KITCHEN_WORK')) return '/admin/kitchen'
  if (can('REPORT_VIEW')) return '/admin/reports'
  return '/admin/no-access'
}

export const BRANCH_STATUS_LABEL: Record<string, string> = { ACTIVE: 'Đang hoạt động', INACTIVE: 'Tạm ngưng', CLOSED: 'Lưu trữ' }
export const TABLE_STATUS_LABEL: Record<string, string> = {
  AVAILABLE: 'Trống', RESERVED: 'Đã đặt', OCCUPIED: 'Có khách', AWAITING_PAYMENT: 'Chờ thanh toán', CLEANING: 'Cần dọn', MAINTENANCE: 'Bảo trì',
}
export const RESERVATION_STATUS_LABEL: Record<string, string> = {
  PENDING: 'Chờ xác nhận', CONFIRMED: 'Đã xác nhận', CHECKED_IN: 'Khách đã đến', SEATED: 'Đã vào bàn', COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy', REJECTED: 'Từ chối', NO_SHOW: 'Khách không đến', EXPIRED: 'Hết hạn giữ chỗ',
}
export const APPROVAL_TYPE_LABEL: Record<string, string> = { VOID_ITEM: 'Hủy món đã gửi bếp', DISCOUNT: 'Giảm giá vượt mức', REFUND: 'Hoàn tiền' }
export const APPROVAL_STATUS_LABEL: Record<string, string> = { PENDING: 'Chờ duyệt', APPROVED: 'Đã duyệt', REJECTED: 'Từ chối', EXECUTED: 'Đã thực hiện', FAILED: 'Duyệt nhưng không thực hiện được' }
export const REFUND_STATUS_LABEL: Record<string, string> = { REQUESTED: 'Chờ duyệt', APPROVED: 'Đã duyệt', PROCESSING: 'Chờ ngân hàng chuyển hoàn', REFUNDED: 'Đã hoàn', REJECTED: 'Từ chối', FAILED: 'Không thành công' }
/** An approval that went through (carried out, or legacy approved) */
export const approvalDone = (status?: string) => status === 'APPROVED' || status === 'EXECUTED'
export const PAYMENT_METHOD_LABEL: Record<string, string> = { CASH: 'Tiền mặt', CARD: 'Thẻ', BANK_TRANSFER: 'Chuyển khoản / VietQR', E_WALLET: 'Ví điện tử' }
export const TAKEAWAY_STAGE_LABEL: Record<string, string> = {
  PENDING: 'Chờ xác nhận',
  CONFIRMED: 'Đã xác nhận',
  PREPARING: 'Đang chế biến',
  PACKING: 'Đang đóng gói',
  READY_FOR_PICKUP: 'Sẵn sàng nhận món',
  COMPLETED: 'Đã bàn giao',
  CANCELLED: 'Đã hủy',
  REJECTED: 'Đã từ chối',
}

export interface RoleMatrixRow {
  role: Role
  label: string
  scope: string
  home: string
  capabilities: string
  restrictions: string
}

/** Authoritative summary of all 8 backend roles (mirrors RolePermissions.java & MENU) */
export const ROLE_MATRIX: RoleMatrixRow[] = [
  {
    role: 'OWNER',
    label: 'Chủ chuỗi',
    scope: 'Toàn chuỗi (CHAIN_SCOPE)',
    home: '/admin/overview',
    capabilities: 'Tổng quan, Đơn hàng & Mang về (chỉ xem toàn chuỗi) & Báo cáo toàn chuỗi, Quản lý Chi nhánh, Thực đơn gốc & Giá, Mã khuyến mãi, Kiểm duyệt đánh giá, Tài khoản & Phân quyền toàn chuỗi, Giờ mở cửa, Nhật ký, Cài đặt hệ thống (VAT, Phí dịch vụ, Ngân hàng/VietQR).',
    restrictions: 'Chỉ xem ở cấp vận hành bàn/đơn mang về/bếp/thu ngân; không trực tiếp gọi món, xác nhận/từ chối mang về, thu tiền, mở ca thu ngân hay duyệt yêu cầu chi nhánh.',
  },
  {
    role: 'BRANCH_MANAGER',
    label: 'Quản lý chi nhánh',
    scope: 'Chi nhánh được giao',
    home: '/admin/overview',
    capabilities: 'Tổng quan & Báo cáo CN, Quản lý & tiếp nhận Đơn hàng & Mang về, Đặt bàn & Hàng chờ, Sơ đồ bàn & Bố cục & Phân công phục vụ, Xem Bếp/Bar, Phê duyệt 2 cấp (hủy món, giảm giá vượt ngưỡng, hoàn tiền), Kho & Lô FEFO & Chuyển kho & Nhập hàng, Ca làm & Bảng công, Hỗ trợ KH, Bật/tắt món CN, Khách hàng, Giờ mở cửa CN, Quản lý nhân sự đội CN, Nhật ký CN.',
    restrictions: 'Không xem/sửa chi nhánh khác; không tạo/sửa thực đơn gốc, khuyến mãi, VAT, ngân hàng; không tự duyệt yêu cầu của chính mình.',
  },
  {
    role: 'HOST',
    label: 'Lễ tân',
    scope: 'Chi nhánh được giao',
    home: '/admin/reservations',
    capabilities: 'Tiếp nhận/xác nhận/từ chối/đóng gói đơn mang về tại CN, Đặt bàn trực tuyến/điện thoại, Xác nhận/Check-in/Xếp bàn, Danh sách chờ (Waitlist), Sơ đồ bàn (nhận khách vãng lai, chuyển/gộp/tách bàn, phân công phục vụ), Khách hàng & Hội viên, Hỗ trợ khách hàng, Ca của tôi (chấm công).',
    restrictions: 'Không gọi món tại bàn, không thu tiền/hoàn tiền/xem doanh thu, không sửa giá món, không thao tác bếp hay kho.',
  },
  {
    role: 'WAITER',
    label: 'Phục vụ',
    scope: 'Chỉ các bàn được phân công & đơn mang về tại CN',
    home: '/phuc-vu',
    capabilities: 'Mở đơn tại bàn & mang đi, Gọi thêm món & ghi chú dị ứng, Tiếp nhận/đóng gói/báo sẵn sàng/bàn giao đơn mang về (khi đã thanh toán), Xác nhận bưng món (SERVE), Gửi yêu cầu hủy món đã vào bếp (VOID_REQUEST), Gửi yêu cầu thanh toán (BILL_REQUEST), Xem lịch đặt bàn, Chấm công Ca của tôi.',
    restrictions: 'Chỉ thấy & thao tác các bàn được phân công; không giảm giá, không thu tiền, không hoàn tiền, không mở ca thu ngân, không vào trang quản trị.',
  },
  {
    role: 'CASHIER',
    label: 'Thu ngân',
    scope: 'Chi nhánh được giao',
    home: '/admin/billing',
    capabilities: 'Thu tiền tại quầy (Tiền mặt + tự tính tiền thối, Thẻ, Chuyển khoản/VietQR, Chia nhiều phương thức Split Tender), Tạo đơn mang về tại quầy, Áp mã khuyến mãi & Giảm giá thủ công (≤ ngưỡng hoặc gửi duyệt), Tách hóa đơn, Hủy đơn mang về chưa thanh toán, Hoàn tiền 2 cấp & Tất toán hoàn chuyển khoản, Mở/Chốt ca thu ngân, In & Xuất hóa đơn, Giao món mang về đã xong, Xem sơ đồ bàn, Khách hàng & Hội viên, Hỗ trợ KH, Ca của tôi.',
    restrictions: 'Không tạo đơn tại bàn (DINE_IN), không tự duyệt giảm giá vượt ngưỡng/hoàn tiền, không sửa kho hay thực đơn.',
  },
  {
    role: 'KITCHEN',
    label: 'Đầu bếp',
    scope: 'Trạm Bếp tại chi nhánh được giao',
    home: '/admin/kitchen',
    capabilities: 'Màn hình KDS trạm Bếp (nhận nấu, báo xong), Báo sự cố món (hết nguyên liệu/chậm/không làm được), Bật/tắt trạng thái còn món tại chi nhánh, Ca của tôi (chấm công).',
    restrictions: 'Không thấy món quầy Bar, không xem giá bán, hóa đơn, doanh thu hay khách hàng.',
  },
  {
    role: 'BAR',
    label: 'Pha chế (Bar)',
    scope: 'Trạm Bar tại chi nhánh được giao',
    home: '/admin/kitchen',
    capabilities: 'Màn hình KDS trạm Bar (chỉ đồ uống: nhận pha, báo xong), Báo sự cố món, Bật/tắt trạng thái còn món tại chi nhánh, Ca của tôi (chấm công).',
    restrictions: 'Không thấy món Bếp, không xem giá bán, hóa đơn, doanh thu hay khách hàng.',
  },
  {
    role: 'ACCOUNTANT',
    label: 'Kế toán',
    scope: 'Toàn chuỗi (CHAIN_SCOPE · Chỉ đọc)',
    home: '/admin/reports',
    capabilities: 'Báo cáo doanh thu & Giá vốn/Lợi nhuận toàn chuỗi hoặc theo chi nhánh, Xuất CSV/Excel, Đối soát Hóa đơn & Ca thu ngân (chênh lệch tiền mặt), Xem giá thực đơn.',
    restrictions: 'Chỉ đọc tài chính; không thu tiền, không sửa đơn/món/kho/nhân sự/cài đặt ngân hàng.',
  },
]
