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

let mockAuthState = {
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

  it('OWNER creates BRANCH_MANAGER at CN02 with auto-suggested staff code, required email/phone, and branchId=2', async () => {
    render(<StaffPage />)
    await screen.findByText('Quản lý CN01')

    fireEvent.click(screen.getByRole('button', { name: /Thêm tài khoản/ }))
    fireEvent.change(screen.getByLabelText(/Họ và tên/), { target: { value: 'Quản lý CN02' } })
    fireEvent.change(screen.getByLabelText(/Tên đăng nhập/), { target: { value: 'quanly2' } })
    fireEvent.change(screen.getByLabelText(/Mật khẩu ban đầu/), { target: { value: 'Savoris99!' } })
    fireEvent.change(screen.getByLabelText(/Vai trò/), { target: { value: 'BRANCH_MANAGER' } })

    // Auto-suggested code skips existing QL01 -> QL02
    expect((screen.getByLabelText(/Mã nhân viên/) as HTMLInputElement).value).toBe('QL02')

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
          hourlyRate: 25000,
        }),
      ),
    )
  })

  it('OWNER creating OWNER automatically locks branch to Toàn chuỗi (branchId: null) and suggests AD02', async () => {
    render(<StaffPage />)
    await screen.findByText('Chủ chuỗi')

    fireEvent.click(screen.getByRole('button', { name: /Thêm tài khoản/ }))
    fireEvent.change(screen.getByLabelText(/Vai trò/), { target: { value: 'OWNER' } })

    expect((screen.getByLabelText(/Mã nhân viên/) as HTMLInputElement).value).toBe('AD02')
    expect(screen.getByLabelText(/Chi nhánh/)).toBeDisabled()

    fireEvent.change(screen.getByLabelText(/Họ và tên/), { target: { value: 'Đồng sở hữu' } })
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
  })
})
