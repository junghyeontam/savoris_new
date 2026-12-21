import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { get, post, put, subscribeEvents } from '../api/client'
import type { OrderResponse } from '../api/types'
import { Pos } from './Pos'

let mockPerm: ((p: string) => boolean) | undefined
const mockNavigate = vi.fn()
const mockPromptDialog = vi.fn(async () => '500000')

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>()
  return { ...actual, useNavigate: () => mockNavigate }
})

vi.mock('../auth', () => ({
  can: { pos: () => true, cash: () => true, cancelCooking: () => false },
  useAuth: () => ({ branchId: 2, role: 'CASHIER', branches: [{ id: 2, name: 'Cầu Giấy' }], ...(mockPerm ? { can: mockPerm } : {}) }),
}))
vi.mock('../components/Toast', () => ({ useToast: () => vi.fn() }))
vi.mock('../components/ui/Dialog', () => ({
  confirmDialog: vi.fn(async () => true),
  promptDialog: () => mockPromptDialog(),
}))

vi.mock('../api/client', async importOriginal => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return { ...actual, get: vi.fn(), post: vi.fn(), put: vi.fn(), subscribeEvents: vi.fn(() => () => {}) }
})

const tables = [{ id: 10, areaId: 1, name: 'B01', capacity: 4, status: 'AVAILABLE' }]
const areas = [{ id: 1, branchId: 2, name: 'Sảnh chính', floorName: 'Tầng 1', floorSortOrder: 1 }]
const menu = [
  { menuItemId: 7, categoryId: 4, name: 'Phở bò', price: 85000, available: true, needsKitchen: true },
  { menuItemId: 8, categoryId: 5, name: 'Trà đào', price: 45000, available: false, needsKitchen: false },
  { menuItemId: 9, categoryId: 5, name: 'Cà phê sữa đá', price: 30000, available: true, needsKitchen: true },
]
const openOrder: OrderResponse = { id: 99, tableId: 10, code: 'SV-100', orderType: 'DINE_IN', status: 'OPEN', totalAmount: 85000, items: [] }
const activeCashSession = { id: 1, branchId: 2, cashierId: 6, cashierName: 'POS Quầy CN02', openedAt: '2026-12-16T08:00:00', openingCash: 500000, invoiceCount: 2 }

function renderPos() {
  return render(
    <MemoryRouter>
      <Pos />
    </MemoryRouter>,
  )
}

function setupApi(
  order: OrderResponse | null = openOrder,
  options: {
    loadStatus?: string
    acceptingTakeaway?: boolean
    ownSessionOpen?: boolean
    branchSessionOpen?: boolean
    paidStatus?: 'PAID' | 'PENDING' | null
  } = {},
) {
  const ownOpen = options.ownSessionOpen ?? true
  const branchOpen = options.branchSessionOpen ?? ownOpen
  vi.mocked(get).mockImplementation(async path => {
    if (path === '/branches/2/tables') return tables as never
    if (path === '/branches/2/areas') return areas as never
    if (path === '/orders/branch/2') return (order ? [order] : []) as never
    if (path === '/branches/2/menu') return menu as never
    if (path === '/menu-categories/search?q=') return [{ id: 4, name: 'Món chính' }, { id: 5, name: 'Đồ uống' }] as never
    if (path === '/kitchen/branches/2/load') return { status: options.loadStatus ?? 'NORMAL', loadPercent: 35, estimatedWaitMinutes: 8, acceptingTakeaway: options.acceptingTakeaway ?? true } as never
    if (path === '/orders/branch/2/refunds-due') return [] as never
    if (path === '/payments/cash-session') return (ownOpen ? activeCashSession : null) as never
    if (path === '/payments/cash-sessions?branchId=2') return (branchOpen ? [activeCashSession] : []) as never
    if (order && path === `/payments/order/${order.id}`) {
      if (options.paidStatus === 'PAID') return { status: 'PAID', method: 'CASH', amount: 85000, cashReceived: 100000, changeAmount: 15000 } as never
      return null as never
    }
    return [] as never
  })
  vi.mocked(post).mockResolvedValue([] as never)
  vi.mocked(put).mockResolvedValue({} as never)
}

