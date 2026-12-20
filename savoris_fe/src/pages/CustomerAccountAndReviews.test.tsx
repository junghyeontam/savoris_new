import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as customerClient from '../api/customer-client'
import { get } from '../api/client'
import { CustomerAccountPage } from './CustomerAccountPage'
import { SiteMenuShowcase } from '../components/site/SiteMenuShowcase'

vi.mock('../api/client', () => ({
  ApiError: class ApiError extends Error {},
  apiUrl: (p: string) => `/api/v1${p}`,
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
  del: vi.fn(),
}))

vi.mock('../api/customer-client', async () => {
  const actual = await vi.importActual<typeof import('../api/customer-client')>('../api/customer-client')
  return {
    ...actual,
    customerLogin: vi.fn(),
    customerRegister: vi.fn(),
    fetchCustomerMe: vi.fn(),
    fetchMyReservations: vi.fn(),
    fetchMyOrders: vi.fn(),
    fetchReviewSummary: vi.fn(),
    fetchDishReviews: vi.fn(),
    fetchEligibleReviewDishIds: vi.fn(),
    submitDishReview: vi.fn(),
    deleteDishReview: vi.fn(),
  }
})

describe('Customer account & dish reviews in dark-luxury UI', () => {
  afterEach(() => {
    cleanup()
    customerClient.saveCustomerSession(null)
    vi.clearAllMocks()
  })

  beforeEach(() => {
    vi.mocked(customerClient.fetchEligibleReviewDishIds).mockResolvedValue([101])
    vi.mocked(customerClient.fetchReviewSummary).mockResolvedValue({
      '101': { count: 2, average: 4.5 },
    })
    vi.mocked(customerClient.fetchDishReviews).mockResolvedValue({
      menuItemId: 101,
      count: 1,
      average: 5,
      reviews: [{
        id: 1,
        menuItemId: 101,
        dishName: 'Phở bò đặc biệt',
        customerId: 7,
        customerName: 'Minh Anh',
        rating: 5,
        comment: 'Nước dùng trong và đậm vị',
        verifiedPurchase: true,
        hidden: false,
        createdAt: '2026-11-25T10:00:00',
        updatedAt: '2026-11-25T10:00:00',
      }],
    })
  })

  it('shows membership login/register form and displays loyalty tier & history after sign-in', async () => {
    const profile: customerClient.CustomerProfile = {
      id: 7,
      fullName: 'Minh Anh',
      phone: '0901234567',
      email: 'minh@savoris.vn',
      points: 320,
      totalSpent: 6000000,
      tier: 'SILVER',
      earnMultiplier: 1.1,
      nextTier: 'GOLD',
      spendToNextTier: 9000000,
    }
    vi.mocked(customerClient.customerLogin).mockImplementation(async () => {
      const s = { accessToken: 'tok', customer: profile }
      customerClient.saveCustomerSession(s)
      return s
    })
    vi.mocked(customerClient.fetchCustomerMe).mockResolvedValue(profile)
    vi.mocked(customerClient.fetchMyReservations).mockResolvedValue([{
      id: 12,
      branchId: 1,
      branchName: 'Savoris Hoàn Kiếm',
      reservedAt: '2026-11-26T19:00:00',
      guestCount: 4,
      status: 'CONFIRMED',
      note: 'Bàn gần cửa sổ',
    }])
    vi.mocked(customerClient.fetchMyOrders).mockResolvedValue([{
      id: 21,
      code: 'HD-21',
      branchId: 1,
      branchName: 'Savoris Hoàn Kiếm',
      orderType: 'DINE_IN',
      status: 'COMPLETED',
      openedAt: '2026-11-24T19:00:00',
      totalAmount: 480000,
      items: [{ menuItemId: 101, itemName: 'Phở bò đặc biệt', quantity: 2, amount: 240000 }],
    }])

    render(<MemoryRouter><CustomerAccountPage /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText(/Số điện thoại/), { target: { value: '0901234567' } })
    fireEvent.change(screen.getByLabelText(/Mật khẩu/), { target: { value: 'StrongPass9' } })
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }))

    expect(await screen.findByText('Thành viên Bạc')).toBeInTheDocument()
    expect(await screen.findByText('Savoris Hoàn Kiếm')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: /Đơn hàng/ }))
    expect(await screen.findByText(/Hóa đơn HD-21/)).toBeInTheDocument()
  })

  it('shows rating badge on menu tile and lets signed-in customer submit a dish review', async () => {
    customerClient.saveCustomerSession({
      accessToken: 'cust-token',
      customer: {
        id: 7,
        fullName: 'Minh Anh',
        phone: '0901234567',
        points: 100,
        totalSpent: 1000000,
        tier: 'BRONZE',
        earnMultiplier: 1.0,
        nextTier: 'SILVER',
        spendToNextTier: 4000000,
      },
    })
    vi.mocked(get).mockResolvedValue({
      categories: [{ id: 1, name: 'Món chính' }],
      dishes: [{ id: 101, categoryId: 1, name: 'Phở bò đặc biệt', description: 'Nước dùng ninh xương 18 giờ', price: 120000 }],
    } as never)
    vi.mocked(customerClient.submitDishReview).mockResolvedValue({
      id: 1,
      menuItemId: 101,
      dishName: 'Phở bò đặc biệt',
      customerId: 7,
      customerName: 'Minh Anh',
      rating: 4,
      comment: 'Rất ngon!',
      verifiedPurchase: true,
      hidden: false,
      createdAt: '2026-11-25T10:00:00',
      updatedAt: '2026-11-25T10:05:00',
    })

    render(<MemoryRouter><SiteMenuShowcase /></MemoryRouter>)
    const tile = await screen.findByRole('button', { name: /Phở bò đặc biệt/ })
    expect(await screen.findByText(/4\.5/)).toBeInTheDocument()

    fireEvent.click(tile)
    expect((await screen.findAllByText(/Nước dùng trong và đậm vị/)).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Đã dùng bữa')).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('4 sao'))
    fireEvent.change(screen.getByPlaceholderText(/Chia sẻ cảm nhận/), { target: { value: 'Rất ngon!' } })
    fireEvent.click(screen.getByText('Gửi đánh giá'))

    await waitFor(() => expect(customerClient.submitDishReview).toHaveBeenCalledWith({
      menuItemId: 101,
      rating: 4,
      comment: 'Rất ngon!',
    }))
  })

  it('hides review form and instructs customer to complete an order when dish has not been purchased', async () => {
    customerClient.saveCustomerSession({
      accessToken: 'cust-token',
      customer: {
        id: 9,
        fullName: 'Khách Mới',
        phone: '0909888777',
        points: 0,
        totalSpent: 0,
        tier: 'BRONZE',
        earnMultiplier: 1.0,
        nextTier: 'SILVER',
        spendToNextTier: 5000000,
      },
    })
    vi.mocked(customerClient.fetchEligibleReviewDishIds).mockResolvedValue([])
    vi.mocked(customerClient.fetchDishReviews).mockResolvedValue({ menuItemId: 101, count: 0, average: 0, reviews: [] })
    vi.mocked(get).mockResolvedValue({
      categories: [{ id: 1, name: 'Món chính' }],
      dishes: [{ id: 101, categoryId: 1, name: 'Phở bò đặc biệt', description: 'Nước dùng ninh xương 18 giờ', price: 120000 }],
    } as never)

    render(<MemoryRouter><SiteMenuShowcase /></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', { name: /Phở bò đặc biệt/ }))

    expect(await screen.findByText(/Bạn cần đặt và hoàn thành đơn có món này để gửi đánh giá/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Gửi đánh giá' })).not.toBeInTheDocument()
  })

  it('keeps customer signed in when changePassword returns 401 INVALID_CREDENTIALS and validates confirm password', async () => {
    const profile: customerClient.CustomerProfile = {
      id: 7,
      fullName: 'Minh Anh',
      phone: '0901234567',
      points: 100,
      totalSpent: 1000000,
      tier: 'BRONZE',
      earnMultiplier: 1.0,
      nextTier: 'SILVER',
      spendToNextTier: 0,
    }
    customerClient.saveCustomerSession({ accessToken: 'tok', customer: profile })
    vi.mocked(customerClient.fetchCustomerMe).mockResolvedValue(profile)
    vi.mocked(customerClient.fetchMyReservations).mockResolvedValue([{
      id: 15,
      branchId: 1,
      branchName: 'Hoàn Kiếm',
      reservedAt: '2026-12-20T18:30:00',
      holdExpiresAt: '2026-12-16T12:15:00',
      guestCount: 2,
      status: 'PENDING',
    }])
    vi.mocked(customerClient.fetchMyOrders).mockResolvedValue([])

    render(<MemoryRouter><CustomerAccountPage /></MemoryRouter>)
    expect(await screen.findByText(/Giữ chỗ đến:/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: /Hồ sơ & bảo mật/ }))
    fireEvent.change(screen.getByLabelText('Mật khẩu hiện tại'), { target: { value: 'WrongOldPass1' } })
    fireEvent.change(screen.getByLabelText('Mật khẩu mới'), { target: { value: 'NewStrongPass9' } })
    fireEvent.change(screen.getByLabelText('Nhập lại mật khẩu mới'), { target: { value: 'DifferentPass9' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cập nhật mật khẩu' }))
    expect(await screen.findByText('Hai lần nhập mật khẩu mới chưa khớp')).toBeInTheDocument()

    // Test real request() guard in customer-client when server returns 401 INVALID_CREDENTIALS
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ code: 'INVALID_CREDENTIALS', message: 'Mật khẩu hiện tại không đúng' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    const { changeCustomerPassword } = await vi.importActual<typeof import('../api/customer-client')>('../api/customer-client')
    await expect(changeCustomerPassword({ currentPassword: 'Wrong', newPassword: 'NewStrongPass9' })).rejects.toThrow()
    expect(customerClient.getCustomerSession()).not.toBeNull()
    fetchSpy.mockRestore()
  })
})
