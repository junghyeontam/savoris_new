import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { del, get, post, put } from '../api/client'
import { FloorPage } from './FloorPage'

vi.mock('../api/client', () => ({
  ApiError: class ApiError extends Error {},
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
  subscribeEvents: vi.fn(() => () => {}),
}))

vi.mock('../components/Toast', () => ({ useToast: () => vi.fn() }))
vi.mock('../components/ui/Dialog', () => ({
  confirmDialog: vi.fn(async () => true),
  promptDialog: vi.fn(async () => 'Khu Mới'),
}))

let mockAuthState = {
  branchId: 1,
  can: (p: string) =>
    ['FLOOR_VIEW', 'FLOOR_MANAGE', 'FLOOR_LAYOUT', 'ORDER_VIEW', 'PRICE_VIEW'].includes(p),
}

vi.mock('../auth', () => ({
  useAuth: () => mockAuthState,
}))

const AREAS = [{ id: 10, branchId: 1, name: 'Tầng 1' }]
const TABLES = [
  { id: 101, areaId: 10, name: 'A01', capacity: 4, status: 'AVAILABLE' },
  { id: 102, areaId: 10, name: 'A02', capacity: 6, status: 'OCCUPIED' },
]

describe('FloorPage floor plan and layout editing', () => {
  afterEach(cleanup)

  beforeEach(() => {
    vi.clearAllMocks()
    mockAuthState = {
      branchId: 1,
      can: (p: string) =>
        ['FLOOR_VIEW', 'FLOOR_MANAGE', 'FLOOR_LAYOUT', 'ORDER_VIEW', 'PRICE_VIEW'].includes(p),
    }
    vi.mocked(get).mockImplementation(async (url: string) => {
      if (url === '/branches/1/areas') return AREAS as never
      if (url === '/branches/1/tables') return TABLES as never
      if (url === '/orders/branch/1') return [] as never
      return [] as never
    })
    vi.mocked(post).mockResolvedValue({ id: 20 } as never)
    vi.mocked(put).mockResolvedValue({} as never)
    vi.mocked(del).mockResolvedValue({} as never)
  })

  it('renders status legend counts and opens table drawer with walk-in seating and table edit form', async () => {
    render(<FloorPage />)

    const legend = await screen.findByLabelText('Chú thích trạng thái')
    expect(legend.textContent).toContain('Trống 1')
    expect(legend.textContent).toContain('Có khách 1')
    expect(legend.textContent).toContain('Chờ thanh toán 0')
    expect(legend.textContent).toContain('Cần dọn 0')
    expect(legend.textContent).toContain('Bảo trì 0')
    expect(legend.textContent).toContain('Đang giữ cho lịch đặt 0')

    fireEvent.click(screen.getByRole('button', { name: /Bàn A01/ }))
    const drawer = await screen.findByRole('complementary', { name: 'Bàn A01' })
    expect(screen.queryByText('Chưa phân công')).not.toBeInTheDocument()
    expect(within(drawer).queryByLabelText('Phân công phục vụ')).not.toBeInTheDocument()
    expect(within(drawer).queryByLabelText('Số khách vãng lai')).not.toBeInTheDocument()

    fireEvent.click(within(drawer).getByRole('button', { name: 'Nhận khách' }))

    await waitFor(() => {
      expect(post).toHaveBeenCalledWith('/tables/101/dining-session', { guestCount: null })
    })

    // Edit table name & capacity from drawer
    fireEvent.click(within(drawer).getByRole('button', { name: /Sửa bàn/ }))
    fireEvent.change(within(drawer).getByLabelText('Tên bàn'), { target: { value: 'VIP01' } })
    fireEvent.change(within(drawer).getByLabelText('Số chỗ'), { target: { value: '8' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'Lưu' }))

    await waitFor(() => {
      expect(put).toHaveBeenCalledWith('/tables/101', { name: 'VIP01', capacity: 8 })
    })
  })

  it('toggles layout edit mode to add areas, add tables, and expose rename/delete area actions', async () => {
    render(<FloorPage />)

    await screen.findByText('Tầng 1')
    fireEvent.click(screen.getByRole('button', { name: /Sửa bố cục/ }))

    expect(screen.getByRole('button', { name: /Đổi tên/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Xóa khu/ })).toBeTruthy()

    // Add a table inside Tầng 1
    fireEvent.change(screen.getByLabelText('Tên bàn'), { target: { value: 'B01' } })
    fireEvent.change(screen.getByLabelText('Số chỗ'), { target: { value: '6' } })
    fireEvent.click(screen.getByRole('button', { name: 'Bàn' }))

    await waitFor(() => {
      expect(post).toHaveBeenCalledWith('/areas/10/tables', { name: 'B01', capacity: 6 })
    })

    // Add a new area
    fireEvent.change(screen.getByPlaceholderText(/Tên khu vực mới/), { target: { value: 'Sân vườn' } })
    fireEvent.click(screen.getByRole('button', { name: /Thêm khu vực/ }))

    await waitFor(() => {
      expect(post).toHaveBeenCalledWith('/branches/1/areas', { name: 'Sân vườn' })
    })
  })

  it('hides split and merge actions for already-paid OPEN dine-in orders', async () => {
    vi.mocked(get).mockImplementation(async (url: string) => {
      if (url === '/branches/1/areas') return AREAS as never
      if (url === '/branches/1/tables') return TABLES as never
      if (url === '/orders/branch/1') {
        return [{
          id: 77,
          code: 'B1-PAID',
          tableId: 102,
          status: 'OPEN',
          paid: true,
          totalAmount: 150000,
          items: [
            { id: 1, itemName: 'Phở', quantity: 1, status: 'SERVED' },
            { id: 2, itemName: 'Trà', quantity: 1, status: 'SERVED' },
          ],
        }] as never
      }
      return [] as never
    })

    render(<FloorPage />)
    fireEvent.click(await screen.findByRole('button', { name: /Bàn A02/ }))
    const drawer = await screen.findByRole('complementary', { name: 'Bàn A02' })
    expect(within(drawer).getByText('B1-PAID')).toBeInTheDocument()
    expect(within(drawer).queryByText(/Tách hóa đơn/)).not.toBeInTheDocument()
    expect(within(drawer).queryByText(/Gộp vào hóa đơn bàn/)).not.toBeInTheDocument()
  })

  it('allows moving a table to another area, deleting an unused table, and deleting an area', async () => {
    vi.mocked(get).mockImplementation(async (url: string) => {
      if (url === '/branches/1/areas') {
        return [
          { id: 10, branchId: 1, name: 'Tầng 1' },
          { id: 11, branchId: 1, name: 'Sân vườn' },
        ] as never
      }
      if (url === '/branches/1/tables') return TABLES as never
      if (url === '/orders/branch/1') return [] as never
      return [] as never
    })

    render(<FloorPage />)
    fireEvent.click(await screen.findByRole('button', { name: /Bàn A01/ }))
    const drawer = await screen.findByRole('complementary', { name: 'Bàn A01' })

    fireEvent.click(within(drawer).getByRole('button', { name: /Sửa bàn/ }))
    fireEvent.change(within(drawer).getByLabelText('Khu vực'), { target: { value: '11' } })
    fireEvent.click(within(drawer).getByRole('button', { name: 'Lưu' }))

    await waitFor(() => {
      expect(put).toHaveBeenCalledWith('/tables/101', { name: 'A01', capacity: 4, areaId: 11 })
    })

    fireEvent.click(within(drawer).getByRole('button', { name: /Xóa bàn/ }))
    await waitFor(() => {
      expect(del).toHaveBeenCalledWith('/tables/101')
    })

    fireEvent.click(screen.getByRole('button', { name: /Sửa bố cục/ }))
    const gardenSection = screen.getByRole('region', { name: 'Sân vườn' })
    fireEvent.click(within(gardenSection).getByRole('button', { name: /Xóa khu/ }))
    await waitFor(() => {
      expect(del).toHaveBeenCalledWith('/areas/11')
    })
  })

  it('shows accurate status actions for CLEANING, MAINTENANCE, OCCUPIED, and reservedNow tables without guest count input', async () => {
    vi.mocked(get).mockImplementation(async (url: string) => {
      if (url === '/branches/1/areas') return AREAS as never
      if (url === '/branches/1/tables') {
        return [
          { id: 201, areaId: 10, name: 'S1', capacity: 4, status: 'CLEANING' },
          { id: 202, areaId: 10, name: 'S2', capacity: 4, status: 'MAINTENANCE' },
          { id: 203, areaId: 10, name: 'S3', capacity: 4, status: 'OCCUPIED' },
          { id: 204, areaId: 10, name: 'S4', capacity: 4, status: 'AVAILABLE', reservedNow: true, upcomingReservationAt: '2026-12-19T19:00:00', upcomingReservationName: 'Lan', upcomingReservationGuests: 4 },
        ] as never
      }
      if (url === '/orders/branch/1') return [] as never
      return [] as never
    })

    render(<FloorPage />)

    // CLEANING -> Đã dọn (Trống) & Bảo trì, NO Nhận khách / Số khách
    fireEvent.click(await screen.findByRole('button', { name: /Bàn S1/ }))
    let drawer = await screen.findByRole('complementary', { name: 'Bàn S1' })
    expect(within(drawer).queryByRole('button', { name: 'Nhận khách' })).not.toBeInTheDocument()
    expect(within(drawer).queryByLabelText('Số khách vãng lai')).not.toBeInTheDocument()
    fireEvent.click(within(drawer).getByRole('button', { name: 'Đã dọn (Trống)' }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/tables/201/status', { status: 'AVAILABLE' }))

    // MAINTENANCE -> Hết bảo trì
    fireEvent.click(screen.getByRole('button', { name: /Bàn S2/ }))
    drawer = await screen.findByRole('complementary', { name: 'Bàn S2' })
    fireEvent.click(within(drawer).getByRole('button', { name: 'Hết bảo trì' }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/tables/202/status', { status: 'AVAILABLE' }))

    // OCCUPIED without bills -> Khách đã rời · cần dọn & Đánh dấu trống
    fireEvent.click(screen.getByRole('button', { name: /Bàn S3/ }))
    drawer = await screen.findByRole('complementary', { name: 'Bàn S3' })
    expect(within(drawer).getByRole('button', { name: 'Đánh dấu trống' })).toBeInTheDocument()
    fireEvent.click(within(drawer).getByRole('button', { name: /Khách đã rời/ }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/tables/203/status', { status: 'CLEANING' }))

    // AVAILABLE + reservedNow -> shows Đang giữ cho lịch đặt, hides Nhận khách & Bảo trì
    fireEvent.click(screen.getByRole('button', { name: /Bàn S4/ }))
    drawer = await screen.findByRole('complementary', { name: 'Bàn S4' })
    expect(within(drawer).getByText('Đang giữ cho lịch đặt')).toBeInTheDocument()
    expect(within(drawer).queryByRole('button', { name: 'Nhận khách' })).not.toBeInTheDocument()
    expect(within(drawer).queryByRole('button', { name: 'Bảo trì' })).not.toBeInTheDocument()
  })
})
