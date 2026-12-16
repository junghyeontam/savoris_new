import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { get, patch, post, put } from '../api/client'
import { MENU, canFrom, type Permission } from '../lib/access'
import { SettingsAdminPage } from './SettingsAdminPage'
import { ReviewsAdminPage } from './ReviewsAdminPage'
import { AuditLogPage } from './AuditLogPage'
import { CustomersAdminPage } from './CustomersAdminPage'
import { PromotionsAdminPage } from './PromotionsAdminPage'

vi.mock('../api/client', () => ({
  ApiError: class ApiError extends Error {},
  apiOrigin: () => 'http://localhost:8080',
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
  del: vi.fn(),
}))
vi.mock('../components/Toast', () => ({ useToast: () => vi.fn() }))
vi.mock('../components/ui/Dialog', async () => {
  const actual = await vi.importActual<typeof import('../components/ui/Dialog')>('../components/ui/Dialog')
  return {
    ...actual,
    promptDialog: vi.fn(async () => 'Vi phạm nội dung'),
    confirmDialog: vi.fn(async () => true),
  }
})
vi.mock('../auth', () => ({
  useAuth: () => ({
    branchId: 1,
    chainWide: false,
    branches: [{ id: 1, code: 'CN01', name: 'Hoàn Kiếm' }],
    setBranchId: vi.fn(),
    can: () => true,
  }),
}))

const OWNER_PERMS: Permission[] = [
  'CHAIN_SCOPE', 'DASHBOARD_VIEW', 'REPORT_VIEW', 'REPORT_EXPORT',
  'RESERVATION_VIEW', 'FLOOR_VIEW', 'ORDER_VIEW', 'TAKEAWAY_VIEW', 'APPROVAL_VIEW', 'KITCHEN_VIEW',
  'MENU_VIEW', 'MENU_MANAGE', 'PRICE_VIEW', 'PAYMENT_VIEW', 'PAYMENT_SETTINGS',
  'BRANCH_MANAGE', 'BRANCH_SETTINGS', 'STAFF_VIEW', 'STAFF_MANAGE', 'AUDIT_VIEW',
  'CUSTOMER_MANAGE', 'HR_VIEW', 'HR_PERIOD_UNLOCK',
]

const MANAGER_PERMS: Permission[] = [
  'DASHBOARD_VIEW', 'REPORT_VIEW', 'REPORT_EXPORT',
  'RESERVATION_VIEW', 'RESERVATION_MANAGE',
  'FLOOR_VIEW', 'FLOOR_MANAGE', 'FLOOR_LAYOUT',
  'ORDER_VIEW', 'TAKEAWAY_VIEW', 'TAKEAWAY_MANAGE', 'APPROVAL_VIEW', 'APPROVAL_DECIDE', 'KITCHEN_VIEW',
  'MENU_VIEW', 'MENU_AVAILABILITY', 'PRICE_VIEW', 'PAYMENT_VIEW',
  'STAFF_VIEW', 'STAFF_MANAGE', 'AUDIT_VIEW',
  'CUSTOMER_MANAGE', 'SUPPORT_HANDLE', 'STOCK_MANAGE', 'BRANCH_SETTINGS',
  'HR_VIEW', 'HR_MANAGE',
]

const CASHIER_PERMS: Permission[] = [
  'RESERVATION_VIEW', 'RESERVATION_MANAGE', 'FLOOR_VIEW', 'FLOOR_MANAGE',
  'ORDER_VIEW', 'TAKEAWAY_VIEW', 'TAKEAWAY_MANAGE', 'ORDER_TAKE', 'VOID_REQUEST', 'SERVE',
  'MENU_VIEW', 'PRICE_VIEW',
  'PAYMENT_VIEW', 'PAYMENT_TAKE', 'DISCOUNT_APPLY', 'REFUND_REQUEST',
  'CASH_SESSION', 'CUSTOMER_MANAGE', 'SUPPORT_HANDLE',
]

const KITCHEN_PERMS: Permission[] = ['KITCHEN_VIEW', 'KITCHEN_WORK', 'MENU_VIEW', 'MENU_AVAILABILITY']

function routesFor(perms: Permission[]) {
  const can = canFrom(perms)
  return MENU.filter((m) => m.show(can)).map((m) => m.to)
}

