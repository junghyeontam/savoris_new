import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { waitDuration } from '../lib/format'
import { get, getWithHeaders } from '../api/client'
import { BillingPage } from '../admin/BillingPage'
import { TakeawayAlerts, useTakeawayReminders } from './TakeawayAlerts'

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return {
    ...actual,
    get: vi.fn(),
    getWithHeaders: vi.fn(),
    postWithHeaders: vi.fn(),
    put: vi.fn(),
    subscribeEvents: vi.fn(() => () => {}),
  }
})

vi.mock('../auth', () => ({
  useAuth: () => ({
    branchId: 1,
    role: 'CASHIER',
    branches: [{ id: 1, code: 'CN01', name: 'Hoàn Kiếm' }],
    can: (p: string) => ['PAYMENT_TAKE', 'PAYMENT_VIEW', 'REFUND_REQUEST', 'DISCOUNT_APPLY'].includes(p),
  }),
}))

vi.mock('../components/Toast', () => ({ useToast: () => vi.fn() }))

function AlertsHarness({ orders, refunds }: { orders: any[]; refunds?: any[] }) {
  const { alerts, dismiss, dismissAll } = useTakeawayReminders(orders, refunds, true)
  return (
    <TakeawayAlerts
      alerts={alerts}
      onOpen={() => {}}
      onDismiss={dismiss}
      onDismissAll={dismissAll}
      onRefunded={() => {}}
      settling={null}
    />
  )
}

describe('waitDuration & TakeawayAlerts', () => {
  afterEach(() => {
    cleanup()
    window.sessionStorage.clear()
    vi.clearAllMocks()
  })

  it('formats wait durations cleanly across minutes, hours, and days', () => {
    expect(waitDuration(45)).toBe('45 phút')
    expect(waitDuration(135)).toBe('2g 15p')
    expect(waitDuration(120)).toBe('2 giờ')
    expect(waitDuration(4825)).toBe('3 ngày 8g')
  })

  it('persists dismissed alerts in sessionStorage and keeps refund alerts visible on dismissAll', () => {
    const staleReadyAt = new Date(Date.now() - 4825 * 60_000).toISOString()
    const baseOrders = [1, 2, 3].map((idx) => ({
      id: idx,
      code: `B1-261216-000${idx}`,
      orderType: 'TAKEAWAY',
      status: 'OPEN',
      items: [{ id: idx * 10, itemName: 'Gỏi cuốn', status: 'READY', readyAt: staleReadyAt }],
      totalAmount: 70200,
    }))
    const refunds = [
      { id: 99, code: 'B1-261216-0099', orderType: 'TAKEAWAY', status: 'CANCELLED', totalAmount: 100000, refundDueAt: staleReadyAt },
    ]

    const { unmount } = render(<AlertsHarness orders={baseOrders} refunds={refunds} />)
    expect(screen.getByText(/B1-261216-0001 đã xong 3 ngày 8g/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Đóng tất cả' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Đóng tất cả' }))
    expect(screen.queryByText(/B1-261216-0001 đã xong/)).not.toBeInTheDocument()
    expect(screen.getByText(/B1-261216-0099 đã huỷ nhưng khách đã chuyển/)).toBeInTheDocument()

    // Remounting reads dismissed keys back from sessionStorage
    unmount()
    render(<AlertsHarness orders={baseOrders} refunds={refunds} />)
    expect(screen.queryByText(/B1-261216-0001 đã xong/)).not.toBeInTheDocument()
    expect(screen.getByText(/B1-261216-0099 đã huỷ nhưng khách đã chuyển/)).toBeInTheDocument()
  })

  it('prevents duplicate payment method selection in BillingPage split tender mode', async () => {
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.startsWith('/orders/branch/1/refunds-due')) return [] as never
      if (path.startsWith('/orders/branch/1')) {
        return [{
          id: 50,
          code: 'B1-TEST-0050',
          orderType: 'DINE_IN',
          tableId: 3,
          tableName: 'B03',
          status: 'OPEN',
          paid: false,
          totalAmount: 100000,
          subtotal: 100000,
          vatAmount: 0,
          createdAt: '2026-12-16T12:00:00',
          items: [{ id: 1, itemName: 'Bún chả', quantity: 1, amount: 100000, status: 'SERVED' }],
        }] as never
      }
      if (path === '/payments/cash-session') {
        return { id: 1, openedAt: '2026-12-16T08:00:00', invoiceCount: 0, totalCash: 0, totalCard: 0, totalTransfer: 0 } as never
      }
      return [] as never
    })
    void getWithHeaders

    render(<MemoryRouter><BillingPage /></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', { name: /Bàn B03 · B1-TEST-0050/ }))
    fireEvent.click(screen.getByLabelText(/Chia nhiều phương thức/))

    // Switch primary tender to bank transfer: second method must not remain bank transfer
    fireEvent.click(screen.getByRole('radio', { name: 'Chuyển khoản / VietQR' }))
    const split2Select = screen.getByLabelText(/Phần 2/) as HTMLSelectElement
    expect(split2Select.value).not.toBe('BANK_TRANSFER')
    const optionValues = [...split2Select.options].map((o) => o.value)
    expect(optionValues).not.toContain('BANK_TRANSFER')
  })
})
