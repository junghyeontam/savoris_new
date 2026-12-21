// What the signed-in account may do, as sent by the server (StaffResponse.permissions). Screens and menus are built
// from permissions, never from the job title; the server enforces the same permissions on every call.
export type Permission =
  | 'CHAIN_SCOPE' | 'DASHBOARD_VIEW' | 'REPORT_VIEW' | 'REPORT_EXPORT'
  | 'RESERVATION_VIEW' | 'RESERVATION_MANAGE'
  | 'FLOOR_VIEW' | 'FLOOR_MANAGE' | 'FLOOR_LAYOUT'
  | 'ORDER_VIEW' | 'ORDER_TAKE' | 'VOID_REQUEST' | 'SERVE'
  | 'APPROVAL_VIEW' | 'APPROVAL_DECIDE'
  | 'KITCHEN_VIEW' | 'KITCHEN_WORK'
  | 'MENU_VIEW' | 'MENU_MANAGE' | 'MENU_AVAILABILITY' | 'PRICE_VIEW'
  | 'PAYMENT_VIEW' | 'PAYMENT_TAKE' | 'DISCOUNT_APPLY' | 'REFUND_REQUEST' | 'CASH_SESSION' | 'PAYMENT_SETTINGS'
  | 'BRANCH_MANAGE' | 'BRANCH_SETTINGS' | 'STAFF_VIEW' | 'STAFF_MANAGE' | 'AUDIT_VIEW'
  | 'CUSTOMER_MANAGE' | 'SUPPORT_HANDLE' | 'STOCK_MANAGE'
  | 'TAKEAWAY_VIEW' | 'TAKEAWAY_MANAGE'
  | 'HR_VIEW' | 'HR_MANAGE' | 'HR_PERIOD_UNLOCK'

export type Can = (permission: Permission) => boolean

export const ROLES = ['OWNER', 'BRANCH_MANAGER', 'CASHIER', 'KITCHEN'] as const
export type Role = typeof ROLES[number]

export const ROLE_NAME: Record<string, string> = {
  OWNER: 'Quản trị chuỗi',
  BRANCH_MANAGER: 'Quản lý cơ sở',
  CASHIER: 'Máy POS Quầy',
  KITCHEN: 'Màn hình Bếp & Bar',
}

// Roles a branch manager may create in their own branch; the owner creates any role
export const BRANCH_TEAM: Role[] = ['CASHIER', 'KITCHEN']
// Roles that work on the whole chain and belong to no branch
export const CHAIN_ROLES: Role[] = ['OWNER']

export function canFrom(permissions?: string[]): Can {
  const set = new Set(permissions ?? [])
  return (permission) => set.has(permission)
}

/** The owner runs the chain: sees branches' screens only through a branch, in view mode */
export const isOwner = (can: Can) => can('BRANCH_MANAGE')
/** Owner reads every branch */
export const isChainWide = (can: Can) => can('CHAIN_SCOPE')

export interface MenuEntry { to: string; label: string; group: 'Vận hành' | 'Kinh doanh' | 'Hệ thống'; icon: string; show: (can: Can) => boolean }

