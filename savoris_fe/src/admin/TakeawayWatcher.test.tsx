import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { get, subscribeEvents } from '../api/client'
import { useTakeawayWatcher } from './TakeawayWatcher'

const mockToast = vi.fn()
const mockChime = vi.fn()

vi.mock('../api/client', () => ({
  get: vi.fn(),
  subscribeEvents: vi.fn(() => () => {}),
}))

vi.mock('../components/Toast', () => ({ useToast: () => mockToast }))
vi.mock('../lib/chime', () => ({
  chime: (...args: unknown[]) => mockChime(...args),
  unlockSound: vi.fn(),
}))

vi.mock('../auth', () => ({
  useAuth: () => ({
    session: { staff: { id: 10 } },
    can: (p: string) => p === 'TAKEAWAY_VIEW' || p === 'ORDER_VIEW',
    branchId: 2,
    branches: [{ id: 2, code: 'CN02', name: 'Cầu Giấy' }],
  }),
}))

function WatcherHarness() {
  const count = useTakeawayWatcher()
  return <span data-testid="tw-count">{count}</span>
}

describe('useTakeawayWatcher', () => {
  afterEach(cleanup)

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('plays chime and shows toast with order code, guest name, and amount when new takeaway arrives over SSE', async () => {
    let sseCallback: (() => void) | null = null
    vi.mocked(subscribeEvents).mockImplementation((_path, onEvent) => {
      sseCallback = onEvent
      return () => {}
    })
    vi.mocked(get)
      .mockResolvedValueOnce({
        summary: { takeawayPending: 0 },
        orders: [],
      } as never)
      .mockResolvedValueOnce({
        summary: { takeawayPending: 1 },
        orders: [
          {
            id: 501,
            code: 'B2-261221-0002',
            status: 'AWAITING_PAYMENT',
            takeawayStage: 'PENDING',
            guestName: 'Nguyễn Ngọc Nam',
            totalAmount: 102600,
          },
        ],
      } as never)

    render(<WatcherHarness />)
    await waitFor(() => expect(screen.getByTestId('tw-count').textContent).toBe('0'))

    await act(async () => {
      sseCallback?.()
    })

    await waitFor(() => expect(screen.getByTestId('tw-count').textContent).toBe('1'))
    expect(mockChime).toHaveBeenCalledWith(2)
    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('B2-261221-0002'))
    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('Nguyễn Ngọc Nam'))
  })
})
