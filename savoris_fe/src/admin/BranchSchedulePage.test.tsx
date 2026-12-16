import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { get, post, put } from '../api/client'
import { BranchSchedulePage, formatDay, parseDay } from './BranchSchedulePage'

vi.mock('../api/client', () => ({ ApiError: class ApiError extends Error {}, get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() }))
vi.mock('../components/Toast', () => ({ useToast: () => vi.fn() }))
vi.mock('../auth', () => ({ useAuth: () => ({ branchId: 3, branches: [{ id: 3, code: 'CN03', name: 'Tây Hồ' }] }) }))

describe('BranchSchedulePage', () => {
  afterEach(cleanup)
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.endsWith('/opening-hours')) return { branchId: 3, usingDefault: true, windows: [{ dayOfWeek: 1, openTime: '11:00:00', closeTime: '14:00:00' }, { dayOfWeek: 1, openTime: '17:00:00', closeTime: '22:00:00' }] } as never
      if (path.endsWith('/closures')) return [] as never
      return { branchId: 3, slotMinutes: 30, durationMinutes: 120, capacity: null, effectiveCapacity: 20, pendingHoldMinutes: 1440, noShowGraceMinutes: 30 } as never
    })
    vi.mocked(put).mockResolvedValue({} as never)
  })

  it('reads and writes the windows of a weekday', () => {
    expect(formatDay([{ dayOfWeek: 2, openTime: '11:00:00', closeTime: '14:00:00' }, { dayOfWeek: 2, openTime: '17:00:00', closeTime: '22:00:00' }], 2))
      .toBe('11:00-14:00, 17:00-22:00')
    expect(parseDay('9:30-14:00, 17:00-22:00', 5)).toEqual([
      { dayOfWeek: 5, openTime: '09:30', closeTime: '14:00' }, { dayOfWeek: 5, openTime: '17:00', closeTime: '22:00' }])
    expect(parseDay('', 7)).toEqual([])
    expect(() => parseDay('22:00-10:00', 1)).toThrow(/sau giờ mở cửa/)
    expect(() => parseDay('lunch', 1)).toThrow(/HH:MM/)
  })

  it('saves the whole week, a day left empty being closed', async () => {
    render(<BranchSchedulePage />)
    expect(await screen.findByText(/giờ mặc định của chuỗi/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Thứ 3'), { target: { value: '10:00-15:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu giờ mở cửa' }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/branches/3/opening-hours', {
      windows: [
        { dayOfWeek: 1, openTime: '11:00', closeTime: '14:00' },
        { dayOfWeek: 1, openTime: '17:00', closeTime: '22:00' },
        { dayOfWeek: 2, openTime: '10:00', closeTime: '15:00' },
      ],
    }))
  })

  it('preserves policy capacity when saving reservation policy and keeps closure form on failure', async () => {
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.endsWith('/opening-hours')) return { branchId: 3, usingDefault: false, windows: [] } as never
      if (path.endsWith('/closures')) return [] as never
      return { branchId: 3, slotMinutes: 30, durationMinutes: 90, capacity: 45, effectiveCapacity: 45, pendingHoldMinutes: 60, noShowGraceMinutes: 20 } as never
    })
    vi.mocked(post).mockRejectedValueOnce(new Error('Không thể thêm ngày nghỉ'))

    render(<BranchSchedulePage />)
    const savePolicyBtn = await screen.findByRole('button', { name: 'Lưu chính sách' })
    fireEvent.click(savePolicyBtn)

    await waitFor(() => expect(put).toHaveBeenCalledWith('/branches/3/reservation-policy', {
      slotMinutes: 30,
      durationMinutes: 90,
      capacity: 45,
      pendingHoldMinutes: 60,
      noShowGraceMinutes: 20,
    }))

    const dateInput = screen.getByLabelText('Ngày') as HTMLInputElement
    fireEvent.change(dateInput, { target: { value: '2027-02-10' } })
    fireEvent.click(screen.getByRole('button', { name: 'Thêm ngày nghỉ' }))
    await waitFor(() => expect(post).toHaveBeenCalled())
    expect(dateInput.value).toBe('2027-02-10')
  })
})
