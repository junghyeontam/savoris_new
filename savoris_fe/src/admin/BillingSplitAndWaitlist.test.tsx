import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { del, get, patch, post, postWithHeaders, put } from '../api/client'
import { BillingPage } from './BillingPage'
import { ReservationsPage } from '../pages/ReservationsPage'

vi.mock('../api/client', () => ({
  ApiError: class ApiError extends Error {},
  get: vi.fn(),
  post: vi.fn(),
  postWithHeaders: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
  del: vi.fn(),
  subscribeEvents: () => () => undefined,
}))
vi.mock('../components/Toast', () => ({ useToast: () => vi.fn() }))
vi.mock('../components/ui/Dialog', () => ({ promptDialog: vi.fn() }))
vi.mock('../auth', () => ({
  useAuth: () => ({
    session: { staff: { branchId: 4 } },
    branchId: 4,
    branches: [{ id: 4, code: 'CN01', name: 'Cầu Giấy' }],
    chainWide: false,
    can: (p: string) => ['PAYMENT_TAKE', 'RESERVATION_MANAGE', 'TABLE_ASSIGN'].includes(p),
    role: 'CASHIER',
  }),
}))

describe('V32 UI: split tender, service charge & waitlist', () => {
  afterEach(cleanup)
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(postWithHeaders).mockResolvedValue({} as never)
    vi.mocked(post).mockResolvedValue({} as never)
    vi.mocked(put).mockResolvedValue({} as never)
    vi.mocked(patch).mockResolvedValue({} as never)
  })

  it('displays service charge and submits split tender with Idempotency-Key', async () => {
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.startsWith('/orders/branch/4')) {
        return [{
          id: 55,
          code: 'HD55',
          orderType: 'DINE_IN',
          tableId: 2,
          status: 'OPEN',
          createdAt: '2026-11-25T10:00:00',
          subtotal: 120000,
          serviceChargePercent: 5,
          serviceChargeAmount: 6000,
          vatAmount: 10080,
          totalAmount: 136080,
          items: [{
            id: 9,
            itemName: 'Phở bò đặc biệt',
            quantity: 1,
            amount: 120000,
            status: 'SERVED',
            needsKitchen: true,
          }],
        }] as never
      }
      if (path === '/payments/cash-session') {
        return { openedAt: '2026-11-25T08:00:00', invoiceCount: 0, totalCash: 0, totalCard: 0, totalTransfer: 0 } as never
      }
      return [] as never
    })

    render(<BillingPage />)
    fireEvent.click(await screen.findByRole('button', { name: /HD55/ }))

    expect(await screen.findByText(/Phí dịch vụ \(5%\)/)).toBeInTheDocument()

    // CARD option and manual transaction reference input are removed
    expect(screen.queryByRole('radio', { name: 'Thẻ' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/Mã giao dịch thẻ/)).not.toBeInTheDocument()

    // Enable split tender mode: 60,000 CASH + 76,080 BANK_TRANSFER
    fireEvent.click(screen.getByLabelText(/Chia nhiều phương thức/))
    fireEvent.change(screen.getByLabelText(/Phần 1/), { target: { value: '60000' } })
    fireEvent.change(screen.getByLabelText(/Khách đưa tiền mặt/), { target: { value: '100000' } })
    fireEvent.click(screen.getByRole('button', { name: /Thu 136\.080/ }))

    await waitFor(() => expect(postWithHeaders).toHaveBeenCalledTimes(1))
    const [url, body, headers] = vi.mocked(postWithHeaders).mock.calls[0]
    expect(url).toBe('/payments')
    expect(headers['Idempotency-Key']).toMatch(/^pay-55-/)
    expect(body).toMatchObject({
      orderId: 55,
      tenders: [
        { method: 'CASH', amount: 60000, cashReceived: 100000 },
        { method: 'BANK_TRANSFER', amount: 76080 },
      ],
    })
  })

  it('renders branch waitlist and calls status update endpoint', async () => {
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.startsWith('/branches/4/waitlist')) {
        return [{
          id: 10,
          branchId: 4,
          guestName: 'Nguyễn Minh',
          guestPhone: '0901234567',
          guestCount: 4,
          note: 'Ghế trẻ em',
          status: 'WAITING',
          queuePosition: 1,
          createdAt: '2026-11-25T11:00:00',
        }] as never
      }
      return [] as never
    })

    render(<ReservationsPage />)
    expect(await screen.findByText('Nguyễn Minh')).toBeInTheDocument()
    expect(screen.getByText('#1')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Gọi khách' }))
    await waitFor(() => expect(patch).toHaveBeenCalledWith('/waitlist/10/status', { status: 'NOTIFIED' }))
  })

  it('recognizes server-paid takeaway order and uses single primary handover action when all dishes are ready', async () => {
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.startsWith('/orders/branch/4')) {
        return [{
          id: 77,
          code: 'HD77',
          orderType: 'TAKEAWAY',
          status: 'OPEN',
          paid: true,
          createdAt: '2026-11-25T11:30:00',
          subtotal: 90000,
          vatAmount: 7200,
          totalAmount: 97200,
          items: [{
            id: 90,
            itemName: 'Phở mang về',
            quantity: 1,
            amount: 90000,
            status: 'READY',
            needsKitchen: true,
          }],
        }] as never
      }
      if (path === '/payments/cash-session') {
        return { openedAt: '2026-11-25T08:00:00', invoiceCount: 1, totalCash: 97200, totalCard: 0, totalTransfer: 0 } as never
      }
      return [] as never
    })

    render(<BillingPage />)
    fireEvent.click(await screen.findByRole('button', { name: /HD77/ }))
    expect(screen.queryByRole('button', { name: /Thu 97\.200/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Đã giao món cho khách/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Hoàn tất đơn' })).not.toBeInTheDocument()

    const handoverBtn = await screen.findByRole('button', { name: /Bàn giao & Hoàn tất đơn/ })
    expect(handoverBtn).not.toHaveClass('ap-secondary')
    fireEvent.click(handoverBtn)
    await waitFor(() => expect(put).toHaveBeenCalledWith('/orders/77/takeaway/handover'))
  })

  it('shows partial item handover button when only some dishes in a paid takeaway order are ready', async () => {
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.startsWith('/orders/branch/4')) {
        return [{
          id: 78,
          code: 'HD78',
          orderType: 'TAKEAWAY',
          status: 'OPEN',
          paid: true,
          createdAt: '2026-11-25T11:35:00',
          subtotal: 120000,
          vatAmount: 9600,
          totalAmount: 129600,
          items: [
            { id: 91, itemName: 'Trà đào', quantity: 1, amount: 45000, status: 'READY', needsKitchen: false },
            { id: 92, itemName: 'Lẩu gà', quantity: 1, amount: 75000, status: 'COOKING', needsKitchen: true },
          ],
        }] as never
      }
      if (path === '/payments/cash-session') {
        return { openedAt: '2026-11-25T08:00:00', invoiceCount: 1, totalCash: 129600, totalCard: 0, totalTransfer: 0 } as never
      }
      return [] as never
    })

    render(<BillingPage />)
    fireEvent.click(await screen.findByRole('button', { name: /HD78/ }))
    expect(screen.queryByRole('button', { name: /Bàn giao & Hoàn tất đơn/ })).not.toBeInTheDocument()

    const partialBtn = await screen.findByRole('button', { name: /Đã giao món cho khách \(1\)/ })
    fireEvent.click(partialBtn)
    await waitFor(() => expect(put).toHaveBeenCalledWith('/kitchen/items/91/served'))
  })

  it('lets cashier open a counter takeaway order and pay CASH with quick cash buttons', async () => {
    let createdOrders: unknown[] = []
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.startsWith('/orders/branch/4/refunds-due')) return [] as never
      if (path.startsWith('/orders/branch/4')) return createdOrders as never
      if (path === '/payments/cash-session') {
        return { openedAt: '2026-11-26T08:00:00', invoiceCount: 0, totalCash: 0, totalCard: 0, totalTransfer: 0 } as never
      }
      if (path === '/branches/4/menu') {
        return [{ menuItemId: 12, name: 'Bún chả Hà Nội', price: 75000, available: true, takeawayAvailable: true }] as never
      }
      return [] as never
    })
    vi.mocked(post).mockImplementation(async (path: string) => {
      if (path === '/orders') {
        const ord = {
          id: 88, code: 'HD88', orderType: 'TAKEAWAY', status: 'OPEN', paid: false,
          createdAt: '2026-11-26T10:00:00', subtotal: 75000, vatAmount: 6000, totalAmount: 81000,
          items: [{ id: 101, itemName: 'Bún chả Hà Nội', quantity: 1, amount: 75000, status: 'PENDING', needsKitchen: true }],
        }
        createdOrders = [ord]
        return ord as never
      }
      return {} as never
    })

    render(<BillingPage />)
    const openBtns = await screen.findAllByRole('button', { name: /Tạo đơn mang về tại quầy/ })
    fireEvent.click(openBtns[0])
    fireEvent.click(await screen.findByRole('button', { name: /Bún chả Hà Nội/ }))
    fireEvent.click(screen.getByRole('button', { name: /Tạo đơn & Chuyển sang thu tiền/ }))

    await waitFor(() => expect(post).toHaveBeenCalledWith('/orders', expect.objectContaining({
      branchId: 4, orderType: 'TAKEAWAY', items: [{ menuItemId: 12, quantity: 1 }],
    })))

    // Quick cash "Vừa đủ" then Thu
    fireEvent.click(await screen.findByRole('button', { name: 'Vừa đủ' }))
    fireEvent.click(screen.getByRole('button', { name: /Thu 81\.000/ }))
    await waitFor(() => expect(postWithHeaders).toHaveBeenCalledWith(
      '/payments',
      expect.objectContaining({ orderId: 88, paymentMethod: 'CASH', cashReceived: 81000 }),
      expect.objectContaining({ 'Idempotency-Key': expect.stringMatching(/^pay-88-/) }),
    ))
  })

  it('supports upgraded 2-column POS composer with categories, dish notes, delivery toggle, and promo', async () => {
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.startsWith('/orders/branch/4')) return [] as never
      if (path === '/payments/cash-session') {
        return { openedAt: '2026-11-26T08:00:00', invoiceCount: 0, totalCash: 0, totalCard: 0, totalTransfer: 0 } as never
      }
      if (path === '/branches/4/menu') {
        return [
          { menuItemId: 12, categoryId: 1, name: 'Bún chả Hà Nội', unit: 'Suất', price: 75000, available: true, takeawayAvailable: true, imageUrl: '/images/menu/MC01.jpg' },
          { menuItemId: 13, categoryId: 2, name: 'Trà đào cam sả', unit: 'Ly', price: 45000, available: true, takeawayAvailable: true, imageUrl: '/images/menu/DU01.jpg' },
        ] as never
      }
      if (path === '/menu-categories/search?q=') {
        return [
          { id: 1, name: 'Món chính', sortOrder: 1, isActive: true },
          { id: 2, name: 'Đồ uống', sortOrder: 2, isActive: true },
        ] as never
      }
      return [] as never
    })
    vi.mocked(post).mockResolvedValue({
      id: 91, code: 'HD91', orderType: 'TAKEAWAY', status: 'OPEN', paid: false, totalAmount: 162000, items: [],
    } as never)

    render(<BillingPage />)
    const openBtns = await screen.findAllByRole('button', { name: /Tạo đơn mang về tại quầy/ })
    fireEvent.click(openBtns[0])

    // Filter by category tab "Đồ uống"
    fireEvent.click(await screen.findByRole('tab', { name: /Đồ uống/ }))
    expect(screen.getByRole('button', { name: /Trà đào cam sả/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Bún chả Hà Nội/ })).not.toBeInTheDocument()

    // Add Trà đào twice and add inline note
    fireEvent.click(screen.getByRole('button', { name: /Trà đào cam sả/ }))
    fireEvent.click(screen.getByRole('button', { name: /Tăng Trà đào cam sả/ }))
    fireEvent.click(screen.getByRole('button', { name: /Ghi chú món/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Ít đường' }))

    // DELIVERY is retired: only takeaway orders are created at counter
    expect(screen.queryByRole('radio', { name: /Giao hàng/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Tạo đơn & Chuyển sang thu tiền/ }))

    await waitFor(() => expect(post).toHaveBeenCalledWith('/orders', expect.objectContaining({
      branchId: 4,
      orderType: 'TAKEAWAY',
      items: [{ menuItemId: 13, quantity: 2, notes: 'Ít đường' }],
    })))
  })

  it('hides counter order creation and disables payment button until cashier opens a cash session', async () => {
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.startsWith('/orders/branch/4/refunds-due')) return [] as never
      if (path.startsWith('/orders/branch/4')) {
        return [{
          id: 95,
          code: 'HD95',
          orderType: 'TAKEAWAY',
          status: 'OPEN',
          paid: false,
          createdAt: '2026-11-26T10:00:00',
          subtotal: 75000,
          vatAmount: 6000,
          totalAmount: 81000,
          items: [{ id: 105, itemName: 'Bún chả Hà Nội', quantity: 1, amount: 75000, status: 'PENDING', needsKitchen: true }],
        }] as never
      }
      if (path === '/payments/cash-session') return null as never
      return [] as never
    })

    render(<BillingPage />)
    expect(await screen.findByText(/Chưa mở ca thu ngân\. Vui lòng mở ca/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Tạo đơn mang về tại quầy/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mở ca' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mở ca thu ngân' })).toBeInTheDocument()

    // Selecting an unpaid order disables the Thu button and prompts to open a cash session
    fireEvent.click(screen.getByRole('button', { name: /HD95/ }))
    expect(await screen.findByText(/Hãy mở ca trước khi thu tiền hóa đơn này/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Vừa đủ' }))
    expect(screen.getByRole('button', { name: /Thu 81\.000/ })).toBeDisabled()
  })

  it('displays dynamic VietQR on counter billing, updates split-tender amount, and opens customer QR modal', async () => {
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.startsWith('/orders/branch/4/refunds-due')) return [] as never
      if (path.startsWith('/orders/branch/4')) {
        return [{
          id: 56,
          code: 'B4-261128-0002',
          orderType: 'TAKEAWAY',
          takeawayStage: 'CONFIRMED',
          status: 'OPEN',
          paid: false,
          transferClaimedAt: '2026-11-28T16:38:00',
          createdAt: '2026-11-28T16:37:00',
          subtotal: 80000,
          vatAmount: 6400,
          totalAmount: 86400,
          items: [{ id: 19, itemName: 'Bánh xèo miền Tây', quantity: 1, amount: 80000, status: 'PENDING', needsKitchen: true }],
        }] as never
      }
      if (path === '/payments/cash-session') {
        return { openedAt: '2026-11-28T08:00:00', invoiceCount: 1, totalCash: 0, totalCard: 0, totalTransfer: 86400 } as never
      }
      if (path === '/payments/orders/56/vietqr') {
        return {
          orderId: 56,
          orderCode: 'B4-261128-0002',
          orderTotal: 86400,
          amount: 86400,
          transferContent: 'B4-261128-0002',
          configured: true,
          dynamicQr: true,
          qrUrl: 'https://qr.sepay.vn/img?acc=0987654321&bank=MBBank&amount=86400&des=B4-261128-0002&template=compact',
          bank: 'MBBank',
          accountNumber: '0987654321',
          accountName: 'CONG TY SAVORIS',
          autoConfirm: false,
          partial: false,
          paid: false,
          transferClaimedAt: '2026-11-28T16:38:00',
        } as never
      }
      if (path === '/payments/orders/56/vietqr?amount=36400') {
        return {
          orderId: 56,
          orderCode: 'B4-261128-0002',
          orderTotal: 86400,
          amount: 36400,
          transferContent: 'B4-261128-0002',
          configured: true,
          dynamicQr: true,
          qrUrl: 'https://qr.sepay.vn/img?acc=0987654321&bank=MBBank&amount=36400&des=B4-261128-0002&template=compact',
          bank: 'MBBank',
          accountNumber: '0987654321',
          accountName: 'CONG TY SAVORIS',
          autoConfirm: false,
          partial: true,
          paid: false,
        } as never
      }
      return [] as never
    })

    render(<BillingPage />)
    fireEvent.click(await screen.findByRole('button', { name: /B4-261128-0002/ }))

    // Transfer claimed badge & alert visible
    expect(await screen.findByText(/Khách đã báo chuyển khoản/)).toBeInTheDocument()

    // Switch payment method to Chuyển khoản / VietQR
    fireEvent.click(screen.getByRole('radio', { name: /Chuyển khoản \/ VietQR/ }))

    const qrImg = await screen.findByAltText('Mã VietQR hóa đơn B4-261128-0002')
    expect(qrImg).toHaveAttribute('src', expect.stringContaining('acc=0987654321&bank=MBBank&amount=86400'))
    expect(screen.getByText('0987654321')).toBeInTheDocument()
    expect(screen.getByText('CONG TY SAVORIS')).toBeInTheDocument()
    expect(screen.getByText('Xác nhận thủ công')).toBeInTheDocument()

    // Open customer-facing enlarged QR modal
    fireEvent.click(screen.getByRole('button', { name: /Phóng to QR cho khách/ }))
    expect(await screen.findByRole('dialog', { name: /Mã VietQR hóa đơn B4-261128-0002/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Đóng mã QR' }))

    // Enable split tender: 36,400 BANK_TRANSFER + 50,000 CARD
    fireEvent.click(screen.getByLabelText(/Chia nhiều phương thức/))
    fireEvent.change(screen.getByLabelText(/Phần 1/), { target: { value: '36400' } })
    await waitFor(() => expect(get).toHaveBeenCalledWith('/payments/orders/56/vietqr?amount=36400'))
    expect(await screen.findByText(/Chia phương thức · Xác nhận tay/)).toBeInTheDocument()
  })

  it('lets cashier look up member on BillingPage, caps points to order subtotal, and applies loyalty discount', async () => {
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.startsWith('/orders/branch/4/refunds-due')) return [] as never
      if (path.startsWith('/orders/branch/4')) {
        return [{
          id: 88,
          code: 'B4-261220-0088',
          branchId: 4,
          orderType: 'DINE_IN',
          tableId: 3,
          tableName: 'S3',
          status: 'OPEN',
          paid: false,
          createdAt: '2026-12-20T15:00:00',
          subtotal: 75000,
          vatAmount: 6000,
          totalAmount: 81000,
          items: [{ id: 1, itemName: 'Chả giò giòn rụm', quantity: 1, amount: 75000, status: 'READY' }],
        }] as never
      }
      if (path === '/payments/cash-session') {
        return { openedAt: '2026-12-20T08:00:00', invoiceCount: 0, totalCash: 0, totalCard: 0, totalTransfer: 0 } as never
      }
      if (path.startsWith('/customers/by-phone?phone=0374838483')) {
        return { id: 7, fullName: 'Nguyễn Ngọc Nam', phone: '0374838483', points: 117 } as never
      }
      return [] as never
    })
    vi.mocked(put).mockResolvedValueOnce({} as never)

    render(<BillingPage />)
    fireEvent.click(await screen.findByRole('button', { name: /B4-261220-0088/ }))

    fireEvent.change(await screen.findByLabelText('SĐT hội viên đổi điểm'), { target: { value: '0374838483' } })
    fireEvent.click(screen.getByRole('button', { name: /Tra hội viên/ }))

    // Max points capped to 75 (for 75,000 subtotal), NOT 117
    const maxBtn = await screen.findByRole('button', { name: 'Dùng tối đa (75)' })
    fireEvent.click(maxBtn)
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng điểm' }))

    await waitFor(() => expect(put).toHaveBeenCalledWith('/orders/88/loyalty', {
      customerId: 7,
      pointsToUse: 75,
    }))
  })

  it('applies and removes a promotion code on an open order from counter billing', async () => {
    let applied = false
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.startsWith('/orders/branch/4')) {
        return [{
          id: 89,
          code: 'B4-261221-0089',
          branchId: 4,
          orderType: 'DINE_IN',
          tableId: 4,
          tableName: 'S4',
          status: 'OPEN',
          paid: false,
          createdAt: '2026-12-21T10:00:00',
          subtotal: 200000,
          promotionId: applied ? 5 : undefined,
          promotionCode: applied ? 'SAVORIS' : undefined,
          discountAmount: applied ? 20000 : 0,
          vatAmount: applied ? 14400 : 16000,
          totalAmount: applied ? 194400 : 216000,
          items: [{ id: 1, itemName: 'Bò lúc lắc', quantity: 1, amount: 200000, status: 'SERVED' }],
        }] as never
      }
      if (path === '/payments/cash-session') {
        return { openedAt: '2026-12-21T08:00:00', invoiceCount: 0, totalCash: 0, totalCard: 0, totalTransfer: 0 } as never
      }
      return [] as never
    })
    vi.mocked(put).mockImplementationOnce(async () => {
      applied = true
      return { id: 89, promotionId: 5, promotionCode: 'SAVORIS', discountAmount: 20000 } as never
    })
    vi.mocked(del).mockImplementationOnce(async () => {
      applied = false
      return { id: 89, discountAmount: 0 } as never
    })

    render(<BillingPage />)
    fireEvent.click(await screen.findByRole('button', { name: /B4-261221-0089/ }))

    fireEvent.change(await screen.findByLabelText('Mã giảm giá'), { target: { value: 'savoris' } })
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng' }))

    await waitFor(() => expect(put).toHaveBeenCalledWith('/orders/89/promotion', { code: 'SAVORIS' }))
    expect(await screen.findByText(/Đang áp dụng: SAVORIS/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Bỏ mã' }))
    await waitFor(() => expect(del).toHaveBeenCalledWith('/orders/89/promotion'))
  })
})
