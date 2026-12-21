import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { get, put } from '../api/client'
import type { ReservationView } from '../api/admin-types'
import { ReservationsPage, actionsFor } from './ReservationsPage'

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
const { auth } = vi.hoisted(() => ({ auth: { chainWide: false } }))

vi.mock('../api/client', () => ({
  ApiError: class ApiError extends Error {}, get: vi.fn(), post: vi.fn(), put: vi.fn(),
  subscribeEvents: () => () => undefined,
}))
vi.mock('../auth', () => ({
  useAuth: () => ({
    session: { staff: { id: 5, branchId: auth.chainWide ? undefined : 2 } },
    branches: [{ id: 2, code: 'CN02', name: 'Long Biên' }],
    chainWide: auth.chainWide,
    can: (p: string) => ['RESERVATION_MANAGE', 'RESERVATION_VIEW'].includes(p),
  }),
}))

const booking = (over: Partial<ReservationView>): ReservationView => ({
  id: 1, branchId: 2, customerName: 'Chị Lan', customerPhone: '0900000001', numberOfGuests: 4,
  reservationDate: `${today}T19:00:00`, endsAt: `${today}T21:00:00`, status: 'PENDING', ...over,
})

describe('ReservationsPage', () => {
  afterEach(cleanup)
  beforeEach(() => {
    vi.clearAllMocks()
    auth.chainWide = false
    vi.mocked(put).mockResolvedValue({} as never)
  })

  it('offers only the steps the booking can take now', () => {
    const now = Date.parse(`${today}T18:00:00`)
    expect(actionsFor(booking({ status: 'PENDING' }), today, now)).toMatchObject({ confirm: true, reject: true, noShow: false, seat: true })
    expect(actionsFor(booking({ status: 'CONFIRMED', reservationDate: '2099-01-01T19:00:00' }), today, now))
      .toMatchObject({ confirm: false, checkIn: false, seat: false, cancel: true, noShow: false })
    expect(actionsFor(booking({ status: 'CONFIRMED' }), today, Date.parse(`${today}T19:30:00`))).toMatchObject({ noShow: true })
    expect(actionsFor(booking({ status: 'SEATED' }), today, now)).toMatchObject({ cancel: false, seat: false, table: false })
  })

  it('works for the whole chain too (owner), not only for a branch account', async () => {
    auth.chainWide = true
    vi.mocked(get).mockResolvedValue([] as never)
    render(<ReservationsPage />)
    await waitFor(() => expect(get).toHaveBeenCalledWith(expect.stringMatching(/^\/reservations\?date=/)))
    expect(screen.queryByText('Tài khoản chưa được gán chi nhánh.')).not.toBeInTheDocument()
  })

  it('asks for a reason before rejecting and seats at a free table that fits the party', async () => {
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.startsWith('/reservations/branch/2')) return [booking({})] as never
      if (path === '/branches/2/tables') return [
        { id: 10, name: 'B1', capacity: 2, status: 'AVAILABLE' },
        { id: 11, name: 'B2', capacity: 6, status: 'AVAILABLE' },
        { id: 12, name: 'B3', capacity: 6, status: 'OCCUPIED', activeSessionId: 9 },
      ] as never
      return [] as never
    })
    render(<ReservationsPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Từ chối' }))
    fireEvent.change(screen.getByLabelText(/Lý do/), { target: { value: 'Hết bàn ngoài sân' } })
    fireEvent.click(screen.getByRole('button', { name: 'Từ chối đặt bàn' }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/reservations/1/reject', { reason: 'Hết bàn ngoài sân' }))

    fireEvent.click(await screen.findByRole('button', { name: 'Xếp bàn' }))
    const options = Array.from((screen.getByLabelText('Bàn') as HTMLSelectElement).options).map((o) => o.textContent)
    expect(options).toEqual(['Chọn bàn trống', 'B2 · 6 chỗ'])
    fireEvent.change(screen.getByLabelText('Bàn'), { target: { value: '11' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xếp vào bàn' }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/reservations/1/seat', { tableId: 11 }))
  })

  it('surfaces PENDING reservations from other dates above the daily table with direct confirm and jump-to-date', async () => {
    const t = new Date()
    t.setDate(t.getDate() + 1)
    const pad = (n: number) => String(n).padStart(2, '0')
    const tIso = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`
    const tLabel = `${pad(t.getDate())}/${pad(t.getMonth() + 1)}`
    const tomorrowBooking = booking({
      id: 8,
      customerName: 'Nguyễn Ngọc Nam',
      customerPhone: '0374838483',
      numberOfGuests: 2,
      reservationDate: `${tIso}T12:00:00`,
      endsAt: `${tIso}T14:00:00`,
      holdExpiresAt: `${tIso}T11:05:00`,
      status: 'PENDING',
    })
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path === '/reservations/branch/2?status=PENDING') return [tomorrowBooking] as never
      if (path.startsWith(`/reservations/branch/2?date=${tIso}`)) return [tomorrowBooking] as never
      if (path.startsWith('/reservations/branch/2?date=')) return [] as never
      return [] as never
    })

    render(<ReservationsPage />)

    const alert = await screen.findByRole('region', { name: /Yêu cầu đặt bàn chờ xác nhận ở ngày khác/ })
    expect(alert).toHaveTextContent('Nguyễn Ngọc Nam')
    expect(alert).toHaveTextContent(`12:00 · ${tLabel}`)

    fireEvent.click(screen.getByRole('button', { name: /Xác nhận/ }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/reservations/8/confirm', {}))

    fireEvent.click(screen.getByRole('button', { name: `Xem ngày ${tLabel}` }))
    await waitFor(() => expect(get).toHaveBeenCalledWith(`/reservations/branch/2?date=${tIso}`))
  })
})
