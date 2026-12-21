import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { get, post } from '../api/client'
import { BillingPage } from './BillingPage'
import { StockImport } from '../pages/StockImport'

const toastSpy = vi.fn()

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return {
    ...actual,
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    subscribeEvents: vi.fn(() => () => undefined),
  }
})
vi.mock('../components/Toast', () => ({ useToast: () => toastSpy }))
vi.mock('../components/ui/Dialog', () => ({
  confirmDialog: vi.fn(async () => true),
  promptDialog: vi.fn(async () => 'Lý do'),
}))
vi.mock('../auth', () => ({
  useAuth: () => ({
    session: { staff: { id: 3, branchId: 1, role: 'BRANCH_MANAGER' } },
    branchId: 1,
    branches: [{ id: 1, code: 'CN01', name: 'Hoàn Kiếm' }],
    chainWide: false,
    can: (p: string) => ['PAYMENT_VIEW', 'APPROVAL_VIEW', 'APPROVAL_DECIDE', 'STOCK_MANAGE'].includes(p),
  }),
}))

describe('Branch Manager audit FE fixes', () => {
  afterEach(cleanup)

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(post).mockResolvedValue({ created: 0, updated: 1 } as never)
  })

  it('BillingPage shows only refund approval tab and hides manual discount controls', async () => {
    vi.mocked(get).mockResolvedValue([] as never)
    render(<BillingPage />)
    expect(screen.getByRole('tab', { name: /Duyệt hoàn đơn/ })).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: /Hàng chờ duyệt/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: /Yêu cầu của tôi/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/Giảm thủ công/)).not.toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Hóa đơn/ })).toBeInTheDocument()
  })

  it('Invoices aggregates split-tender amounts accurately per payment method in summary bar', async () => {
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.startsWith('/payments?')) {
        return [{
          paymentId: 91,
          orderId: 500,
          orderCode: 'B1-SPLIT-01',
          branchId: 1,
          orderType: 'DINE_IN',
          subtotal: 300000,
          discount: 0,
          vatAmount: 0,
          amount: 300000,
          method: 'CARD',
          status: 'PAID',
          paidAt: '2026-12-16T12:00:00',
          tenders: [
            { method: 'CASH', amount: 100000 },
            { method: 'CARD', amount: 200000 },
          ],
        }] as never
      }
      return [] as never
    })

    render(<BillingPage />)
    fireEvent.click(screen.getByRole('tab', { name: /Hóa đơn/ }))

    expect(await screen.findByText(/Tiền mặt:/)).toBeInTheDocument()
    const summaryText = screen.getByText(/Tổng thu/).parentElement?.textContent ?? ''
    expect(summaryText).toContain('100.000')
    expect(summaryText).toContain('200.000')
  })

  it('StockImport parses thousands-separated CSV quantities like "1,500" correctly without turning into 1.5', async () => {
    render(<StockImport branchId={1} onImported={async () => {}} />)
    const csv = new File(['Tên nguyên liệu,Đơn vị,Tồn kho,Tồn tối thiểu\n"Bột mì","kg","1,500","100"\n'], 'stock.csv', { type: 'text/csv' })
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    Object.defineProperty(csv, 'text', { value: async () => 'Tên nguyên liệu,Đơn vị,Tồn kho,Tồn tối thiểu\n"Bột mì","kg","1,500","100"\n' })
    fireEvent.change(input, { target: { files: [csv] } })

    expect(await screen.findByText('Bột mì')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Nhập .* nguyên liệu/ }))

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/inventory/branch/1/import', {
        rows: [{ name: 'Bột mì', unit: 'kg', quantity: 1500, minStock: 100 }],
      }),
    )
  })
})
