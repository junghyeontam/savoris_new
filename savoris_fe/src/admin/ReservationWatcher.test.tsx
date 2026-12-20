import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { get } from '../api/client'
import { useReservationWatcher } from './ReservationWatcher'

const mockToast = vi.fn()
let sseCallback: (() => void) | null = null

vi.mock('../api/client', () => ({
  get: vi.fn(),
  subscribeEvents: vi.fn((_path: string, onEvent: () => void) => {
    sseCallback = onEvent
    return () => { sseCallback = null }
  }),
}))

vi.mock('../auth', () => ({
  useAuth: () => ({
    session: { staff: { id: 6, branchId: 1 } },
    branchId: 1,
    branches: [{ id: 1, code: 'CN01', name: 'Hoàn Kiếm' }],
    can: (p: string) => p === 'RESERVATION_VIEW',
  }),
}))

vi.mock('../components/Toast', () => ({
  useToast: () => mockToast,
}))

vi.mock('../lib/chime', () => ({
  chime: vi.fn(),
  unlockSound: vi.fn(),
}))

function Harness() {
  const count = useReservationWatcher()
  return <div data-testid="pending-count">{count}</div>
}

describe('useReservationWatcher', () => {
  afterEach(() => {
    cleanup()
    sseCallback = null
  })

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('tracks PENDING reservations across all dates and alerts on new live bookings', async () => {
    vi.mocked(get)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([
        {
          id: 8,
          branchId: 1,
          customerName: 'Nguyễn Ngọc Nam',
          numberOfGuests: 2,
          reservationDate: '2026-12-21T12:00:00',
          status: 'PENDING',
        },
      ] as never)

    render(<Harness />)

    await waitFor(() => expect(get).toHaveBeenCalledWith('/reservations/branch/1?status=PENDING'))
    expect(screen.getByTestId('pending-count')).toHaveTextContent('0')
    expect(mockToast).not.toHaveBeenCalled()

    // Trigger SSE push when a customer books for tomorrow
    sseCallback?.()

    await waitFor(() => expect(screen.getByTestId('pending-count')).toHaveTextContent('1'))
    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('Đặt bàn mới: Nguyễn Ngọc Nam · 12:00 ngày 21/12 (2 khách)'))
  })
})
