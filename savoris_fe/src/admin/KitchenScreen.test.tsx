import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { get } from '../api/client'
import { KitchenScreen } from './KitchenScreen'

vi.mock('../api/client', () => ({
  ApiError: class ApiError extends Error {},
  get: vi.fn(),
  put: vi.fn(),
  subscribeEvents: vi.fn(() => () => {}),
}))
vi.mock('../components/Toast', () => ({ useToast: () => vi.fn() }))
vi.mock('../auth', () => ({
  useAuth: () => ({
    branchId: 1,
    branches: [{ id: 1, code: 'CN01', name: 'Hoàn Kiếm' }],
    role: 'KITCHEN',
    can: (p: string) => ['KITCHEN_VIEW', 'KITCHEN_WORK', 'MENU_VIEW', 'MENU_AVAILABILITY'].includes(p),
  }),
}))

describe('KitchenScreen unified KDS station filter', () => {
  afterEach(cleanup)
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.includes('/queue')) return [] as never
      return { loadPercent: 10, status: 'NORMAL' } as never
    })
  })

  it('defaults to ALL (no station param) and switches cleanly between Bếp and Bar', async () => {
    render(<KitchenScreen />)

    await waitFor(() => expect(get).toHaveBeenCalledWith('/kitchen/branches/1/queue'))

    fireEvent.click(screen.getByRole('radio', { name: 'Bếp' }))
    await waitFor(() => expect(get).toHaveBeenCalledWith('/kitchen/branches/1/queue?station=KITCHEN'))

    fireEvent.click(screen.getByRole('radio', { name: 'Bar' }))
    await waitFor(() => expect(get).toHaveBeenCalledWith('/kitchen/branches/1/queue?station=BAR'))
  })
})
