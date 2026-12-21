import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { get, postWithHeaders } from '../api/client'
import type { OrderManagementResponse } from '../api/types'
import { OrdersAdminPage } from './OrdersAdminPage'

vi.mock('../api/client', () => ({
  ApiError: class ApiError extends Error {},
  get: vi.fn(),
  postWithHeaders: vi.fn(),
  put: vi.fn(),
  subscribeEvents: vi.fn(() => () => {}),
}))

vi.mock('../components/ui/Dialog', () => ({
  confirmDialog: vi.fn(async () => true),
}))

vi.mock('../components/Toast', () => ({ useToast: () => vi.fn() }))

let mockAuthState = {
  can: (p: string) =>
    ['ORDER_VIEW', 'PRICE_VIEW', 'TAKEAWAY_VIEW', 'TAKEAWAY_MANAGE', 'PAYMENT_TAKE'].includes(p),
  branchId: 1,
  branches: [{ id: 1, code: 'CN01', name: 'Hoàn Kiếm' }],
  setBranchId: vi.fn(),
}

vi.mock('../auth', () => ({
  useAuth: () => mockAuthState,
}))

const SAMPLE_RESPONSE: OrderManagementResponse = {
  summary: {
    totalOrders: 2,
    takeawayTotal: 1,
    takeawayPending: 1,
    takeawayInProgress: 0,
    takeawayReady: 0,
    takeawayCompleted: 0,
    takeawayCancelled: 0,
    takeawayRevenue: 0,
  },
  orders: [
    {
      id: 101,
      code: 'B1-261213-0003',
      branchId: 1,
      branchCode: 'CN01',
      branchName: 'Hoàn Kiếm',
      orderType: 'TAKEAWAY',
      status: 'AWAITING_PAYMENT',
      takeawayStage: 'PENDING',
      guestName: 'Nguyễn Minh',
      guestPhone: '0912345678',
      payMethod: 'CASH',
      paid: false,
      paymentStatus: 'UNPAID',
      subtotal: 65000,
      vatAmount: 5200,
      totalAmount: 70200,
      paidAmount: 0,
      remainingAmount: 70200,
      createdAt: '2026-12-13T10:15:00',
      pickupAt: '2026-12-13T10:35:00',
      handledByName: 'Thu ngân CN01',
      items: [
        { id: 1, itemName: 'Gỏi cuốn tôm thịt', quantity: 1, amount: 65000, status: 'PENDING' },
      ],
    },
    {
      id: 102,
      code: 'B1-261213-0001',
      branchId: 1,
      branchCode: 'CN01',
      branchName: 'Hoàn Kiếm',
      orderType: 'DINE_IN',
      tableId: 4,
      status: 'OPEN',
      guestName: 'Lê Hồng',
      guestPhone: '0987654321',
      paid: false,
      paymentStatus: 'UNPAID',
      subtotal: 150000,
      serviceChargeAmount: 7500,
      vatAmount: 12600,
      totalAmount: 170100,
      paidAmount: 0,
      remainingAmount: 170100,
      createdAt: '2026-12-13T09:00:00',
      handledByName: 'Phục vụ CN01',
      items: [
        { id: 2, itemName: 'Bún chả Hàng Mành', quantity: 2, amount: 150000, status: 'COOKING' },
      ],
    },
  ],
}

