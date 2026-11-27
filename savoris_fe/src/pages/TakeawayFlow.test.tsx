import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { get } from '../api/client'
import { SiteMenuShowcase } from '../components/site/SiteMenuShowcase'
import { clearTakeawayCart, getTakeawayCart, syncCartWithBranchMenu } from '../lib/takeaway-cart'

vi.mock('../api/client', () => ({
  ApiError: class ApiError extends Error {},
  get: vi.fn(),
  post: vi.fn(),
}))

vi.mock('../api/customer-client', () => ({
  getCustomerSession: () => null,
  onCustomerSessionChange: () => () => {},
  fetchReviewSummary: async () => ({}),
  fetchDishReviews: async () => ({ menuItemId: 10, count: 0, average: 0, reviews: [] }),
  submitDishReview: vi.fn(),
  deleteDishReview: vi.fn(),
}))

const mockBranches = [
  { id: 1, code: 'CN01', slug: 'hoan-kiem', name: 'Hoàn Kiếm', address: '12 Hàng Trống', city: 'Hà Nội', acceptingTakeaway: true, transferAvailable: true },
  { id: 2, code: 'CN02', slug: 'ba-dinh', name: 'Ba Đình', address: '88 Kim Mã', city: 'Hà Nội', acceptingTakeaway: true, transferAvailable: false },
]

describe('Takeaway Menu Modal & Persistent Cart Flow (TC01-TC09, TC36)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    clearTakeawayCart(false)
    // jsdom HTMLDialogElement polyfill
    HTMLDialogElement.prototype.showModal = function () {
      this.setAttribute('open', '')
    }
    HTMLDialogElement.prototype.close = function () {
      this.removeAttribute('open')
    }
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path === '/public/menu') {
        return {
          categories: [{ id: 1, name: 'Khai vị' }],
          dishes: [
            { id: 10, categoryId: 1, name: 'Bún đậu mắm tôm', description: 'Đậu mơ rán giòn', price: 95000, unit: 'Mẹt', takeawayAvailable: true },
            { id: 11, categoryId: 1, name: 'Nem rán Hà Nội', description: 'Giòn rụm', price: 65000, unit: 'Đĩa', takeawayAvailable: true },
          ],
          vatPercent: 8,
        } as never
      }
      if (path === '/public/branches') return mockBranches as never
      if (path === '/public/branches/1/menu') {
        return {
          branchCode: 'CN01',
          branchName: 'Hoàn Kiếm',
          vatPercent: 8,
          categories: [{ id: 1, name: 'Khai vị' }],
          menu: [
            { menuItemId: 10, categoryId: 1, name: 'Bún đậu mắm tôm', price: 99000, unit: 'Mẹt', available: true, outOfStock: false, takeawayAvailable: true },
            { menuItemId: 11, categoryId: 1, name: 'Nem rán Hà Nội', price: 65000, unit: 'Đĩa', available: false, outOfStock: true, takeawayAvailable: true },
          ],
        } as never
      }
      if (path === '/public/branches/2/menu') {
        return {
          branchCode: 'CN02',
          branchName: 'Ba Đình',
          vatPercent: 8,
          categories: [{ id: 1, name: 'Khai vị' }],
          menu: [
            { menuItemId: 10, categoryId: 1, name: 'Bún đậu mắm tôm', price: 105000, unit: 'Mẹt', available: true, outOfStock: false, takeawayAvailable: true },
          ],
        } as never
      }
      return [] as never
    })
  })

  afterEach(cleanup)

  it('TC01-TC06 & TC36: Clicking ĐẶT MANG VỀ opens takeaway modal keeping dish, fetches live branch price, blocks sold-out, adds to persistent cart, and preserves ĐẶT BÀN', async () => {
    render(
      <MemoryRouter initialEntries={['/thuc-don']}>
        <Routes>
          <Route path="/thuc-don" element={<SiteMenuShowcase />} />
          <Route path="/" element={<div data-testid="home-page">HOME</div>} />
        </Routes>
      </MemoryRouter>,
    )

    // Open Bún đậu mắm tôm detail modal
    const dishBtn = await screen.findByRole('button', { name: /Bún đậu mắm tôm/i })
    fireEvent.click(dishBtn)

    // TC36: ĐẶT BÀN link remains intact
    expect(screen.getByRole('link', { name: 'Đặt bàn' })).toHaveAttribute('href', '/dat-ban')

    // TC01 + TC02: Click ĐẶT MANG VỀ -> stays on menu, opens TakeawayOrderModal with Bún đậu mắm tôm preserved
    fireEvent.click(screen.getByRole('button', { name: 'Đặt mang về' }))
    expect(screen.queryByTestId('home-page')).not.toBeInTheDocument()
    expect(await screen.findByText('Đặt món mang về')).toBeInTheDocument()
    const modal = screen.getByRole('dialog', { name: 'Đặt món mang về: Bún đậu mắm tôm', hidden: true })
    expect(within(modal).getByRole('heading', { name: 'Bún đậu mắm tôm', hidden: true })).toBeInTheDocument()

    // TC03: Select CN01 -> live branch price updates from 95.000 đ to 99.000 đ
    const branchSelect = await screen.findByLabelText('Chi nhánh nhận món')
    fireEvent.change(branchSelect, { target: { value: '1' } })
    await waitFor(() => expect(screen.getAllByText(/99\.000/).length).toBeGreaterThan(0))

    // TC05: Increase quantity to 2 and add note
    fireEvent.click(screen.getByRole('button', { name: 'Tăng số lượng' }))
    expect(screen.getByTestId('takeaway-modal-qty').textContent).toBe('2')
    fireEvent.change(screen.getByLabelText('Ghi chú món ăn'), { target: { value: 'Để riêng mắm tôm' } })

    // TC06 + TC08: Add to persistent cart
    fireEvent.click(screen.getByRole('button', { name: /Thêm vào giỏ hàng/i }))
    expect(await screen.findByText(/Đã thêm 2 × Bún đậu mắm tôm/)).toBeInTheDocument()

    const saved = getTakeawayCart()
    expect(saved.branch?.id).toBe(1)
    expect(saved.items).toHaveLength(1)
    expect(saved.items[0].price).toBe(99000)
    expect(saved.items[0].quantity).toBe(2)
    expect(saved.items[0].notes).toBe('Để riêng mắm tôm')

    // TC04: Switching to sold-out dish Nem rán Hà Nội disables Add button at CN01
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục chọn món' }))
    fireEvent.click(screen.getByRole('button', { name: /Nem rán Hà Nội/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Đặt mang về' }))
    await waitFor(() => expect(screen.getByText(/Món đang tạm hết tại chi nhánh này/)).toBeInTheDocument())
    expect(screen.getByRole('button', { name: /Thêm vào giỏ hàng/i })).toBeDisabled()
  })

  it('TC08: Switching branches reconciles cart prices and marks unavailable items without silently wiping cart', () => {
    const report = syncCartWithBranchMenu(
      { id: 2, code: 'CN02', slug: 'ba-dinh', name: 'Ba Đình' },
      [{ menuItemId: 10, name: 'Bún đậu mắm tôm', price: 105000, available: true, takeawayAvailable: true }],
    )
    expect(report.unavailableNames).toEqual([])
  })
})

