import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { get, put } from '../api/client'
import type { InvoiceResponse } from '../api/admin-types'
import { approvalDone } from '../lib/access'
import { refundableOf } from './BillingPage'
import { KitchenScreen } from './KitchenScreen'

vi.mock('../api/client', () => ({
  ApiError: class ApiError extends Error {}, get: vi.fn(), put: vi.fn(), post: vi.fn(), del: vi.fn(),
  subscribeEvents: () => () => undefined,
}))
vi.mock('../components/Toast', () => ({ useToast: () => vi.fn() }))
vi.mock('../components/ui/Dialog', () => ({ promptDialog: vi.fn(async () => 'Máy nướng hỏng') }))
vi.mock('../auth', () => ({
  useAuth: () => ({ branchId: 4, branches: [{ id: 4, name: 'Cầu Giấy' }], can: (p: string) => ['KITCHEN_WORK', 'MENU_AVAILABILITY'].includes(p), role: 'KITCHEN' }),
}))

const invoice = (over: Partial<InvoiceResponse>): InvoiceResponse => ({
  paymentId: 1, orderId: 1, orderCode: 'HD1', branchId: 4, orderType: 'DINE_IN', subtotal: 100000, discount: 0, vatAmount: 0,
  amount: 100000, method: 'CASH', status: 'PAID', paidAt: '2026-11-25T12:00:00', ...over,
})

describe('Phase 3 screens', () => {
  afterEach(cleanup)
  beforeEach(() => { vi.clearAllMocks(); vi.mocked(put).mockResolvedValue({} as never) })

  it('offers to refund only what is left on a bill', () => {
    expect(refundableOf(invoice({}))).toBe(100000)
    expect(refundableOf(invoice({ refundedAmount: 30000, refundPendingAmount: 50000 }))).toBe(20000)
    expect(refundableOf(invoice({ refundedAmount: 100000 }))).toBe(0)
    expect(refundableOf(invoice({ status: 'REFUNDED' }))).toBe(0)
  })

  it('counts an executed approval as gone through, a failed one not', () => {
    expect(approvalDone('EXECUTED')).toBe(true)
    expect(approvalDone('APPROVED')).toBe(true)
    expect(approvalDone('FAILED')).toBe(false)
    expect(approvalDone('REJECTED')).toBe(false)
  })

  it('shows allergies on the ticket and reports a problem the waiter will see', async () => {
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.includes('/queue')) return [
        { itemId: 7, orderId: 3, orderCode: 'HD3', orderType: 'DINE_IN', tableName: 'B2', itemName: 'Gà nướng', quantity: 1,
          status: 'PENDING', orderedAt: new Date().toISOString(), allergyNote: 'Không đậu phộng', priority: 'NORMAL' },
      ] as never
      return { loadPercent: 10, status: 'NORMAL' } as never
    })
    render(<KitchenScreen />)
    expect(await screen.findByText(/Dị ứng: Không đậu phộng/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Báo sự cố Gà nướng' }))
    fireEvent.click(screen.getByRole('button', { name: 'Không làm được' }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/kitchen/items/7/issue', { type: 'CANNOT_PREPARE', note: 'Máy nướng hỏng' }))
  })
})