describe('OrdersAdminPage compact master-detail and filters', () => {
  afterEach(cleanup)

  beforeEach(() => {
    vi.clearAllMocks()
    mockAuthState = {
      can: (p: string) =>
        ['ORDER_VIEW', 'PRICE_VIEW', 'TAKEAWAY_VIEW', 'TAKEAWAY_MANAGE', 'PAYMENT_TAKE'].includes(p),
      branchId: 1,
      branches: [{ id: 1, code: 'CN01', name: 'Hoàn Kiếm' }],
      setBranchId: vi.fn(),
    }
    vi.mocked(get).mockResolvedValue(SAMPLE_RESPONSE)
  })

  it('shows only order codes on the left and reveals full details on the right when clicked', async () => {
    render(
      <MemoryRouter>
        <OrdersAdminPage />
      </MemoryRouter>,
    )

    const codeList = await screen.findByRole('list', { name: 'Danh sách mã đơn hàng' })
    const buttons = await within(codeList).findAllByRole('button')
    expect(buttons).toHaveLength(2)
    expect(buttons[0].textContent?.trim()).toBe('B1-261213-0003')
    expect(buttons[1].textContent?.trim()).toBe('B1-261213-0001')

    // First order details visible initially (unpaid AWAITING_PAYMENT -> must confirm transfer before sending to kitchen)
    const firstDetail = screen.getByRole('region', { name: 'Chi tiết đơn B1-261213-0003' })
    expect(firstDetail.textContent).toContain('Nguyễn Minh')
    expect(firstDetail.textContent).toContain('Gỏi cuốn tôm thịt')
    expect(within(firstDetail).getByRole('button', { name: /Xác nhận đã chuyển khoản/ })).toBeInTheDocument()
    expect(within(firstDetail).getByRole('button', { name: /Từ chối đơn/ })).toBeInTheDocument()
    expect(within(firstDetail).queryByRole('button', { name: /Xác nhận & gửi bếp/ })).not.toBeInTheDocument()

    // Click second order code -> switches right detail panel
    fireEvent.click(buttons[1])
    const secondDetail = screen.getByRole('region', { name: 'Chi tiết đơn B1-261213-0001' })
    expect(secondDetail.textContent).toContain('Lê Hồng')
    expect(secondDetail.textContent).toContain('Bún chả Hàng Mành')
    expect(secondDetail.textContent).toContain('Phí phục vụ')
  })

  it('sends accurate query params for date range, status, payment, type switch (clearing stage), and debounced search', async () => {
    render(
      <MemoryRouter>
        <OrdersAdminPage />
      </MemoryRouter>,
    )

    await screen.findByRole('region', { name: 'Chi tiết đơn B1-261213-0003' })

    // Select a takeaway stage, status, and payment filter
    fireEvent.change(screen.getByLabelText('Lọc tiến độ mang về'), { target: { value: 'PENDING' } })
    fireEvent.change(screen.getByLabelText('Lọc trạng thái đơn'), { target: { value: 'OPEN' } })
    fireEvent.change(screen.getByLabelText('Lọc thanh toán'), { target: { value: 'UNPAID' } })

    await waitFor(() => {
      const urls = vi.mocked(get).mock.calls.map(([u]) => String(u))
      expect(
        urls.some((u) => u.includes('takeawayStage=PENDING') && u.includes('status=OPEN') && u.includes('paid=false')),
      ).toBe(true)
    })

    // Switching to Tại nhà hàng hides takeawayStage dropdown and removes takeawayStage param
    fireEvent.click(screen.getByRole('tab', { name: 'Tại nhà hàng' }))
    expect(screen.queryByLabelText('Lọc tiến độ mang về')).toBeNull()

    await waitFor(() => {
      const lastUrl = String(vi.mocked(get).mock.calls.at(-1)?.[0] ?? '')
      expect(lastUrl).toContain('orderType=DINE_IN')
      expect(lastUrl).not.toContain('takeawayStage=')
    })

    // Date clamping when Từ ngày > Đến ngày
    fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '2026-12-10' } })
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2026-12-12' } })
    expect((screen.getByLabelText('Đến ngày') as HTMLInputElement).value).toBe('2026-12-12')

    // Debounced search
    fireEvent.change(screen.getByLabelText('Tìm kiếm đơn hàng'), { target: { value: '0001' } })
    await waitFor(
      () => {
        const lastUrl = String(vi.mocked(get).mock.calls.at(-1)?.[0] ?? '')
        expect(lastUrl).toContain('from=2026-12-12')
        expect(lastUrl).toContain('to=2026-12-12')
        expect(lastUrl).toContain('search=0001')
      },
      { timeout: 1500 },
    )
  })

  it('does not render a redundant scope warning banner when OWNER filters to one branch', async () => {
    mockAuthState = {
      can: (p: string) => ['CHAIN_SCOPE', 'ORDER_VIEW', 'PRICE_VIEW', 'TAKEAWAY_VIEW'].includes(p),
      branchId: 2,
      branches: [
        { id: 1, code: 'CN01', name: 'Hoàn Kiếm' },
        { id: 2, code: 'CN02', name: 'Cầu Giấy' },
      ],
      setBranchId: vi.fn(),
    }

    render(
      <MemoryRouter>
        <OrdersAdminPage />
      </MemoryRouter>,
    )

    await screen.findByRole('list', { name: 'Danh sách mã đơn hàng' })
    expect(screen.queryByText(/Đang lọc riêng phạm vi/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Xem toàn chuỗi' })).not.toBeInTheDocument()
    expect(vi.mocked(get)).toHaveBeenCalledTimes(1)
    expect(String(vi.mocked(get).mock.calls[0]?.[0] ?? '')).toContain('branchId=2')
  })

  it('supports REFUNDED payment filter and displays refundedAmount in detail footer', async () => {
    vi.mocked(get).mockResolvedValue({
      summary: {
        totalOrders: 1,
        takeawayTotal: 1,
        takeawayPending: 0,
        takeawayInProgress: 0,
        takeawayReady: 0,
        takeawayCompleted: 0,
        takeawayCancelled: 1,
        takeawayRevenue: 0,
      },
      orders: [
        {
          id: 201,
          code: 'B1-261215-0009',
          branchId: 1,
          branchCode: 'CN01',
          branchName: 'Hoàn Kiếm',
          orderType: 'TAKEAWAY',
          status: 'CANCELLED',
          guestName: 'Trần An',
          guestPhone: '0911223344',
          paid: false,
          paymentStatus: 'REFUNDED',
          subtotal: 100000,
          vatAmount: 8000,
          totalAmount: 108000,
          paidAmount: 108000,
          refundedAmount: 108000,
          remainingAmount: 0,
          createdAt: '2026-12-15T10:00:00',
          items: [{ id: 11, itemName: 'Bún đậu', quantity: 1, amount: 100000, status: 'SERVED' }],
        },
      ],
    } as never)

    render(
      <MemoryRouter>
        <OrdersAdminPage />
      </MemoryRouter>,
    )

    await screen.findByText('B1-261215-0009')
    const detail = screen.getByRole('region', { name: 'Chi tiết đơn B1-261215-0009' })
    expect(within(detail).getAllByText('Đã hoàn tiền').length).toBeGreaterThanOrEqual(2)

    fireEvent.change(screen.getByLabelText('Lọc thanh toán'), { target: { value: 'REFUNDED' } })
    await waitFor(() => {
      const lastUrl = String(vi.mocked(get).mock.calls.at(-1)?.[0] ?? '')
      expect(lastUrl).toContain('paymentStatus=REFUNDED')
    })
  })

  it('lets cashier directly confirm BANK_TRANSFER on an unclaimed AWAITING_PAYMENT order', async () => {
    let paid = false
    vi.mocked(postWithHeaders).mockImplementation(async () => {
      paid = true
      return { id: 500 } as never
    })
    vi.mocked(get).mockImplementation(async () => ({
      summary: {
        totalOrders: 1,
        takeawayTotal: 1,
        takeawayPending: paid ? 0 : 1,
        takeawayInProgress: paid ? 1 : 0,
        takeawayReady: 0,
        takeawayCompleted: 0,
        takeawayCancelled: 0,
        takeawayRevenue: paid ? 81000 : 0,
      },
      orders: [
        {
          id: 401,
          code: 'B1-261220-0016',
          branchId: 1,
          branchCode: 'CN01',
          branchName: 'Hoàn Kiếm',
          orderType: 'TAKEAWAY',
          orderSource: 'WEB_TAKEAWAY',
          status: paid ? 'OPEN' : 'AWAITING_PAYMENT',
          takeawayStage: paid ? 'PREPARING' : 'PENDING',
          payMethod: 'BANK_TRANSFER',
          paid,
          paymentStatus: paid ? 'PAID' : 'UNPAID',
          guestName: 'Vũ Hoàng Dương',
          guestPhone: '0488883382',
          subtotal: 75000,
          vatAmount: 6000,
          totalAmount: 81000,
          createdAt: '2026-12-20T23:36:00',
          items: [{ id: 1, itemName: 'Chả giò giòn rụm', quantity: 1, amount: 75000, status: 'PENDING' }],
        },
      ],
    }) as never)

    render(
      <MemoryRouter>
        <OrdersAdminPage />
      </MemoryRouter>,
    )

    const confirmBtn = await screen.findByRole('button', { name: /Xác nhận đã chuyển khoản/ })
    fireEvent.click(confirmBtn)

    await waitFor(() =>
      expect(postWithHeaders).toHaveBeenCalledWith(
        '/payments',
        { orderId: 401, paymentMethod: 'BANK_TRANSFER' },
        expect.objectContaining({ 'Idempotency-Key': expect.stringMatching(/^pay-transfer-401-/) }),
      ),
    )
    await waitFor(() => {
      const detail = screen.getByRole('region', { name: 'Chi tiết đơn B1-261220-0016' })
      expect(within(detail).getByText('Đã thanh toán')).toBeInTheDocument()
    })
  })
})
