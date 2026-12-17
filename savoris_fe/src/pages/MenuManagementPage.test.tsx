import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, get, post, put, subscribeEvents, upload } from '../api/client'
import { MenuManagementPage } from './MenuManagementPage'

let mockAuth: { branchId: number | null; chainWide: boolean; can: (p: string) => boolean } | null = null

vi.mock('../auth', () => ({
  useOptionalAuth: () => mockAuth,
}))

vi.mock('../api/client', async () => {
  const actual = await vi.importActual<typeof import('../api/client')>('../api/client')
  return {
    ...actual,
    del: vi.fn(), get: vi.fn(), post: vi.fn(), put: vi.fn(), upload: vi.fn(), subscribeEvents: vi.fn(() => () => {}),
  }
})

describe('MenuManagementPage', () => {
  afterEach(cleanup)

  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth = null
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path === '/menu-categories/search?q=') return [{ id: 3, name: 'Món chính', sortOrder: 1, isActive: true }] as never
      if (path === '/menu-items/search?q=') return [] as never
      if (path === '/branches') return [{ id: 1, code: 'CN01', name: 'Hoàn Kiếm' }] as never
      if (path === '/branches/1/menu') return [] as never
      return [] as never
    })
    vi.mocked(post).mockImplementation(async (path: string) => path === '/menu-items' ? { id: 7 } as never : { id: 3 } as never)
    vi.mocked(put).mockResolvedValue([] as never)
  })

  it('creates a menu item and assigns it to the selected branch', async () => {
    render(<MenuManagementPage />)
    await screen.findByRole('heading', { name: 'Thực đơn' })
    fireEvent.click(screen.getByRole('button', { name: /Thêm món/ }))
    fireEvent.change(screen.getByLabelText('Mã món'), { target: { value: 'M01' } })
    fireEvent.change(screen.getByLabelText('Tên món'), { target: { value: 'Phở cuốn' } })
    fireEvent.change(screen.getByLabelText('Danh mục'), { target: { value: '3' } })
    const priceInput = screen.getByLabelText('Giá (VND)') as HTMLInputElement
    fireEvent.change(priceInput, { target: { value: '95000' } })
    expect(priceInput.checkValidity()).toBe(true)
    fireEvent.change(screen.getByLabelText('Link ảnh (URL)'), { target: { value: 'https://example.com/pho-cuon.jpg' } })
    expect(screen.getByAltText('Ảnh xem trước món')).toHaveAttribute('src', 'https://example.com/pho-cuon.jpg')
    fireEvent.click(screen.getByRole('button', { name: 'Lưu món' }))

    await waitFor(() => expect(post).toHaveBeenCalledWith('/menu-items', expect.objectContaining({
      code: 'M01', name: 'Phở cuốn', categoryId: 3, basePrice: 95000, imageUrl: 'https://example.com/pho-cuon.jpg', takeawayAvailable: true,
    })))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/menu-items/7/branches', { branchIds: [1] }))
  })

  it('splits categories and dishes into separate tabs', async () => {
    render(<MenuManagementPage />)
    await screen.findByRole('heading', { name: 'Thực đơn' })
    expect(screen.getByRole('tab', { name: /Món ăn/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByRole('heading', { name: 'Danh mục' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: /Danh mục/ }))
    expect(screen.getByRole('tab', { name: /Danh mục/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('heading', { name: 'Danh mục' })).toBeInTheDocument()
    expect(screen.getByText('Món chính')).toBeInTheDocument()
  })

  it('uploads a dish photo from disk and shows upload errors inside the modal', async () => {
    vi.mocked(upload).mockResolvedValueOnce({ url: '/api/v1/public/images/menu/menu-0123456789abcdef0123456789abcdef' } as never)
    render(<MenuManagementPage />)
    await screen.findByRole('heading', { name: 'Thực đơn' })
    fireEvent.click(screen.getByRole('button', { name: /Thêm món/ }))

    const dialog = screen.getByRole('dialog')
    const fileInput = dialog.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'cho.png', { type: 'image/png' })
    fireEvent.change(fileInput, { target: { files: [file] } })

    await waitFor(() => expect(upload).toHaveBeenCalledWith('/images', file, 'POST'))
    expect(within(dialog).getByLabelText('Link ảnh (URL)')).toHaveValue('/api/v1/public/images/menu/menu-0123456789abcdef0123456789abcdef')
    expect(within(dialog).getByAltText('Ảnh xem trước món')).toHaveAttribute('src', '/api/v1/public/images/menu/menu-0123456789abcdef0123456789abcdef')

    vi.mocked(upload).mockRejectedValueOnce(new ApiError(400, { message: 'Chỉ chấp nhận ảnh PNG, JPEG hoặc WebP' }))
    fireEvent.change(fileInput, { target: { files: [file] } })
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Chỉ chấp nhận ảnh PNG, JPEG hoặc WebP')
  })

  it('lets Branch Manager toggle Còn món/Hết món, syncs via SSE, and locks outOfStock items as Hết tồn kho', async () => {
    const sseListeners: (() => void)[] = []
    vi.mocked(subscribeEvents).mockImplementation((url, cb) => {
      if (url.includes('/branches/1/events')) sseListeners.push(cb)
      return () => {}
    })
    mockAuth = {
      branchId: 1,
      chainWide: false,
      can: (p: string) => ['MENU_VIEW', 'MENU_AVAILABILITY'].includes(p),
    }
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path === '/menu-categories/search?q=') return [{ id: 3, name: 'Món chính', sortOrder: 1, isActive: true }] as never
      if (path === '/menu-items/search?q=') {
        return [
          { id: 10, categoryId: 3, code: 'M10', name: 'Phở bò', basePrice: 75000, isActive: true },
          { id: 11, categoryId: 3, code: 'M11', name: 'Coca lon', basePrice: 20000, isActive: true },
        ] as never
      }
      if (path === '/branches') return [{ id: 1, code: 'CN01', name: 'Hoàn Kiếm' }] as never
      if (path === '/branches/1/menu') {
        return [
          { menuItemId: 10, categoryId: 3, name: 'Phở bò', price: 75000, available: true, outOfStock: false },
          { menuItemId: 11, categoryId: 3, name: 'Coca lon', price: 20000, available: false, outOfStock: true },
        ] as never
      }
      return [] as never
    })

    render(<MenuManagementPage />)
    expect(await screen.findByText('Phở bò')).toBeInTheDocument()

    expect(screen.getByRole('button', { name: 'Hết tồn kho' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Còn món' }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/branches/1/menu/10/availability', { available: false }))

    const callsBefore = vi.mocked(get).mock.calls.filter(([p]) => p === '/branches/1/menu').length
    sseListeners.forEach((fn) => fn())
    await waitFor(() => {
      const callsAfter = vi.mocked(get).mock.calls.filter(([p]) => p === '/branches/1/menu').length
      expect(callsAfter).toBeGreaterThan(callsBefore)
    })
  })
})
