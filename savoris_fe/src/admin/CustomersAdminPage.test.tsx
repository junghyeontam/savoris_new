import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, del, get, post, put } from '../api/client'
import type { Permission } from '../lib/access'
import { CustomersAdminPage } from './CustomersAdminPage'

const mockToast = vi.fn()
const mockSetBranchId = vi.fn()
let authMockState: {
  branchId?: number
  chainWide: boolean
  branches: { id: number; code: string; name: string }[]
  setBranchId: typeof mockSetBranchId
  can: (p: Permission) => boolean
}

vi.mock('../api/client', () => {
  class MockApiError extends Error {
    status: number
    constructor(status: number, body?: { message?: string }) {
      super(body?.message ?? 'API error')
      this.status = status
    }
  }
  return {
    ApiError: MockApiError,
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    del: vi.fn(),
  }
})

vi.mock('../components/Toast', () => ({ useToast: () => mockToast }))

const confirmMock = vi.fn(async () => true)
vi.mock('../components/ui/Dialog', async () => {
  const actual = await vi.importActual<typeof import('../components/ui/Dialog')>('../components/ui/Dialog')
  return {
    ...actual,
    confirmDialog: (...args: Parameters<typeof confirmMock>) => confirmMock(...args),
  }
})

vi.mock('../auth', () => ({
  useAuth: () => authMockState,
}))

const sampleRows = [
  {
    id: 11,
    fullName: 'Nguyễn Minh Anh',
    phone: '0901112233',
    email: 'anh@savoris.vn',
    tier: 'GOLD' as const,
    earnMultiplier: 1.25,
    points: 420,
    totalSpent: 15000000,
    spendToNextTier: 15000000,
    registeredBranchId: 1,
    registeredBranchName: 'CN01 · Hoàn Kiếm',
    hasAccount: true,
  },
  {
    id: 12,
    fullName: 'Khách Lẻ Tại Quầy',
    phone: '0988776655',
    tier: 'BRONZE' as const,
    earnMultiplier: 1,
    points: 0,
    totalSpent: 0,
    spendToNextTier: 5000000,
    registeredBranchId: 2,
    registeredBranchName: 'CN02 · Cầu Giấy',
    hasAccount: false,
  },
]