// The admin menu, in order. Each entry appears only when the account may use it.
export const MENU: MenuEntry[] = [
  // Vận hành hằng ngày
  { to: '/admin/overview', label: 'Tổng quan', group: 'Vận hành', icon: 'overview', show: (can) => can('DASHBOARD_VIEW') },
  { to: '/admin/pos', label: 'Bán hàng (POS)', group: 'Vận hành', icon: 'pos', show: (can) => can('ORDER_TAKE') },
  { to: '/admin/orders', label: 'Đơn hàng & Mang về', group: 'Vận hành', icon: 'orders', show: (can) => can('ORDER_VIEW') || can('TAKEAWAY_VIEW') },
  { to: '/admin/reservations', label: 'Đặt bàn & Hàng chờ', group: 'Vận hành', icon: 'reservations', show: (can) => can('RESERVATION_VIEW') },
  { to: '/admin/floor', label: 'Sơ đồ bàn', group: 'Vận hành', icon: 'floor', show: (can) => can('FLOOR_VIEW') && !isOwner(can) },
  { to: '/admin/kitchen', label: 'Màn hình bếp', group: 'Vận hành', icon: 'kitchen', show: (can) => can('KITCHEN_VIEW') && !isOwner(can) },
  { to: '/admin/billing', label: 'Thanh toán', group: 'Vận hành', icon: 'billing', show: (can) => can('PAYMENT_VIEW') },
  { to: '/admin/stock', label: 'Kho & Cung ứng', group: 'Vận hành', icon: 'stock', show: (can) => can('STOCK_MANAGE') || (can('MENU_MANAGE') && can('CHAIN_SCOPE')) },
  { to: '/admin/hr', label: 'Nhân sự & Chấm công', group: 'Vận hành', icon: 'hr', show: (can) => can('HR_VIEW') },
  { to: '/admin/support', label: 'Hỗ trợ khách hàng', group: 'Vận hành', icon: 'support', show: (can) => can('SUPPORT_HANDLE') },

  // Kinh doanh, Thực đơn & Khách hàng
  { to: '/admin/reports', label: 'Báo cáo doanh thu', group: 'Kinh doanh', icon: 'reports', show: (can) => can('REPORT_VIEW') },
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

export type PortalBase = '/admin' | '/quanly' | '/thungan' | '/bep'

export function roleBase(role?: string): PortalBase {
  if (role === 'BRANCH_MANAGER') return '/quanly'
  if (role === 'CASHIER') return '/thungan'
  if (role === 'KITCHEN') return '/bep'
  return '/admin'
}

export function portalPath(subPath: string, role?: string): string {
  const base = roleBase(role)
  const clean = subPath.startsWith('/admin/')
    ? subPath.slice('/admin'.length)
    : subPath === '/admin'
      ? ''
      : subPath.startsWith('/')
        ? subPath
        : `/${subPath}`
  return `${base}${clean}`
}

/** Where an account lands right after signing in */
export function homePath(can: Can, role?: string): string {
  const base = roleBase(role)
  if (can('DASHBOARD_VIEW')) return `${base}/overview`
  if (can('ORDER_TAKE')) return `${base}/pos`
  if (can('PAYMENT_TAKE')) return `${base}/billing`
  if (can('RESERVATION_MANAGE')) return `${base}/reservations`
  if (can('KITCHEN_WORK')) return `${base}/kitchen`
  if (can('REPORT_VIEW')) return `${base}/reports`
  return `${base}/no-access`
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
export const PAYMENT_METHOD_LABEL: Record<string, string> = { CASH: 'Tiền mặt', CARD: 'Thẻ', BANK_TRANSFER: 'Chuyển khoản / VietQR' }
export const TAKEAWAY_STAGE_LABEL: Record<string, string> = {
  PENDING: 'Chờ xác nhận',
  CONFIRMED: 'Đang chế biến',
  PREPARING: 'Đang chế biến',
  PACKING: 'Sẵn sàng nhận món',
  READY_FOR_PICKUP: 'Sẵn sàng nhận món',
  HANDED_OVER: 'Đã bàn giao',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
  REJECTED: 'Đã từ chối',
}

export const TAKEAWAY_FILTER_STAGES: Array<[string, string]> = [
  ['PENDING', 'Chờ xác nhận'],
  ['PREPARING', 'Đang chế biến'],
  ['READY_FOR_PICKUP', 'Sẵn sàng nhận món'],
  ['COMPLETED', 'Hoàn thành'],
  ['CANCELLED', 'Đã hủy'],
  ['REJECTED', 'Đã từ chối'],
]

export interface RoleMatrixRow {
  role: Role
  label: string
  scope: string
  home: string
  capabilities: string
  restrictions: string
}

/** Authoritative summary of all 4 consolidated roles (mirrors RolePermissions.java & MENU) */
export const ROLE_MATRIX: RoleMatrixRow[] = [
  {
    role: 'OWNER',
    label: 'Quản trị chuỗi',
    scope: 'Toàn chuỗi (CHAIN_SCOPE)',
    home: '/admin/overview',
    capabilities: 'Tổng quan, Đơn hàng & Mang về (chỉ xem toàn chuỗi), Báo cáo doanh thu & lợi nhuận / Xuất CSV-Excel, Đối soát Hóa đơn & Ca thu ngân (chỉ đọc), Kho & Cung ứng (xem toàn chuỗi), Nhân sự & Chấm công (quản lý hồ sơ nhân viên theo chi nhánh, xem bảng công toàn chuỗi, xuất Excel, mở khóa kỳ công), Quản lý Chi nhánh, Thực đơn gốc & Giá, Mã khuyến mãi, Kiểm duyệt đánh giá, Khách hàng & Hội viên (quản lý toàn chuỗi & theo chi nhánh), Tài khoản & Phân quyền toàn chuỗi, Giờ mở cửa, Nhật ký, Cài đặt hệ thống (VAT, Phí dịch vụ, Ngân hàng/VietQR).',
    restrictions: 'Chỉ xem ở cấp vận hành bàn/đơn mang về/bếp/thu ngân/điểm danh/chốt kỳ công; không trực tiếp gọi món, xác nhận/từ chối mang về, thu tiền, mở ca thu ngân, chấm công hay duyệt yêu cầu chi nhánh.',
  },
  {
    role: 'BRANCH_MANAGER',
    label: 'Quản lý cơ sở',
    scope: 'Chi nhánh được giao',
    home: '/quanly/overview',
    capabilities: 'Tổng quan & Báo cáo CN, Quản lý & tiếp nhận Đơn hàng & Mang về, Đặt bàn & Hàng chờ, Sơ đồ bàn & Bố cục, Xem Bếp/Bar, Phê duyệt 2 cấp (giảm giá vượt ngưỡng, hoàn tiền), Kho & Nhập hàng & Kiểm kho/Báo hủy, Nhân sự & Chấm công CN (thêm/sửa/xóa hồ sơ NV, ca mẫu, điểm danh, chốt công tháng), Hỗ trợ KH, Bật/tắt món CN, Khách hàng, Giờ mở cửa CN, Tài khoản máy trạm CN (POS/KDS), Nhật ký CN.',
    restrictions: 'Không xem/sửa chi nhánh khác; không tạo/sửa thực đơn gốc, khuyến mãi, VAT, ngân hàng; không mở khóa kỳ công đã chốt; không tự duyệt yêu cầu của chính mình.',
  },
  {
    role: 'CASHIER',
    label: 'Máy POS Quầy',
    scope: 'Chi nhánh được giao',
    home: '/thungan/pos',
    capabilities: 'Bán hàng & Gọi món tại bàn (mở bàn, gọi thêm món, ghi chú dị ứng, bưng món SERVE, hủy món trực tiếp không cần quản lý duyệt), Thu tiền tại quầy (Tiền mặt/Thẻ/VietQR/Split Tender), Tạo đơn mang về tại quầy, Áp mã khuyến mãi & Giảm giá (≤ ngưỡng hoặc gửi duyệt), Tách hóa đơn, Hoàn tiền 2 cấp & Tất toán hoàn chuyển khoản, Mở/Chốt ca thu ngân, Đặt bàn & Waitlist & Xếp bàn, Sơ đồ bàn (nhận khách, chuyển/gộp bàn), Xử lý đơn mang về, Khách hàng & Hội viên, Hỗ trợ KH.',
    restrictions: 'Phải có ca thu ngân mở tại chi nhánh trước khi tạo đơn hàng và phải mở ca riêng trước khi thu tiền; không tự duyệt giảm giá vượt ngưỡng hay hoàn tiền; không sửa kho, thực đơn gốc, nhân sự hay bố cục bàn.',
  },
  {
    role: 'KITCHEN',
    label: 'Màn hình Bếp & Bar',
    scope: 'Trạm Bếp & Quầy bar tại chi nhánh được giao',
    home: '/bep/kitchen',
    capabilities: 'Màn hình KDS chung lọc linh hoạt Tất cả / Bếp / Quầy bar (bấm ra món trực tiếp), Báo sự cố món (hết nguyên liệu/chậm/không làm được), Bật/tắt trạng thái còn món tại chi nhánh.',
    restrictions: 'Không xem giá bán, hóa đơn, doanh thu hay thông tin khách hàng.',
  },
]
