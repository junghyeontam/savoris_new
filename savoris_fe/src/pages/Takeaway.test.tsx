import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { useData } from '../lib/useData'
import { Takeaway } from './Takeaway'

vi.mock('../api/client', () => ({ ApiError: class extends Error {}, get: vi.fn(), post: vi.fn() }))
vi.mock('../lib/useData', () => ({ useData: vi.fn() }))
vi.mock('../lib/geo', () => ({
  byDistance: (items: unknown[]) => items.map((item) => ({ item, km: null })),
  formatKm: () => '',
  useMyLocation: () => ({ state: { status: 'idle' }, ask: vi.fn() }),
}))

const branches = [{ id: 1, code: 'CN01', name: 'Hoàn Kiếm', address: 'Số 1 phố Mẫu', acceptingTakeaway: true, transferAvailable: true }]

describe('Takeaway branch URL', () => {
  afterEach(cleanup)

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useData).mockImplementation(((_load: unknown, deps: unknown[]) => deps.length === 0
      ? { data: branches, loading: false, error: null, reload: vi.fn() }
      : { data: { categories: [], menu: [] }, loading: false, error: null, reload: vi.fn() }) as never)
  })

  it('opens the selected branch directly from /mang-ve/cn01', async () => {
    render(<MemoryRouter initialEntries={['/mang-ve/cn01']}><Routes><Route path="/mang-ve/:branchSlug" element={<Takeaway />} /></Routes></MemoryRouter>)
    expect(await screen.findByText('CN01 · Hoàn Kiếm')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Đổi chi nhánh' })).toBeInTheDocument()
  })

  it('resolves editorial branch slug aliases such as /mang-ve/cn1 and /mang-ve/hoan-kiem', async () => {
    render(<MemoryRouter initialEntries={['/mang-ve/cn1']}><Routes><Route path="/mang-ve/:branchSlug" element={<Takeaway />} /></Routes></MemoryRouter>)
    expect(await screen.findByText('CN01 · Hoàn Kiếm')).toBeInTheDocument()
    cleanup()
    render(<MemoryRouter initialEntries={['/mang-ve/hoan-kiem']}><Routes><Route path="/mang-ve/:branchSlug" element={<Takeaway />} /></Routes></MemoryRouter>)
    expect(await screen.findByText('CN01 · Hoàn Kiếm')).toBeInTheDocument()
  })

  it('hides categories without any takeaway-available dishes', async () => {
    vi.mocked(useData).mockImplementation(((_load: unknown, deps: unknown[]) => deps.length === 0
      ? { data: branches, loading: false, error: null, reload: vi.fn() }
      : {
          data: {
            categories: [
              { id: 1, name: 'Món chính' },
              { id: 2, name: 'Chỉ dùng tại bàn' },
            ],
            menu: [
              { menuItemId: 10, categoryId: 1, name: 'Bún chả', price: 95000, available: true, takeawayAvailable: true },
              { menuItemId: 11, categoryId: 2, name: 'Lẩu đặc biệt', price: 350000, available: true, takeawayAvailable: false },
            ],
          },
          loading: false,
          error: null,
          reload: vi.fn(),
        }) as never)

    render(<MemoryRouter initialEntries={['/mang-ve/cn01']}><Routes><Route path="/mang-ve/:branchSlug" element={<Takeaway />} /></Routes></MemoryRouter>)
    expect(await screen.findByRole('button', { name: 'Món chính' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Chỉ dùng tại bàn' })).not.toBeInTheDocument()
  })
})