describe('Admin role sidebar matrix & new management pages', () => {
  afterEach(cleanup)
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(put).mockResolvedValue({ percent: 5 } as never)
    vi.mocked(patch).mockResolvedValue({} as never)
  })

  it('shows exact permission-matched menu entries for every consolidated role', () => {
    expect(routesFor(OWNER_PERMS)).toEqual([
      '/admin/overview', '/admin/orders', '/admin/reservations', '/admin/billing', '/admin/stock', '/admin/hr', '/admin/reports', '/admin/menu',
      '/admin/promotions', '/admin/reviews', '/admin/customers', '/admin/branch-schedule',
      '/admin/branches', '/admin/staff', '/admin/audit', '/admin/settings',
    ])

    expect(routesFor(MANAGER_PERMS)).toEqual([
      '/admin/overview', '/admin/orders', '/admin/reservations', '/admin/floor', '/admin/kitchen',
      '/admin/billing', '/admin/stock', '/admin/hr',
      '/admin/support', '/admin/reports', '/admin/menu', '/admin/customers',
      '/admin/branch-schedule', '/admin/staff', '/admin/audit',
    ])

    expect(routesFor(CASHIER_PERMS)).toEqual([
      '/admin/pos', '/admin/orders', '/admin/reservations', '/admin/floor', '/admin/billing', '/admin/support', '/admin/customers',
    ])

    expect(routesFor(KITCHEN_PERMS)).toEqual(['/admin/kitchen'])
  })

  it('SettingsAdminPage loads and saves Service Charge (V32) and VAT', async () => {
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path === '/settings/vat') return { percent: 8 } as never
      if (path === '/settings/service-charge') return { percent: 5 } as never
      return { bank: 'MBBank', accountNumber: '0123456', accountName: 'SAVORIS', autoConfirm: false, webhookPath: '/api/v1/public/sepay/webhook' } as never
    })
    render(<SettingsAdminPage />)
    const scInput = await screen.findByLabelText(/Phí dịch vụ/)
    expect((scInput as HTMLInputElement).value).toBe('5')
    fireEvent.change(scInput, { target: { value: '7' } })
    fireEvent.click(screen.getByRole('button', { name: /Lưu phí dịch vụ/ }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/settings/service-charge', { percent: 7 }))

    // VietQR bank selector & live preview QR
    const preview = await screen.findByAltText(/Mã VietQR xem trước MBBank 0123456/)
    expect(preview).toHaveAttribute('src', expect.stringContaining('acc=0123456&bank=MBBank'))

    vi.mocked(put).mockResolvedValueOnce({
      bank: 'Vietcombank', accountNumber: '9988776655', accountName: 'CONG TY SAVORIS',
      autoConfirm: true, webhookPath: '/api/v1/public/sepay/webhook',
    } as never)
    fireEvent.change(screen.getByLabelText('Ngân hàng VietQR'), { target: { value: 'Vietcombank' } })
    fireEvent.change(screen.getByLabelText('Số tài khoản'), { target: { value: '9988-7766-55' } })
    fireEvent.change(screen.getByLabelText('Chủ tài khoản'), { target: { value: 'cong ty savoris' } })
    fireEvent.click(screen.getByRole('button', { name: /Lưu tài khoản/ }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/settings/branches/1/bank-account', {
      bank: 'Vietcombank',
      accountNumber: '9988776655',
      accountName: 'CONG TY SAVORIS',
    }))
    expect(await screen.findByText(/Tự động xác nhận SePay đang bật/)).toBeInTheDocument()
  })

  it('ReviewsAdminPage displays reviews and moderates visibility via PATCH /reviews/{id}/visibility', async () => {
    vi.mocked(get).mockResolvedValue([{
      id: 9, menuItemId: 1, dishName: 'Phở bò', customerId: 2, customerName: 'Minh Anh',
      rating: 5, comment: 'Ngon xuất sắc', verifiedPurchase: true, hidden: false,
      createdAt: '2026-11-25T10:00:00', updatedAt: '2026-11-25T10:00:00',
    }] as never)
    render(<ReviewsAdminPage />)
    expect(await screen.findByText('Phở bò')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Ẩn$/ }))
    await waitFor(() => expect(patch).toHaveBeenCalledWith('/reviews/9/visibility', { hidden: true, note: 'Vi phạm nội dung' }))
  })

  it('AuditLogPage and CustomersAdminPage render real API payloads', async () => {
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.startsWith('/audit-logs')) {
        return [{
          id: 1, staffName: 'Chủ chuỗi', actorRole: 'OWNER', action: 'SETTING_CHANGED',
          entityType: 'SETTING', entityId: 0, note: 'SC 5%', requestId: 'req-1234567890',
          createdAt: '2026-11-25T10:00:00',
        }] as never
      }
      if (path.startsWith('/customers/search')) {
        return [{
          id: 3, fullName: 'Lan Hương', phone: '0909123456', tier: 'GOLD',
          earnMultiplier: 1.25, points: 540, totalSpent: 18000000, spendToNextTier: 12000000,
        }] as never
      }
      return [] as never
    })

    const { unmount } = render(<AuditLogPage />)
    expect(await screen.findByText('SETTING_CHANGED')).toBeInTheDocument()
    unmount()

    render(<CustomersAdminPage />)
    expect(await screen.findByText('Lan Hương')).toBeInTheDocument()
    expect(screen.getByText('Vàng')).toBeInTheDocument()
  })

  it('PromotionsAdminPage renders standalone and creates a promotion with required startAt and endAt', async () => {
    vi.mocked(get).mockResolvedValue([{
      id: 5, code: 'SAVORIS10', name: 'Giảm 10%', discountType: 'PERCENT', discountValue: 10, maxDiscount: 50000, minOrderAmount: 100000,
      startAt: '2026-11-01T00:00:00', endAt: '2026-12-31T23:59:00', isActive: true,
    }] as never)
    vi.mocked(post).mockResolvedValue({ id: 6, code: 'TAKE20' } as never)
    render(<PromotionsAdminPage />)
    expect(await screen.findByText('SAVORIS10')).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: /Món & Danh mục/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Thêm mã mới/ }))
    fireEvent.change(screen.getByLabelText('Mã khuyến mãi'), { target: { value: 'take20' } })
    fireEvent.change(screen.getByLabelText('Tên / Mô tả'), { target: { value: 'Giảm 20% mang về' } })
    fireEvent.change(screen.getByLabelText('Mức giảm (%)'), { target: { value: '20' } })
    fireEvent.change(screen.getByLabelText('Thời gian bắt đầu'), { target: { value: '2026-11-26T08:00' } })
    fireEvent.change(screen.getByLabelText('Thời gian kết thúc'), { target: { value: '2026-12-26T23:59' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu mã' }))

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        '/promotions',
        expect.objectContaining({
          code: 'TAKE20',
          name: 'Giảm 20% mang về',
          discountType: 'PERCENT',
          discountValue: 20,
          startAt: '2026-11-26T08:00:00',
          endAt: '2026-12-26T23:59:00',
        }),
      ),
    )
  })

  it('PromotionsAdminPage updates an existing promotion and reactivates an inactive one', async () => {
    vi.mocked(get).mockResolvedValue([
      {
        id: 5, code: 'SAVORIS', name: 'giảm 10%', discountType: 'PERCENT', discountValue: 10, maxDiscount: 50000,
        minOrderAmount: 100000, startAt: '2026-11-26T20:49:00', endAt: '2026-12-26T23:59:00',
        isActive: true, branchIds: [1],
      },
      {
        id: 6, code: 'OLD50', name: 'Tạm tắt', discountType: 'FIXED_AMOUNT', discountValue: 50000,
        minOrderAmount: 200000, startAt: '2026-11-01T00:00:00', endAt: '2026-12-31T23:59:00',
        isActive: false, branchIds: [],
      },
    ] as never)

    render(<PromotionsAdminPage />)
    expect(await screen.findByText('SAVORIS')).toBeInTheDocument()

    // Edit SAVORIS: lower minOrderAmount to 1000
    const editButtons = screen.getAllByRole('button', { name: 'Sửa' })
    fireEvent.click(editButtons[0])
    fireEvent.change(screen.getByLabelText('Đơn tối thiểu (VND)'), { target: { value: '1000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu mã' }))

    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        '/promotions/5',
        expect.objectContaining({
          code: 'SAVORIS',
          minOrderAmount: 1000,
          branchIds: [1],
        }),
      ),
    )

    // Reactivate inactive OLD50
    fireEvent.click(screen.getByRole('button', { name: 'Bật lại' }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/promotions/6/activate', {}))
  })
})
