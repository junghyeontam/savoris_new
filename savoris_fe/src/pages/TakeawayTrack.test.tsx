import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { get, post } from '../api/client'
import * as customerClient from '../api/customer-client'
import { TakeawayTrack } from './TakeawayTrack'

vi.mock('../api/client', async () => {
  const actual = await vi.importActual<typeof import('../api/client')>('../api/client')
  return { ...actual, get: vi.fn(), post: vi.fn() }
})

vi.mock('../api/customer-client', async () => {
  const actual = await vi.importActual<typeof import('../api/customer-client')>('../api/customer-client')
  return { ...actual, submitDishReview: vi.fn(), fetchMyReviews: vi.fn().mockResolvedValue([]) }
})

vi.mock('../components/Toast', () => ({ useToast: () => vi.fn() }))

describe('TakeawayTrack', () => {
  afterEach(() => {
    cleanup()
    customerClient.saveCustomerSession(null)
  })

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path === '/public/takeaway-orders/tok-1') {
        return {
          code: 'B1-261214-0001',
          status: 'AWAITING_PAYMENT',
          takeawayStage: 'PENDING',
          branchName: 'Hoàn Kiếm',
          branchAddress: 'Hoàn Kiếm',
          guestName: 'Nguyễn Văn A',
          payMethod: 'CASH',
          paid: false,
          canCancel: true,
          subtotal: 205000,
          vatAmount: 16400,
          totalAmount: 221400,
          pickupAt: '2026-12-14T18:09:00',
          items: [
            { id: 1, itemName: 'Bún đậu mắm tôm', quantity: 1, amount: 95000, status: 'PENDING' },
            { id: 2, itemName: 'Bò lúc lắc', quantity: 1, amount: 110000, status: 'PENDING' },
          ],
        } as never
      }
      return [] as never
    })
  })

  it('renders dark customer theme, pickup code digits, 5 steps, and deduplicated branch', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/mang-ve/don/tok-1']}>
        <Routes>
          <Route path="/mang-ve/don/:token" element={<TakeawayTrack />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('Chờ chi nhánh xác nhận')).toBeInTheDocument()
    expect(container.querySelector('.sv-site.trk-page')).not.toBeNull()
    expect(screen.getByLabelText('Mã nhận món B1-261214-0001')).toHaveTextContent('0001')
    expect(screen.getAllByRole('listitem').filter((el) => el.classList.contains('trk-step'))).toHaveLength(5)
    expect(screen.getByText('Thanh toán tại quầy Hoàn Kiếm')).toBeInTheDocument()
    expect(screen.queryByText(/Hoàn Kiếm · Hoàn Kiếm/)).not.toBeInTheDocument()
    expect(screen.getByText('Món của bạn (2)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Hủy đơn hàng này/ })).toBeInTheDocument()
  })

  it('does not show transfer-refund text when a CASH order is cancelled', async () => {
    vi.mocked(get).mockResolvedValueOnce({
      code: 'B1-261214-0002',
      status: 'CANCELLED',
      takeawayStage: 'CANCELLED',
      branchName: 'Hoàn Kiếm',
      guestName: 'Nguyễn Văn B',
      payMethod: 'CASH',
      paid: false,
      canCancel: false,
      cancelReason: 'Khách yêu cầu hủy',
      subtotal: 95000,
      vatAmount: 7600,
      totalAmount: 102600,
      items: [{ id: 1, itemName: 'Bún đậu mắm tôm', quantity: 1, amount: 95000, status: 'CANCELLED' }],
    } as never)

    render(
      <MemoryRouter initialEntries={['/mang-ve/don/tok-cash']}>
        <Routes>
          <Route path="/mang-ve/don/:token" element={<TakeawayTrack />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText(/Khách yêu cầu hủy/)).toBeInTheDocument()
    expect(screen.queryByText(/Nếu bạn đã chuyển khoản/)).not.toBeInTheDocument()
  })

  it('shows prepaid transfer prompt and VietQR section for unpaid BANK_TRANSFER order', async () => {
    vi.mocked(get).mockResolvedValueOnce({
      code: 'B1-261219-0005',
      status: 'AWAITING_PAYMENT',
      takeawayStage: 'PENDING',
      branchName: 'Hoàn Kiếm',
      branchAddress: 'Hoàn Kiếm',
      guestName: 'Trần Minh',
      payMethod: 'BANK_TRANSFER',
      paid: false,
      canCancel: true,
      transferQrUrl: 'https://img.vietqr.io/sample.png',
      bankAccount: { bank: 'MBBank', accountNumber: '0375572569', accountName: 'NGUYEN TRUNG TAM' },
      subtotal: 95000,
      vatAmount: 7600,
      totalAmount: 102600,
      paymentExpiresAt: new Date(Date.now() + 14 * 60_000 + 30_000).toISOString(),
      items: [{ id: 1, itemName: 'Bún đậu mắm tôm', quantity: 1, amount: 95000, status: 'PENDING' }],
    } as never)

    render(
      <MemoryRouter initialEntries={['/mang-ve/don/tok-bank']}>
        <Routes>
          <Route path="/mang-ve/don/:token" element={<TakeawayTrack />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('Chờ chuyển khoản xác nhận')).toBeInTheDocument()
    expect(screen.getByText('Chờ chuyển khoản')).toBeInTheDocument()
    expect(screen.getByText('Đang chuẩn bị')).toBeInTheDocument()
    expect(screen.getByText('Sẵn sàng nhận món')).toBeInTheDocument()
    expect(screen.getByText('Đã bàn giao')).toBeInTheDocument()
    expect(screen.getByText('Hoàn thành')).toBeInTheDocument()
    expect(screen.getByText('Hoàn thành')).toBeInTheDocument()
    expect(screen.getByText('Chuyển khoản VietQR')).toBeInTheDocument()
    expect(await screen.findByRole('timer', { name: 'Thời gian chuyển khoản còn lại' })).toHaveTextContent(/Còn 14:/)
    expect(screen.getByText('0375572569')).toBeInTheDocument()
  })

  it('shows pickup or restaurant-booked shipper message when order is READY_FOR_PICKUP', async () => {
    vi.mocked(get).mockResolvedValueOnce({
      code: 'B1-261219-0006',
      status: 'OPEN',
      takeawayStage: 'READY_FOR_PICKUP',
      branchName: 'Hoàn Kiếm',
      branchAddress: 'Hoàn Kiếm',
      guestName: 'Lê An',
      payMethod: 'BANK_TRANSFER',
      paid: true,
      canCancel: false,
      subtotal: 95000,
      vatAmount: 7600,
      totalAmount: 102600,
      items: [{ id: 1, itemName: 'Bún đậu mắm tôm', quantity: 1, amount: 95000, status: 'READY' }],
    } as never)

    render(
      <MemoryRouter initialEntries={['/mang-ve/don/tok-ready']}>
        <Routes>
          <Route path="/mang-ve/don/:token" element={<TakeawayTrack />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('Món đã sẵn sàng!')).toBeInTheDocument()
    expect(screen.getByText(/chờ quán bàn giao cho shipper/)).toBeInTheDocument()
  })

  it('lets signed-in customer rate dishes directly on a COMPLETED order', async () => {
    customerClient.saveCustomerSession({
      accessToken: 'cust-token',
      customer: {
        id: 7,
        fullName: 'Nguyễn Ngọc Nam',
        phone: '0374838483',
        points: 20,
        totalSpent: 226800,
        tier: 'BRONZE',
        earnMultiplier: 1,
        nextTier: 'SILVER',
        spendToNextTier: 4773200,
      },
    })
    vi.mocked(customerClient.submitDishReview).mockResolvedValueOnce({
      id: 99,
      menuItemId: 55,
      dishName: 'Bề bề rang muối',
      customerId: 7,
      customerName: 'Nguyễn Ngọc Nam',
      rating: 5,
      comment: 'Rất ngon',
      verifiedPurchase: true,
      hidden: false,
      createdAt: '2026-12-20T13:30:00',
      updatedAt: '2026-12-20T13:30:00',
    })
    vi.mocked(get).mockResolvedValueOnce({
      code: 'B1-261219-0020',
      status: 'COMPLETED',
      takeawayStage: 'COMPLETED',
      branchName: 'Hoàn Kiếm',
      branchAddress: 'Hoàn Kiếm',
      guestName: 'Nguyễn Ngọc Nam',
      payMethod: 'BANK_TRANSFER',
      paid: true,
      canCancel: false,
      subtotal: 210000,
      vatAmount: 16800,
      totalAmount: 226800,
      items: [{ menuItemId: 55, itemName: 'Bề bề rang muối', quantity: 1, amount: 210000, status: 'SERVED' }],
    } as never)

    render(
      <MemoryRouter initialEntries={['/mang-ve/don/tok-done']}>
        <Routes>
          <Route path="/mang-ve/don/:token" element={<TakeawayTrack />} />
        </Routes>
      </MemoryRouter>,
    )

    fireEvent.click(await screen.findByRole('button', { name: /Đánh giá món/ }))
    fireEvent.change(screen.getByPlaceholderText(/Chia sẻ cảm nhận/), { target: { value: 'Rất ngon' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi đánh giá' }))

    await waitFor(() => expect(customerClient.submitDishReview).toHaveBeenCalledWith({
      menuItemId: 55,
      rating: 5,
      comment: 'Rất ngon',
    }))
    expect(await screen.findByText(/Đã đánh giá 5★/)).toBeInTheDocument()
  })

  it('lets customer confirm receipt when order is HANDED_OVER', async () => {
    vi.mocked(get).mockResolvedValueOnce({
      code: 'B1-261220-0010',
      status: 'OPEN',
      takeawayStage: 'HANDED_OVER',
      branchName: 'Hoàn Kiếm',
      branchAddress: 'Hoàn Kiếm',
      guestName: 'Nguyễn Ngọc Nam',
      payMethod: 'BANK_TRANSFER',
      paid: true,
      canCancel: false,
      handedOverAt: '2026-12-20T16:40:00',
      autoCompleteAt: '2026-12-20T18:40:00',
      subtotal: 95000,
      vatAmount: 7600,
      totalAmount: 102600,
      items: [{ menuItemId: 12, itemName: 'Bún đậu mắm tôm', quantity: 1, amount: 95000, status: 'SERVED' }],
    } as never)
    vi.mocked(post).mockResolvedValueOnce({} as never)
    vi.mocked(get).mockResolvedValueOnce({
      code: 'B1-261220-0010',
      status: 'COMPLETED',
      takeawayStage: 'COMPLETED',
      branchName: 'Hoàn Kiếm',
      branchAddress: 'Hoàn Kiếm',
      guestName: 'Nguyễn Ngọc Nam',
      payMethod: 'BANK_TRANSFER',
      paid: true,
      canCancel: false,
      subtotal: 95000,
      vatAmount: 7600,
      totalAmount: 102600,
      items: [{ menuItemId: 12, itemName: 'Bún đậu mắm tôm', quantity: 1, amount: 95000, status: 'SERVED' }],
    } as never)

    render(
      <MemoryRouter initialEntries={['/mang-ve/don/tok-handed']}>
        <Routes>
          <Route path="/mang-ve/don/:token" element={<TakeawayTrack />} />
        </Routes>
      </MemoryRouter>,
    )

    const confirmBtn = await screen.findByRole('button', { name: /Tôi đã nhận được hàng/ })
    fireEvent.click(confirmBtn)

    await waitFor(() => expect(post).toHaveBeenCalledWith('/public/takeaway-orders/tok-handed/confirm-received'))
    expect(await screen.findByText('Đã bàn giao & hoàn thành.')).toBeInTheDocument()
  })

  it('restores previously submitted dish rating and comment on page reload', async () => {
    customerClient.saveCustomerSession({
      accessToken: 'cust-token',
      customer: {
        id: 7,
        fullName: 'Nguyễn Ngọc Nam',
        phone: '0374838483',
        points: 20,
        totalSpent: 226800,
        tier: 'BRONZE',
        earnMultiplier: 1,
        nextTier: 'SILVER',
        spendToNextTier: 4773200,
      },
    })
    vi.mocked(customerClient.fetchMyReviews).mockResolvedValueOnce([{
      id: 101,
      menuItemId: 12,
      dishName: 'Bún đậu mắm tôm',
      customerId: 7,
      customerName: 'Nguyễn Ngọc Nam',
      rating: 5,
      comment: 'Bún đậu rất giòn và ngon',
      verifiedPurchase: true,
      hidden: false,
      createdAt: '2026-12-20T17:15:00',
      updatedAt: '2026-12-20T17:15:00',
    }])
    vi.mocked(get).mockResolvedValueOnce({
      code: 'B1-261220-0006',
      status: 'COMPLETED',
      takeawayStage: 'COMPLETED',
      branchName: 'Hoàn Kiếm',
      branchAddress: 'Hoàn Kiếm',
      guestName: 'Nguyễn Ngọc Nam',
      payMethod: 'BANK_TRANSFER',
      paid: true,
      canCancel: false,
      subtotal: 95000,
      vatAmount: 7600,
      totalAmount: 102600,
      items: [{ menuItemId: 12, itemName: 'Bún đậu mắm tôm', quantity: 1, amount: 95000, status: 'SERVED' }],
    } as never)

    render(
      <MemoryRouter initialEntries={['/mang-ve/don/tok-reload']}>
        <Routes>
          <Route path="/mang-ve/don/:token" element={<TakeawayTrack />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText(/Đã đánh giá 5★/)).toBeInTheDocument()
    expect(screen.getByText(/Bún đậu rất giòn và ngon/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sửa' })).toBeInTheDocument()
  })
})
