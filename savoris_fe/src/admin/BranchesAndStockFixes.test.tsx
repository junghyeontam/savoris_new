import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { del, get, post, put } from '../api/client'
import { confirmDialog } from '../components/ui/Dialog'
import { BranchesPage } from './BranchesPage'
import { Stock } from '../pages/Stock'

vi.mock('../auth', () => ({
  useAuth: () => ({
    branchId: 1,
    branches: [{ id: 1, code: 'CN01', name: 'Hoàn Kiếm', address: '12 Lý Quốc Sư', city: 'Hà Nội', status: 'ACTIVE' }],
    can: () => true,
    reloadBranches: vi.fn().mockResolvedValue(undefined),
  }),
}))
vi.mock('../components/Toast', () => ({ useToast: () => vi.fn() }))
vi.mock('../components/ui/Dialog', () => ({ confirmDialog: vi.fn() }))
vi.mock('../api/client', async importOriginal => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return { ...actual, del: vi.fn(), get: vi.fn(), post: vi.fn(), put: vi.fn() }
})

describe('BranchesPage and Stock fixes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(confirmDialog).mockResolvedValue(true)
    vi.mocked(del).mockResolvedValue(undefined as never)
    vi.mocked(get).mockImplementation(async (path) => {
      if (path === '/branches?all=true') {
        return [
          { id: 1, code: 'CN01', name: 'Hoàn Kiếm', address: '12 Lý Quốc Sư', city: 'Hà Nội', status: 'ACTIVE' },
          { id: 4, code: 'CN04', name: 'Chi nhánh 04', address: '88 Cầu Giấy', city: 'Hà Nội', status: 'INACTIVE' },
        ] as never
      }
      if (path === '/staff') return [] as never
      if (path === '/ingredients') return [{ id: 5, code: 'BO', name: 'Thịt bò', unit: 'kg', minStock: 1 }] as never
      if (path === '/inventory/branch/1') return [{ id: 1, ingredientId: 5, quantity: 10 }] as never
      return [] as never
    })
    vi.mocked(post).mockResolvedValue({ id: 2 } as never)
    vi.mocked(put).mockResolvedValue({} as never)
  })

  afterEach(() => cleanup())

  it('BranchesPage includes required city and normalizes Vietnamese phone on create', async () => {
    render(
      <MemoryRouter>
        <BranchesPage />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: /Thêm chi nhánh/ }))
    fireEvent.change(screen.getByPlaceholderText('Nhập mã chi nhánh'), { target: { value: 'cn05' } })
    fireEvent.change(screen.getByPlaceholderText('Tên chi nhánh'), { target: { value: 'Savoris Tây Hồ' } })
    fireEvent.change(screen.getByPlaceholderText('Địa chỉ cụ thể'), { target: { value: '10 Xuân Diệu' } })
    fireEvent.change(screen.getByPlaceholderText('Nhập thành phố / tỉnh'), { target: { value: 'Hà Nội' } })
    fireEvent.change(screen.getByPlaceholderText('Nhập số điện thoại'), { target: { value: '+84 912 345 678' } })
    fireEvent.click(screen.getByRole('button', { name: /Lưu chi nhánh/ }))

    await waitFor(() => expect(post).toHaveBeenCalledWith('/branches', expect.objectContaining({
      code: 'CN05',
      name: 'Savoris Tây Hồ',
      address: '10 Xuân Diệu',
      city: 'Hà Nội',
      phone: '0912345678',
      dayCutoff: '00:00',
      takeawayEnabled: true,
      onlineBookingEnabled: true,
    })))
  })

  it('BranchesPage updates assigned manager with { staffId, lockPrevious: false }', async () => {
    vi.mocked(get).mockImplementation(async (path) => {
      if (path === '/branches?all=true') {
        return [{ id: 1, code: 'CN01', name: 'Hoàn Kiếm', address: '12 Lý Quốc Sư', city: 'Hà Nội', status: 'ACTIVE', managerId: null }] as never
      }
      if (path === '/staff') {
        return [{ id: 12, fullName: 'Nguyễn Xuân Đạt', username: 'nguyenxuandat', role: 'BRANCH_MANAGER', branchId: 1 }] as never
      }
      return [] as never
    })

    render(
      <MemoryRouter>
        <BranchesPage />
      </MemoryRouter>,
    )

    await screen.findByText('Hoàn Kiếm')
    fireEvent.click(screen.getByRole('button', { name: /Sửa/ }))
    fireEvent.change(screen.getByLabelText('Người quản lý cơ sở'), { target: { value: '12' } })
    fireEvent.click(screen.getByRole('button', { name: /Lưu chi nhánh/ }))

    await waitFor(() => expect(put).toHaveBeenCalledWith('/branches/1/manager', { staffId: 12, lockPrevious: false }))
  })

  it('BranchesPage keeps inactive branches visible and toggles ACTIVE <-> INACTIVE via /branches?all=true', async () => {
    let cn1Status: 'ACTIVE' | 'INACTIVE' = 'ACTIVE'
    let cn4Status: 'ACTIVE' | 'INACTIVE' = 'INACTIVE'
    vi.mocked(get).mockImplementation(async (path) => {
      if (path === '/branches?all=true') {
        return [
          { id: 1, code: 'CN01', name: 'Hoàn Kiếm', address: '12 Lý Quốc Sư', city: 'Hà Nội', status: cn1Status },
          { id: 4, code: 'CN04', name: 'Chi nhánh 04', address: '88 Cầu Giấy', city: 'Hà Nội', status: cn4Status },
        ] as never
      }
      return [] as never
    })
    vi.mocked(put).mockImplementation(async (path, body) => {
      const next = (body as { status?: 'ACTIVE' | 'INACTIVE' })?.status
      if (path === '/branches/1/status' && next) cn1Status = next
      if (path === '/branches/4/status' && next) cn4Status = next
      return {} as never
    })

    render(
      <MemoryRouter>
        <BranchesPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Chi nhánh 04')).toBeInTheDocument()
    expect(screen.getByText('Tạm ngưng')).toBeInTheDocument()

    // Click "Tắt" on CN01 -> stays visible with "Tạm ngưng" and "Bật"
    fireEvent.click(screen.getByRole('button', { name: 'Tắt' }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/branches/1/status', { status: 'INACTIVE' }))
    await waitFor(() => expect(screen.getAllByText('Tạm ngưng')).toHaveLength(2))
    expect(screen.getByText('Hoàn Kiếm')).toBeInTheDocument()

    // Click "Bật" on CN04 -> reactivates CN04
    const enableButtons = screen.getAllByRole('button', { name: 'Bật' })
    fireEvent.click(enableButtons[1])
    await waitFor(() => expect(put).toHaveBeenCalledWith('/branches/4/status', { status: 'ACTIVE' }))
  })

  it('BranchesPage soft-deletes a branch via confirmDialog, moves it to archive tab, and restores it', async () => {
    let cn5Status: 'ACTIVE' | 'INACTIVE' | 'CLOSED' = 'ACTIVE'
    vi.mocked(get).mockImplementation(async (path) => {
      if (path === '/branches?all=true') {
        return [
          { id: 1, code: 'CN01', name: 'Hoàn Kiếm', address: '12 Lý Quốc Sư', city: 'Hà Nội', status: 'ACTIVE' },
          { id: 5, code: 'CN5', name: 'Nghệ An', address: 'Quỳnh Lưu', city: 'Nghệ An', status: cn5Status },
        ] as never
      }
      return [] as never
    })
    vi.mocked(del).mockImplementation(async (path) => {
      if (path === '/branches/5') cn5Status = 'CLOSED'
      return undefined as never
    })
    vi.mocked(put).mockImplementation(async (path, body) => {
      const next = (body as { status?: 'ACTIVE' | 'INACTIVE' })?.status
      if (path === '/branches/5/status' && next) cn5Status = next
      return {} as never
    })

    render(
      <MemoryRouter>
        <BranchesPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Nghệ An')).toBeInTheDocument()
    const deleteButtons = screen.getAllByRole('button', { name: 'Xóa' })
    fireEvent.click(deleteButtons[1])

    await waitFor(() => expect(confirmDialog).toHaveBeenCalled())
    await waitFor(() => expect(del).toHaveBeenCalledWith('/branches/5'))
    await waitFor(() => expect(screen.queryByText('Nghệ An')).not.toBeInTheDocument())

    fireEvent.click(screen.getByRole('tab', { name: /Đã xóa \/ Lưu trữ \(1\)/ }))
    expect(await screen.findByText('Nghệ An')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Khôi phục' }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/branches/5/status', { status: 'ACTIVE' }))

    fireEvent.click(screen.getByRole('tab', { name: /Đang sử dụng \(2\)/ }))
    expect(await screen.findByText('Nghệ An')).toBeInTheDocument()
  })

  it('BranchesPage hydrates fresh details on edit, normalizes dayCutoff, saves edits, and refreshes card state', async () => {
    let branchState = {
      id: 1,
      code: 'CN01',
      name: 'Hoàn Kiếm',
      address: 'Hoàn Kiếm, Hà Nội',
      city: 'Hà Nội',
      phone: '0243825001',
      dayCutoff: '00:00:00',
      takeawayEnabled: true,
      onlineBookingEnabled: true,
      managerId: 3,
      managerName: 'Quản lý CN01',
      status: 'ACTIVE',
    }
    vi.mocked(get).mockImplementation(async (path) => {
      if (path === '/branches?all=true') return [branchState] as never
      if (path === '/branches/1') return branchState as never
      if (path === '/staff') {
        return [{ id: 3, fullName: 'Quản lý CN01', username: 'quanly', role: 'BRANCH_MANAGER', branchId: 1, status: 'ACTIVE' }] as never
      }
      return [] as never
    })
    vi.mocked(put).mockImplementation(async (path, body) => {
      if (path === '/branches/1') {
        const b = body as typeof branchState
        branchState = { ...branchState, ...b, dayCutoff: `${b.dayCutoff}:00` }
      }
      return branchState as never
    })

    render(
      <MemoryRouter>
        <BranchesPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Hoàn Kiếm')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Sửa' }))

    const dayCutoffInput = (await screen.findByLabelText('Giờ chốt ngày')) as HTMLInputElement
    expect(dayCutoffInput.value).toBe('00:00')

    fireEvent.change(screen.getByLabelText('Tên chi nhánh'), { target: { value: 'Hoàn Kiếm Mới' } })
    fireEvent.change(screen.getByLabelText('Địa chỉ'), { target: { value: '12 Lý Quốc Sư' } })
    fireEvent.change(screen.getByLabelText('Số điện thoại'), { target: { value: '0912345678' } })
    fireEvent.change(dayCutoffInput, { target: { value: '02:00' } })
    fireEvent.click(screen.getByRole('button', { name: /Lưu chi nhánh/ }))

    await waitFor(() => expect(put).toHaveBeenCalledWith('/branches/1', expect.objectContaining({
      name: 'Hoàn Kiếm Mới',
      address: '12 Lý Quốc Sư',
      city: 'Hà Nội',
      phone: '0912345678',
      dayCutoff: '02:00',
    })))
    expect(await screen.findByText('Hoàn Kiếm Mới')).toBeInTheDocument()
  })

  it('Stock ignores Enter on an empty stock-count input so stock is not wiped to zero', async () => {
    render(
      <MemoryRouter>
        <Stock />
      </MemoryRouter>,
    )
    const input = await screen.findByLabelText('Số kiểm kho Thịt bò')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(put).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: '7.5' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(put).toHaveBeenCalledWith('/inventory/branch/1/ingredient/5', { quantity: 7.5, notes: 'Kiểm kho' }))
  })
})
