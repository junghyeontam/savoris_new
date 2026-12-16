import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { get } from '../api/client'
import { TakeawayTrack } from './TakeawayTrack'

vi.mock('../api/client', async () => {
  const actual = await vi.importActual<typeof import('../api/client')>('../api/client')
  return { ...actual, get: vi.fn(), post: vi.fn() }
})

vi.mock('../components/Toast', () => ({ useToast: () => vi.fn() }))

describe('TakeawayTrack', () => {
  afterEach(cleanup)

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
})