describe('Pos', () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); mockPerm = undefined })

  it('shows branch floors and keeps the menu closed until staff asks to add dishes', async () => {
    setupApi()
    renderPos()

    expect(await screen.findByRole('button', { name: 'Trống 0' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Đang phục vụ 1' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Tầng 1/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Sảnh chính' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Tìm món' })).not.toBeInTheDocument()
    expect(document.querySelector('.pos-left')).toBeInTheDocument()
    expect(document.querySelector('.pos-center')).not.toBeInTheDocument()
    expect(document.querySelector('.pos-order')).not.toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: /Bàn B01/ }))
    expect(await screen.findByRole('button', { name: /Gọi thêm món/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Gọi thêm món/ }))
    expect(await screen.findByRole('textbox', { name: 'Tìm món' })).toBeInTheDocument()
    expect(screen.getByText('Món chính')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Trà đào, hết món' })).toBeDisabled()
    fireEvent.change(screen.getByRole('textbox', { name: 'Tìm món' }), { target: { value: 'phở' } })
    expect(screen.getByRole('button', { name: 'Thêm Phở bò, 85.000 ₫' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Trà đào, hết món' })).not.toBeInTheDocument()
  })

  it('enforces cash session before new order creation without showing warning banners and lets POS open one', async () => {
    setupApi(null, { ownSessionOpen: false, branchSessionOpen: false })
    renderPos()

    expect(await screen.findByRole('button', { name: 'Tạo đơn mang đi' })).toBeDisabled()
    expect(screen.queryByText(/chưa mở ca thu ngân/i)).not.toBeInTheDocument()
    expect(document.querySelector('.pos-session-bar')).not.toBeInTheDocument()

    fireEvent.click(await screen.findByRole('button', { name: /Bàn B01/ }))
    expect(screen.getByRole('button', { name: /Gọi thêm món/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Mở ca thu ngân để gọi món' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Mở ca thu ngân' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/payments/cash-session', { openingCash: 500000 }))
  })

  it('allows a secondary handheld POS in the same branch to open dine-in orders when branch cash session is already open', async () => {
    setupApi(null, { ownSessionOpen: false, branchSessionOpen: true })
    renderPos()

    await waitFor(() => expect(screen.getByRole('button', { name: 'Tạo đơn mang đi' })).toBeEnabled())
    expect(screen.queryByText(/Chi nhánh đang có ca thu ngân mở/i)).not.toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: /Bàn B01/ }))
    expect(screen.getByRole('button', { name: /Gọi thêm món/ })).toBeEnabled()
  })

  it('sends all dishes in one batch without asking staff to assign courses', async () => {
    setupApi()
    renderPos()
    fireEvent.click(await screen.findByRole('button', { name: 'Bàn B01, đang phục vụ' }))
    fireEvent.click(screen.getByRole('button', { name: /Gọi thêm món/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Thêm Phở bò, 85.000 ₫' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Ghi chú Phở bò' }), { target: { value: 'Không hành' } })
    fireEvent.click(screen.getByRole('button', { name: 'Thêm Cà phê sữa đá, 30.000 ₫' }))

    expect(screen.queryByRole('group', { name: 'Đợt gọi món' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Gửi món xuống bếp' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/orders/99/items', {
      items: [
        { menuItemId: 7, quantity: 1, notes: 'Không hành' },
        { menuItemId: 9, quantity: 1 },
      ],
    }))
  })

  it('starts a walk-in takeaway order directly from the POS toolbar', async () => {
    setupApi()
    vi.mocked(post).mockResolvedValue({ id: 101, orderType: 'TAKEAWAY', status: 'OPEN' } as never)
    renderPos()
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo đơn mang đi' }))
    fireEvent.click(await screen.findByRole('button', { name: /Gọi thêm món/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Thêm Phở bò, 85.000 ₫' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tạo đơn & gửi bếp' }))

    await waitFor(() => expect(post).toHaveBeenCalledWith('/orders', expect.objectContaining({
      branchId: 2,
      orderType: 'TAKEAWAY',
      items: [{ menuItemId: 7, quantity: 1 }],
    })))
  })

  it('shows ready status without manual serve button and lets paid dine-in orders complete directly', async () => {
    const paidReady: OrderResponse = { ...openOrder, items: [{ id: 501, itemName: 'Phở bò', menuItemId: 7, quantity: 1, amount: 85000, status: 'READY' }] }
    setupApi(paidReady, { paidStatus: 'PAID' })
    renderPos()
    fireEvent.click(await screen.findByRole('button', { name: /Bàn B01/ }))
    expect((await screen.findAllByText('Đã ra món')).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: /Bưng ra/ })).not.toBeInTheDocument()
    const completeBtn = screen.getByRole('button', { name: /Hoàn tất đơn, trả bàn/ })
    expect(completeBtn).toBeEnabled()
    fireEvent.click(completeBtn)
    await waitFor(() => expect(put).toHaveBeenCalledWith('/orders/99/complete'))
  })

  it('keeps completion blocked while kitchen still has pending dishes and does not show overdue serve warnings', async () => {
    const mixedOrder: OrderResponse = {
      ...openOrder,
      items: [
        { id: 501, itemName: 'Phở bò', quantity: 1, status: 'READY', readyAt: new Date(Date.now() - 11 * 60_000).toISOString() },
        { id: 502, itemName: 'Bún chả', quantity: 1, status: 'PENDING' },
      ],
    }
    setupApi(mixedOrder, { paidStatus: 'PAID' })
    renderPos()

    fireEvent.click(await screen.findByRole('button', { name: /Bàn B01/ }))
    expect(screen.queryByRole('region', { name: /Món chờ bưng quá lâu/ })).not.toBeInTheDocument()
    expect(await screen.findByRole('button', { name: /Còn 1 món bếp đang làm/ })).toBeDisabled()
  })

  it('routes to unified BillingPage (/thungan/billing?order=99) for payment, discounts, and bill splitting', async () => {
    const servedOrder = { ...openOrder, items: [{ id: 501, itemName: 'Phở bò', quantity: 1, amount: 85000, status: 'SERVED' as const }] }
    setupApi(servedOrder)
    renderPos()
    fireEvent.click(await screen.findByRole('button', { name: /Bàn B01/ }))
    fireEvent.click(await screen.findByRole('button', { name: /Thanh toán \/ Giảm giá \/ Tách bill/ }))
    expect(mockNavigate).toHaveBeenCalledWith('/thungan/billing?order=99')
  })

  it('keeps an unpaid web transfer pending and out of the kitchen flow', async () => {
    const webOrder: OrderResponse = { ...openOrder, orderType: 'TAKEAWAY', status: 'AWAITING_PAYMENT', payMethod: 'BANK_TRANSFER' }
    setupApi(webOrder)
    renderPos()
    fireEvent.click(screen.getByRole('button', { name: /Mang về/ }))
    fireEvent.click(await screen.findByRole('button', { name: /SV-100/ }))
    expect(await screen.findByText(/Thu ngân cần xác nhận tiền về/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Xác nhận & gửi bếp/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Xác nhận đã nhận chuyển khoản/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Gọi thêm món/ })).toBeDisabled()
    expect(post).not.toHaveBeenCalled()
  })

  it('pauses new takeaway orders when the kitchen rejects them but keeps dine-in tables selectable', async () => {
    setupApi(openOrder, { loadStatus: 'OVERLOADED', acceptingTakeaway: false })
    renderPos()
    fireEvent.click(screen.getByRole('button', { name: /Mang về/ }))
    expect(await screen.findByRole('button', { name: 'Tạo đơn mang đi' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Tại bàn' }))
    expect(screen.getByRole('button', { name: /Bàn B01/ })).toBeEnabled()
  })

  it('hides billing/takeaway creation controls when account lacks PAYMENT_TAKE', async () => {
    mockPerm = (p) => ['ORDER_TAKE', 'ORDER_VIEW', 'FLOOR_VIEW', 'TAKEAWAY_VIEW', 'SERVE', 'VOID_REQUEST'].includes(p)
    setupApi(openOrder)
    renderPos()
    fireEvent.click(await screen.findByRole('button', { name: /Bàn B01/ }))
    expect(screen.queryByRole('button', { name: 'Tạo đơn mang đi' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Thanh toán/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Yêu cầu thanh toán/ })).not.toBeInTheDocument()
  })

  it('lets staff cancel a cooking kitchen item directly without manager approval', async () => {
    const cookingOrder = { ...openOrder, items: [{ id: 501, itemName: 'Phở bò', menuItemId: 7, quantity: 1, amount: 85000, status: 'COOKING' as const }] }
    setupApi(cookingOrder)
    renderPos()
    fireEvent.click(await screen.findByRole('button', { name: /Bàn B01/ }))
    fireEvent.click(await screen.findByRole('button', { name: /Huỷ món/ }))
    fireEvent.change(screen.getByLabelText('Chọn lý do hủy món'), { target: { value: 'Khách đổi ý' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận hủy' }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/orders/99/items/501/cancel', { reason: 'Khách đổi ý' }))
    expect(put).not.toHaveBeenCalledWith('/orders/99/items/501/void-request', expect.anything())
  })

  it('completes an order only after payment and all live items are served', async () => {
    const servedOrder = { ...openOrder, items: [{ id: 501, itemName: 'Phở bò', quantity: 1, amount: 85000, status: 'SERVED' as const }] }
    setupApi(servedOrder, { paidStatus: 'PAID' })
    renderPos()
    fireEvent.click(await screen.findByRole('button', { name: /Bàn B01/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Hoàn tất đơn, trả bàn' }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/orders/99/complete'))
  })

  it('cancels ready-made READY items directly, blocks ordering on MAINTENANCE/paid orders, lets CLEANING tables mark available, and keeps sibling switcher across split bills', async () => {
    // 1. Ready-made READY item cancels directly instead of Báo bếp hủy
    const readyDrinkOrder: OrderResponse = {
      ...openOrder,
      items: [{ id: 601, itemName: 'Trà đào', menuItemId: 8, quantity: 1, amount: 45000, status: 'READY', needsKitchen: false }],
    }
    setupApi(readyDrinkOrder)
    const { unmount } = renderPos()
    fireEvent.click(await screen.findByRole('button', { name: /Bàn B01/ }))
    expect(screen.queryByRole('button', { name: /Huỷ món/ })).not.toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Huỷ Trà đào' }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/orders/99/items/601/cancel', { reason: 'Huỷ tại quầy' }))
    unmount()

    // 2. Paid open order disables Gọi thêm món
    vi.clearAllMocks()
    setupApi({ ...openOrder, paid: true, items: [{ id: 501, itemName: 'Phở bò', quantity: 1, amount: 85000, status: 'SERVED' }] }, { paidStatus: 'PAID' })
    const r2 = renderPos()
    fireEvent.click(await screen.findByRole('button', { name: /Bàn B01/ }))
    expect(await screen.findByRole('button', { name: /Gọi thêm món/ })).toBeDisabled()
    r2.unmount()

    // 3. MAINTENANCE table disables ordering; CLEANING table exposes Đánh dấu đã dọn (Trống)
    vi.clearAllMocks()
    vi.mocked(get).mockImplementation(async path => {
      if (path === '/branches/2/tables') {
        return [
          { id: 10, areaId: 1, name: 'B01', capacity: 4, status: 'MAINTENANCE' },
          { id: 11, areaId: 1, name: 'B02', capacity: 4, status: 'CLEANING' },
        ] as never
      }
      if (path === '/branches/2/areas') return areas as never
      if (path === '/orders/branch/2') return [] as never
      if (path === '/branches/2/menu') return menu as never
      if (path === '/menu-categories/search?q=') return [{ id: 4, name: 'Món chính' }] as never
      if (path === '/kitchen/branches/2/load') return { status: 'NORMAL', loadPercent: 0, acceptingTakeaway: true } as never
      if (path === '/orders/branch/2/refunds-due') return [] as never
      if (path === '/payments/cash-session') return activeCashSession as never
      if (path === '/payments/cash-sessions?branchId=2') return [activeCashSession] as never
      return [] as never
    })
    const r3 = renderPos()
    fireEvent.click(await screen.findByRole('button', { name: /Bàn B01/ }))
    expect(await screen.findByText(/Bàn đang bảo trì/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Gọi thêm món/ })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: /Bàn B02/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Đánh dấu đã dọn (Trống)' }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/tables/11/status', { status: 'AVAILABLE' }))
    r3.unmount()

    // 4. Two split bills on same table keep table context & sibling switcher when picking the 2nd bill
    vi.clearAllMocks()
    const bill1: OrderResponse = { id: 99, tableId: 10, code: 'B2-261217-0001', orderType: 'DINE_IN', status: 'OPEN', totalAmount: 85000, items: [{ id: 501, itemName: 'Phở bò', quantity: 1, amount: 85000, status: 'SERVED' }] }
    const bill2: OrderResponse = { id: 100, tableId: 10, code: 'B2-261217-0002', orderType: 'DINE_IN', status: 'OPEN', totalAmount: 45000, items: [{ id: 502, itemName: 'Trà đào', quantity: 1, amount: 45000, status: 'SERVED' }] }
    vi.mocked(get).mockImplementation(async path => {
      if (path === '/branches/2/tables') return [{ id: 10, areaId: 1, name: 'B01', capacity: 4, status: 'OCCUPIED' }] as never
      if (path === '/branches/2/areas') return areas as never
      if (path === '/orders/branch/2') return [bill1, bill2] as never
      if (path === '/branches/2/menu') return menu as never
      if (path === '/menu-categories/search?q=') return [{ id: 4, name: 'Món chính' }] as never
      if (path === '/kitchen/branches/2/load') return { status: 'NORMAL', loadPercent: 0, acceptingTakeaway: true } as never
      if (path === '/orders/branch/2/refunds-due') return [] as never
      if (path === '/payments/cash-session') return activeCashSession as never
      if (path === '/payments/cash-sessions?branchId=2') return [activeCashSession] as never
      return null as never
    })
    renderPos()
    fireEvent.click(await screen.findByRole('button', { name: /Bàn B01/ }))
    fireEvent.click(await screen.findByRole('button', { name: '0002' }))
    expect(await screen.findByText(/Bàn có 2 đơn:/)).toBeInTheDocument()
    expect(screen.getByText(/B2-261217-0002 · Tại bàn/)).toBeInTheDocument()
    expect(screen.getByRole('complementary', { name: 'Đơn hàng' })).toHaveTextContent('Bàn B01')
  })

  it('reloads POS branch menu immediately when live branch SSE event fires', async () => {
    const sseListeners: (() => void)[] = []
    vi.mocked(subscribeEvents).mockImplementation((url, cb) => {
      if (url.includes('/branches/2/events')) sseListeners.push(cb)
      return () => {}
    })
    setupApi()
    renderPos()

    await screen.findByRole('button', { name: /Bàn B01/ })
    const beforeMenuCalls = vi.mocked(get).mock.calls.filter(([path]) => path === '/branches/2/menu').length
    expect(beforeMenuCalls).toBeGreaterThanOrEqual(1)

    sseListeners.forEach((fn) => fn())
    await waitFor(() => {
      const afterMenuCalls = vi.mocked(get).mock.calls.filter(([path]) => path === '/branches/2/menu').length
      expect(afterMenuCalls).toBeGreaterThan(beforeMenuCalls)
    })
  })

  it('cancels Bar-routed beverage items directly without manager approval and shows branch sold-out count on Hết hàng button', async () => {
    const barOrder: OrderResponse = {
      ...openOrder,
      items: [{ id: 701, itemName: 'Bia tươi Hà Nội', menuItemId: 8, quantity: 1, amount: 35000, status: 'PENDING', needsKitchen: true }],
    }
    setupApi(barOrder)
    renderPos()

    const outBtn = await screen.findByRole('button', { name: /Hết hàng/ })
    expect(outBtn).toHaveTextContent('1')
    fireEvent.click(outBtn)
    expect(await screen.findByRole('region', { name: 'Món hết hàng & có sẵn' })).toHaveTextContent('Trà đào')

    fireEvent.click(screen.getByRole('button', { name: /Bàn B01/ }))
    fireEvent.click(await screen.findByRole('button', { name: /Huỷ món/ }))
    fireEvent.change(screen.getByLabelText('Chọn lý do hủy món'), { target: { value: 'OTHER' } })
    fireEvent.change(screen.getByPlaceholderText(/Nhập lý do hủy món/), { target: { value: 'Đổi đồ uống' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận hủy' }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/orders/99/items/701/cancel', { reason: 'Đổi đồ uống' }))
    expect(put).not.toHaveBeenCalledWith('/orders/99/items/701/void-request', expect.anything())
  })
})
