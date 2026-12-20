import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ReportsPage } from './ReportsPage'

const getMock = vi.fn()

vi.mock('../api/client', () => ({
  ApiError: class ApiError extends Error {},
  get: (...args: unknown[]) => getMock(...args),
}))

vi.mock('../auth', () => ({
  useAuth: () => ({
    branchId: 1,
    chainWide: false,
    branches: [{ id: 1, code: 'CN01', name: 'Chi nhánh 01' }],
    can: (p: string) => ['REPORT_VIEW', 'REPORT_EXPORT'].includes(p),
  }),
}))

describe('ReportsPage revenue summary', () => {
  beforeEach(() => {
    getMock.mockReset()
  })

  it('loads and displays revenue totals and dish breakdown without gross profit', async () => {
    getMock.mockImplementation((path: string) => {
      if (path.startsWith('/reports/revenue')) {
        return Promise.resolve({
          from: '2026-11-25',
          to: '2026-11-25',
          group: 'DAY',
          branchId: 1,
          totals: { gross: 350000, discount: 30000, refunds: 0, net: 320000, invoices: 1, averageBill: 320000 },
          previous: null,
          series: [],
          byBranch: [],
          byPaymentMethod: [{ method: 'CARD', amount: 320000, invoices: 1 }],
          byDish: [{ menuItemId: 1, name: 'Phở bò', category: 'Món chính', quantity: 2, amount: 320000 }],
          byCategory: [],
          byHour: [],
          byOrderType: [],
        })
      }
      return Promise.resolve({})
    })

    render(<ReportsPage />)
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Báo cáo Doanh thu' })).toBeInTheDocument()
      expect(screen.queryByText('Lợi nhuận gộp')).not.toBeInTheDocument()
      expect(screen.queryByRole('tab', { name: 'Giá vốn & lợi nhuận' })).not.toBeInTheDocument()
    })

    const dishTab = await screen.findByRole('tab', { name: 'Món ăn' })
    fireEvent.click(dishTab)

    await waitFor(() => {
      expect(screen.getByText('Phở bò')).toBeInTheDocument()
    })
  })

  it('displays error notice when revenue endpoint fails', async () => {
    getMock.mockRejectedValue(new Error('revenue error'))

    render(<ReportsPage />)
    await screen.findByText('Không tải được báo cáo')
  })
})
