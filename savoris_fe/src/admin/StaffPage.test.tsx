import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { get, post } from '../api/client'
import { StaffPage } from './StaffPage'

vi.mock('../api/client', () => ({
  ApiError: class ApiError extends Error {},
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
}))
vi.mock('../components/Toast', () => ({ useToast: () => vi.fn() }))

let mockAuthState: {
  session: { staff: { id: number; username: string; role: string; branchId?: number } }
  can: (p: string) => boolean
  chainWide: boolean
  branches: { id: number; code: string; name: string }[]
} = {
  session: { staff: { id: 1, username: 'admin', role: 'OWNER', branchId: undefined } },
  can: (_p: string) => true,
  chainWide: true,
  branches: [
    { id: 1, code: 'CN01', name: 'Chi nhánh 01' },
    { id: 2, code: 'CN02', name: 'Chi nhánh 02' },
  ],
}

vi.mock('../auth', () => ({
  useAuth: () => mockAuthState,
}))

describe('StaffPage account creation per role', () => {
  afterEach(cleanup)
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuthState = {
      session: { staff: { id: 1, username: 'admin', role: 'OWNER', branchId: undefined } },
      can: (_p: string) => true,
      chainWide: true,
      branches: [
        { id: 1, code: 'CN01', name: 'Chi nhánh 01' },
        { id: 2, code: 'CN02', name: 'Chi nhánh 02' },
      ],
    }
    vi.mocked(get).mockResolvedValue([
      { id: 1, code: 'AD01', fullName: 'Chủ chuỗi', username: 'admin', role: 'OWNER', status: 'ACTIVE' },
      { id: 3, code: 'QL01', fullName: 'Quản lý CN01', username: 'quanly', role: 'BRANCH_MANAGER', branchId: 1, status: 'ACTIVE' },
    ] as never)
    vi.mocked(post).mockResolvedValue({ id: 9 } as never)
  })

  it('OWNER creates BRANCH_MANAGER at CN02 with auto-suggested account code, optional email/phone, and branchId=2', async () => {
    render(<StaffPage />)
    await screen.findByText('Quản lý CN01')

    expect(screen.queryByRole('button', { name: /Nhật ký hoạt động/ })).not.toBeInTheDocument()
    expect(screen.getAllByText('Chưa đăng nhập').length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: /Thêm tài khoản/ }))
    fireEvent.change(screen.getByLabelText(/Tên tài khoản/), { target: { value: 'Quản lý CN02' } })
    fireEvent.change(screen.getByLabelText(/Tên đăng nhập/), { target: { value: 'quanly2' } })
    fireEvent.change(screen.getByLabelText(/Mật khẩu ban đầu/), { target: { value: 'Savoris99!' } })
    fireEvent.change(screen.getByLabelText(/Vai trò/), { target: { value: 'BRANCH_MANAGER' } })

    // Auto-suggested code skips existing QL01 -> QL02
    expect((screen.getByLabelText(/Mã tài khoản/) as HTMLInputElement).value).toBe('QL02')

    expect(screen.queryByLabelText(/Lương theo giờ/)).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/Chi nhánh/), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText(/Số điện thoại/), { target: { value: '0901234567' } })
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'quanly2@savoris.vn' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Thêm tài khoản' }).at(-1)!)

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        '/staff',
        expect.objectContaining({
          code: 'QL02',
          fullName: 'Quản lý CN02',
          username: 'quanly2',
          email: 'quanly2@savoris.vn',
          phone: '0901234567',
          role: 'BRANCH_MANAGER',
          branchId: 2,
        }),
      ),
    )
  })

  it('allows creating station account (CASHIER) with blank phone and email', async () => {
    render(<StaffPage />)
    await screen.findByText('Chủ chuỗi')

    expect(screen.queryByText(/Phân quyền 4 vai trò/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Thêm tài khoản/ }))
    fireEvent.change(screen.getByLabelText(/Vai trò/), { target: { value: 'CASHIER' } })
    fireEvent.change(screen.getByLabelText(/Tên tài khoản/), { target: { value: 'POS Quầy CN02' } })
    fireEvent.change(screen.getByLabelText(/Tên đăng nhập/), { target: { value: 'thungan2' } })
    fireEvent.change(screen.getByLabelText(/Mật khẩu ban đầu/), { target: { value: 'Savoris99!' } })
    fireEvent.change(screen.getByLabelText(/Chi nhánh/), { target: { value: '2' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Thêm tài khoản' }).at(-1)!)

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        '/staff',
        expect.objectContaining({
          code: 'POS01',
          fullName: 'POS Quầy CN02',
          username: 'thungan2',
          email: undefined,
          phone: undefined,
          role: 'CASHIER',
          branchId: 2,
        }),
      ),
    )
  })

  it('OWNER creating OWNER automatically locks branch to Toàn chuỗi (branchId: null) and suggests AD02', async () => {
    render(<StaffPage />)
    await screen.findByText('Chủ chuỗi')

    fireEvent.click(screen.getByRole('button', { name: /Thêm tài khoản/ }))
    fireEvent.change(screen.getByLabelText(/Vai trò/), { target: { value: 'OWNER' } })

    expect((screen.getByLabelText(/Mã tài khoản/) as HTMLInputElement).value).toBe('AD02')
    expect(screen.getByLabelText(/Chi nhánh/)).toBeDisabled()

    fireEvent.change(screen.getByLabelText(/Tên tài khoản/), { target: { value: 'Đồng sở hữu' } })
    fireEvent.change(screen.getByLabelText(/Tên đăng nhập/), { target: { value: 'owner2' } })
    fireEvent.change(screen.getByLabelText(/Mật khẩu ban đầu/), { target: { value: 'Savoris99!' } })
    fireEvent.change(screen.getByLabelText(/Số điện thoại/), { target: { value: '0909876543' } })
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'owner2@savoris.vn' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Thêm tài khoản' }).at(-1)!)

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        '/staff',
        expect.objectContaining({
          code: 'AD02',
          role: 'OWNER',
          branchId: null,
        }),
      ),
    )
  })

  it('hides RESIGNED staff accounts by default and shows them when filtering by RESIGNED', async () => {
    vi.mocked(get).mockResolvedValue([
      { id: 1, code: 'AD01', fullName: 'Chủ chuỗi', username: 'admin', role: 'OWNER', status: 'ACTIVE' },
      { id: 4, code: 'LETAN', fullName: 'Lễ tân CN01', username: 'letan', role: 'CASHIER', branchId: 1, status: 'RESIGNED' },
    ] as never)

    render(<StaffPage />)
    await screen.findByText('Chủ chuỗi')
    expect(screen.queryByText('Lễ tân CN01')).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Lọc trạng thái'), { target: { value: 'RESIGNED' } })
    expect(await screen.findByText('Lễ tân CN01')).toBeInTheDocument()
    // Filtering to RESIGNED shows only the resigned account, which must not expose edit or password reset buttons
    expect(screen.queryAllByTitle('Chỉnh sửa thông tin')).toHaveLength(0)
    expect(screen.queryAllByTitle('Đổi mật khẩu')).toHaveLength(0)
  })

  it('BRANCH_MANAGER suggests branch-prefixed staff codes and hides OWNER in role filter', async () => {
    mockAuthState = {
      session: { staff: { id: 3, username: 'quanly2', role: 'BRANCH_MANAGER', branchId: 2 } },
      can: (p: string) => ['STAFF_VIEW', 'STAFF_MANAGE'].includes(p),
      chainWide: false,
      branches: [{ id: 2, code: 'CN02', name: 'Chi nhánh 02' }],
    }
    vi.mocked(get).mockResolvedValue([
      { id: 3, code: 'QL02', fullName: 'Quản lý CN02', username: 'quanly2', role: 'BRANCH_MANAGER', branchId: 2, status: 'ACTIVE' },
    ] as never)

    render(<StaffPage />)
    await screen.findByText('Quản lý CN02')

    const roleSelect = screen.getAllByRole('combobox')[0] as HTMLSelectElement
    expect([...roleSelect.options].map((o) => o.value)).not.toContain('OWNER')

    fireEvent.click(screen.getByRole('button', { name: /Thêm tài khoản/ }))
    expect((screen.getByLabelText(/Mã tài khoản/) as HTMLInputElement).value).toBe('CN02-POS01')
  })
})
