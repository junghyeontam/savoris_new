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

describe('ReportsPage profit & cost tab', () => {
  beforeEach(() => {
    getMock.mockReset()
  })

  it('loads and displays dish COGS, waste cost, gross profit and coverage', async () => {
    getMock.mockImplementation((path: string) => {
      if (path.startsWith('/reports/revenue')) {
        return Promise.resolve({
          from: '2026-11-25',
          to: '2026-11-25',
          group: 'DAY',
          branchId: 1,
          totals: { gross: 320000, discount: 0, refunds: 0, net: 320000, invoices: 1, averageBill: 320000 },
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
      if (path.startsWith('/reports/profit')) {
        return Promise.resolve({
          from: '2026-11-25',
          to: '2026-11-25',
          branchId: 1,
          summary: {
            netRevenue: 320000,
            dishCogs: 200000,
            wasteCost: 100000,
            totalCost: 300000,
            grossProfit: 20000,
            grossMarginPercent: 6.3,
            itemsWithCost: 2,
            totalItems: 2,
            costCoveragePercent: 100.0,
          },
          byBranch: [],
          byDish: [
            { menuItemId: 1, name: 'Phở bò', category: 'Món chính', quantity: 2, revenue: 320000, cogs: 200000, grossProfit: 120000, grossMarginPercent: 37.5, costKnown: true },
          ],
        })
      }
      return Promise.resolve({})
    })

    render(<ReportsPage />)
    const tab = await screen.findByRole('tab', { name: 'Giá vốn & lợi nhuận' })
    fireEvent.click(tab)

    await waitFor(() => {
      expect(screen.getByText('Giá vốn món (COGS)')).toBeInTheDocument()
      expect(screen.getByText('Chi phí hao hụt / hủy')).toBeInTheDocument()
      expect(screen.getByText(/Biên 6\.3% · độ phủ giá vốn 100%/)).toBeInTheDocument()
      expect(screen.getByText('Phở bò')).toBeInTheDocument()
    })
  })

  it('shows dash instead of net revenue when profit endpoint fails', async () => {
    getMock.mockImplementation((path: string) => {
      if (path.startsWith('/reports/revenue')) {
        return Promise.resolve({
          from: '2026-11-25',
          to: '2026-11-25',
          group: 'DAY',
          branchId: 1,
          totals: { gross: 500000, discount: 0, refunds: 0, net: 500000, invoices: 2, averageBill: 250000 },
          previous: null,
          series: [],
          byBranch: [],
          byPaymentMethod: [],
          byDish: [],
          byCategory: [],
          byHour: [],
          byOrderType: [],
        })
      }
      return Promise.reject(new Error('profit error'))
    })

    render(<ReportsPage />)
    await screen.findByText('Không tải được dữ liệu lợi nhuận')
    expect(screen.getByText('—')).toBeInTheDocument()
  })
})