describe('CustomersAdminPage', () => {
  afterEach(cleanup)
  beforeEach(() => {
    vi.clearAllMocks()
    confirmMock.mockResolvedValue(true)
    authMockState = {
      branchId: undefined,
      chainWide: true,
      branches: [
        { id: 1, code: 'CN01', name: 'Hoàn Kiếm' },
        { id: 2, code: 'CN02', name: 'Cầu Giấy' },
      ],
      setBranchId: mockSetBranchId,
      can: () => true,
    }
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.startsWith('/customers/search')) return sampleRows as never
      return [] as never
    })
  })

  it('requires password on create and submits customer account with branch for OWNER', async () => {
    vi.mocked(post).mockResolvedValue({ id: 99 } as never)
    render(<CustomersAdminPage />)

    expect(await screen.findByText('Nguyễn Minh Anh')).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'CN01 · Hoàn Kiếm' })).toBeInTheDocument()
    expect(screen.getByText('Đã kích hoạt')).toBeInTheDocument()
    expect(screen.getByText('Chưa có mật khẩu')).toBeInTheDocument()

    // Missing password shows toast error without hitting API
    fireEvent.change(screen.getByLabelText('Họ tên'), { target: { value: 'Trần Văn Thành' } })
    fireEvent.change(screen.getByLabelText('Số điện thoại'), { target: { value: '0912345678' } })
    fireEvent.click(screen.getByRole('button', { name: /Tạo tài khoản/ }))
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith('Vui lòng nhập mật khẩu cho tài khoản khách hàng', true))
    expect(post).not.toHaveBeenCalled()

    // Weak password blocked client-side
    fireEvent.change(screen.getByLabelText('Mật khẩu tài khoản'), { target: { value: '12345678' } })
    fireEvent.click(screen.getByRole('button', { name: /Tạo tài khoản/ }))
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith('Mật khẩu cần có cả chữ và số', true))
    expect(post).not.toHaveBeenCalled()

    // Valid password + branch submits POST /customers
    fireEvent.change(screen.getByLabelText('Mật khẩu tài khoản'), { target: { value: 'KhachVip2026' } })
    fireEvent.change(screen.getByLabelText('Email (tùy chọn)'), { target: { value: 'thanh@savoris.vn' } })
    fireEvent.change(screen.getByLabelText('Chi nhánh đăng ký'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: /Tạo tài khoản/ }))

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/customers', {
        fullName: 'Trần Văn Thành',
        phone: '0912345678',
        email: 'thanh@savoris.vn',
        password: 'KhachVip2026',
        registeredBranchId: 2,
      }),
    )
  })

  it('switches branch scope and allows edit, reset password, and delete for OWNER', async () => {
    vi.mocked(put).mockImplementation(async (path: string) => {
      if (path === '/customers/11') {
        return { ...sampleRows[0], fullName: 'Nguyễn Minh Anh VIP', registeredBranchId: 2, registeredBranchName: 'CN02 · Cầu Giấy' } as never
      }
      if (path === '/customers/12/password') {
        return { ...sampleRows[1], hasAccount: true } as never
      }
      return {} as never
    })
    vi.mocked(del).mockResolvedValue(undefined as never)

    render(<CustomersAdminPage />)
    expect(await screen.findByText('Nguyễn Minh Anh')).toBeInTheDocument()

    // Branch filter tab calls setBranchId
    fireEvent.click(screen.getByRole('tab', { name: 'CN02 · Cầu Giấy' }))
    expect(mockSetBranchId).toHaveBeenCalledWith(2)

    // Edit row 11
    fireEvent.click(screen.getAllByRole('button', { name: 'Sửa' })[0])
    const editDialog = await screen.findByRole('dialog')
    const nameInputs = screen.getAllByLabelText('Họ tên')
    fireEvent.change(nameInputs[nameInputs.length - 1], { target: { value: 'Nguyễn Minh Anh VIP' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith('/customers/11', {
        fullName: 'Nguyễn Minh Anh VIP',
        phone: '0901112233',
        email: 'anh@savoris.vn',
        registeredBranchId: 1,
      }),
    )
    expect(editDialog).not.toBeInTheDocument()
    expect(await screen.findByText('Nguyễn Minh Anh VIP')).toBeInTheDocument()

    // Set password for row 12 (currently "Chưa có mật khẩu")
    fireEvent.click(screen.getByRole('button', { name: 'Đặt mật khẩu' }))
    fireEvent.change(await screen.findByLabelText('Mật khẩu mới'), { target: { value: 'Member9999' } })
    fireEvent.change(screen.getByLabelText('Nhập lại mật khẩu mới'), { target: { value: 'Mismatch99' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cập nhật mật khẩu' }))
    expect(await screen.findByText('Hai lần nhập mật khẩu chưa khớp')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Nhập lại mật khẩu mới'), { target: { value: 'Member9999' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cập nhật mật khẩu' }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/customers/12/password', { password: 'Member9999' }))

    // Delete row 12
    fireEvent.click(screen.getAllByRole('button', { name: 'Xóa' })[1])
    await waitFor(() => expect(del).toHaveBeenCalledWith('/customers/12'))
    await waitFor(() => expect(screen.queryByText('Khách Lẻ Tại Quầy')).not.toBeInTheDocument())
  })

  it('hides delete action for branch manager and displays backend delete conflict error', async () => {
    authMockState = {
      branchId: 1,
      chainWide: false,
      branches: [{ id: 1, code: 'CN01', name: 'Hoàn Kiếm' }],
      setBranchId: mockSetBranchId,
      can: (p) => p !== 'CHAIN_SCOPE',
    }
    const { unmount } = render(<CustomersAdminPage />)
    expect(await screen.findByText('Nguyễn Minh Anh')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Xóa' })).not.toBeInTheDocument()
    expect(get).toHaveBeenCalledWith('/customers/search?q=&branchId=1')
    unmount()

    // Now test OWNER receiving 409 conflict on delete
    authMockState = {
      branchId: undefined,
      chainWide: true,
      branches: [{ id: 1, code: 'CN01', name: 'Hoàn Kiếm' }],
      setBranchId: mockSetBranchId,
      can: () => true,
    }
    vi.mocked(del).mockRejectedValueOnce(
      new ApiError(409, { message: 'Không thể xóa khách hàng đã phát sinh đơn hàng.' }),
    )
    render(<CustomersAdminPage />)
    expect(await screen.findByText('Nguyễn Minh Anh')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Xóa' })[0])
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith('Không thể xóa khách hàng đã phát sinh đơn hàng.', true))
  })
})
