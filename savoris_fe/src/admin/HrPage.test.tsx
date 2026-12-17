import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, del, get, post, put } from '../api/client'
import { HrPage } from './HrPage'

let mockPerms = new Set<string>(['HR_VIEW', 'HR_MANAGE'])
let mockBranchId: number | null = 1

vi.mock('../api/client', () => ({
  ApiError: class ApiError extends Error {
    status: number
    constructor(status = 400, body?: { message?: string }) {
      super(body?.message ?? `Lỗi ${status}`)
      this.status = status
    }
  },
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
}))
vi.mock('../components/Toast', () => ({ useToast: () => vi.fn() }))
vi.mock('../components/ui/Dialog', () => ({
  confirmDialog: vi.fn(async () => true),
  promptDialog: vi.fn(async () => 'Bổ sung công thiếu'),
}))
vi.mock('../auth', () => ({
  useAuth: () => ({
    branchId: mockBranchId,
    branches: [
      { id: 1, code: 'CN01', name: 'Hoàn Kiếm', status: 'ACTIVE' },
      { id: 2, code: 'CN02', name: 'Cầu Giấy', status: 'ACTIVE' },
    ],
    can: (p: string) => mockPerms.has(p),
  }),
}))

const sampleEmployees = [
  {
    id: 5, branchId: 1, branchCode: 'CN01', code: 'NV-CN01-001', fullName: 'Trần Văn An',
    phone: '0901234567', position: 'Phục vụ', payType: 'PER_SHIFT', baseRate: 210000,
    overtimeMultiplier: 1.5, hireDate: '2026-12-01', status: 'ACTIVE', portalEnabled: true,
    hasPassword: true, mustChangePassword: false,
  },
  {
    id: 6, branchId: 1, branchCode: 'CN01', code: 'NV-CN01-002', fullName: 'Lê Thị Bình',
    phone: '0907654321', position: 'Bếp & Quầy bar', payType: 'HOURLY', baseRate: 35000,
    overtimeMultiplier: 1.5, hireDate: '2026-12-01', status: 'ACTIVE', portalEnabled: false,
    hasPassword: false, mustChangePassword: false,
  },
]

const sampleShifts = [
  { id: 10, branchId: 1, name: 'Ca Sáng', startTime: '07:00:00', endTime: '14:00:00', standardHours: 7, workUnits: 1, active: true },
]

const sampleBoard = {
  date: '2026-12-16',
  yearMonth: '2026-12',
  branchId: 1,
  branchCode: 'CN01',
  branchName: 'Hoàn Kiếm',
  period: { id: null, branchId: 1, branchCode: 'CN01', yearMonth: '2026-12', status: 'OPEN' },
  shifts: sampleShifts,
  employees: sampleEmployees,
  records: [
    {
      id: 91,
      branchId: 1,
      employeeId: 6,
      employeeCode: 'NV-CN01-002',
      employeeName: 'Lê Thị Bình',
      position: 'Bếp & Quầy bar',
      shiftId: 10,
      shiftName: 'Ca Sáng',
      shiftStandardHours: 7,
      shiftWorkUnits: 1,
      workDate: '2026-12-16',
      status: 'PRESENT',
      workUnits: 1,
      workedHours: 7,
      overtimeHours: 0.5,
      lateMinutes: 0,
      payTypeSnapshot: 'PER_SHIFT',
      rateSnapshot: 35000,
      overtimeMultiplierSnapshot: 1.5,
      regularPayAmount: 35000,
      overtimePayAmount: 3750,
      totalPayAmount: 38750,
      note: '',
    },
  ],
}

const sampleEmployeeDetail = {
  yearMonth: '2026-12',
  employee: sampleEmployees[0],
  period: { id: 1, branchId: 1, branchCode: 'CN01', yearMonth: '2026-12', status: 'LOCKED', lockedAt: '2026-12-16T10:00:00' },
  summary: {
    employeeId: 5, branchId: 1, branchCode: 'CN01', code: 'NV-CN01-001', fullName: 'Trần Văn An',
    position: 'Phục vụ', status: 'ACTIVE', payType: 'PER_SHIFT', baseRate: 210000, overtimeMultiplier: 1.5,
    hireDate: '2026-12-01', presentCount: 1, lateCount: 0, halfDayCount: 0, absentExcusedCount: 0,
    absentUnexcusedCount: 0, totalLateMinutes: 0, totalWorkUnits: 1, totalWorkedHours: 7,
    totalOvertimeHours: 0.5, regularPayAmount: 210000, overtimePayAmount: 22500, totalPayAmount: 232500,
  },
  records: [
    {
      id: 77, branchId: 1, employeeId: 5, shiftId: 10, shiftName: 'Ca Sáng', shiftStandardHours: 7, shiftWorkUnits: 1,
      workDate: '2026-12-15', status: 'PRESENT', workUnits: 1, workedHours: 7, overtimeHours: 0.5, lateMinutes: 0,
      payTypeSnapshot: 'PER_SHIFT', rateSnapshot: 210000, overtimeMultiplierSnapshot: 1.5,
      regularPayAmount: 210000, overtimePayAmount: 22500, totalPayAmount: 232500, note: 'OT bếp',
    },
  ],
}

const sampleTimesheet = {
  yearMonth: '2026-12',
  branchId: 1,
  periods: [
    { id: 1, branchId: 1, branchCode: 'CN01', yearMonth: '2026-12', status: 'LOCKED', lockedAt: '2026-12-16T10:00:00' },
  ],
  summary: {
    employeeCount: 2, totalMarks: 3, totalLateCount: 0, totalLateMinutes: 0, totalAbsenceCount: 0,
    totalWorkUnits: 3, totalWorkedHours: 21, totalOvertimeHours: 0,
    totalRegularPay: 665000, totalOvertimePay: 0, totalEstimatedPay: 665000,
  },
  rows: [
    {
      employeeId: 5, branchId: 1, branchCode: 'CN01', code: 'NV-CN01-001', fullName: 'Trần Văn An',
      position: 'Phục vụ', status: 'ACTIVE', payType: 'PER_SHIFT', baseRate: 210000, overtimeMultiplier: 1.5,
      hireDate: '2026-12-01', presentCount: 2, lateCount: 0, halfDayCount: 0, absentExcusedCount: 0,
      absentUnexcusedCount: 0, totalLateMinutes: 0, totalWorkUnits: 2, totalWorkedHours: 14,
      totalOvertimeHours: 0, regularPayAmount: 420000, overtimePayAmount: 0, totalPayAmount: 420000,
    },
    {
      employeeId: 6, branchId: 1, branchCode: 'CN01', code: 'NV-CN01-002', fullName: 'Lê Thị Bình',
      position: 'Bếp & Quầy bar', status: 'ACTIVE', payType: 'HOURLY', baseRate: 35000, overtimeMultiplier: 1.5,
      hireDate: '2026-12-01', presentCount: 1, lateCount: 0, halfDayCount: 0, absentExcusedCount: 0,
      absentUnexcusedCount: 0, totalLateMinutes: 0, totalWorkUnits: 1, totalWorkedHours: 7,
      totalOvertimeHours: 0, regularPayAmount: 245000, overtimePayAmount: 0, totalPayAmount: 245000,
    },
  ],
}

describe('HrPage', () => {
  afterEach(cleanup)
  beforeEach(() => {
    vi.clearAllMocks()
    mockPerms = new Set(['HR_VIEW', 'HR_MANAGE'])
    mockBranchId = 1
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.startsWith('/hr/attendance')) return sampleBoard as never
      if (path.startsWith('/hr/timesheet/employee/')) return sampleEmployeeDetail as never
      if (path.startsWith('/hr/timesheet')) return { ...sampleTimesheet, branchId: mockBranchId } as never
      if (path.startsWith('/hr/employees')) return sampleEmployees as never
      if (path.startsWith('/hr/shifts')) return sampleShifts as never
      return [] as never
    })
    vi.mocked(post).mockResolvedValue({ createdCount: 2, skippedCount: 0 } as never)
    vi.mocked(put).mockResolvedValue({} as never)
    vi.mocked(del).mockResolvedValue(undefined as never)
  })

  it('lets Branch Manager filter attendance by role/search, mark bulk present, and save', async () => {
    render(<HrPage />)
    expect(await screen.findByText('Trần Văn An')).toBeInTheDocument()
    expect(screen.getByText('Lê Thị Bình')).toBeInTheDocument()

    // Filter daily attendance by role
    fireEvent.change(screen.getByLabelText('Lọc vai trò điểm danh'), { target: { value: 'Bếp & Quầy bar' } })
    expect(screen.queryByText('Trần Văn An')).not.toBeInTheDocument()
    expect(screen.getByText('Lê Thị Bình')).toBeInTheDocument()

    // Search employee by code
    fireEvent.change(screen.getByLabelText('Lọc vai trò điểm danh'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Tìm nhân viên điểm danh'), { target: { value: 'NV-CN01-001' } })
    expect(screen.getByText('Trần Văn An')).toBeInTheDocument()
    expect(screen.queryByText('Lê Thị Bình')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Đánh dấu tất cả có mặt/ }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/hr/attendance/bulk-present', expect.objectContaining({ branchId: 1, shiftId: 10 })))

    // Clear filter so Lê Thị Bình is visible, then verify snapshot mismatch recalc button submits refreshRateSnapshot=true
    fireEvent.change(screen.getByLabelText('Tìm nhân viên điểm danh'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Tính lại theo giá mới' }))
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        '/hr/attendance',
        expect.objectContaining({ employeeId: 6, shiftId: 10, refreshRateSnapshot: true }),
      ),
    )

    // Auto-deduct workedHours when LATE + lateMinutes entered
    fireEvent.change(screen.getByLabelText('Trạng thái Trần Văn An'), { target: { value: 'LATE' } })
    fireEvent.change(screen.getByLabelText('Phút muộn Trần Văn An'), { target: { value: '30' } })
    expect((screen.getByLabelText('Giờ làm Trần Văn An') as HTMLInputElement).value).toBe('6.5')

    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }))
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        '/hr/attendance',
        expect.objectContaining({ employeeId: 5, shiftId: 10, status: 'LATE', lateMinutes: 30, workedHours: 6.5 }),
      ),
    )
  })

  it('opens styled Thêm nhân viên modal with default role, low PER_SHIFT warning, and detail modal breakdown', async () => {
    render(<HrPage />)
    const addBtn = await screen.findByRole('button', { name: /Thêm nhân viên/ })
    expect(addBtn).toHaveClass('account-btn-add')

    // Clicking header button opens Nhân viên & Ca mẫu tab and Create modal directly
    fireEvent.click(addBtn)
    const dialog = await screen.findByRole('heading', { name: 'Thêm nhân viên mới' })
    const form = dialog.closest('form')!

    expect((within(form).getByLabelText('Vai trò / Vị trí') as HTMLSelectElement).value).toBe('Nhân viên phục vụ')
    fireEvent.change(within(form).getByLabelText(/Đơn giá/), { target: { value: '30000' } })
    expect(within(form).getByText(/Đơn giá theo ca đang dưới 80\.000 ₫\/ca/)).toBeInTheDocument()

    fireEvent.change(within(form).getByLabelText(/Đơn giá/), { target: { value: '220000' } })
    fireEvent.change(within(form).getByLabelText(/Họ và tên/), { target: { value: 'Ngô Minh Tâm' } })
    fireEvent.change(within(form).getByLabelText('Vai trò / Vị trí'), { target: { value: '__CUSTOM__' } })
    fireEvent.change(within(form).getByLabelText('Nhập vai trò khác'), { target: { value: 'Pha chế' } })
    fireEvent.change(within(form).getByLabelText(/Mật khẩu/), { target: { value: 'EmpPass99' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Lưu hồ sơ' }))

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        '/hr/employees',
        expect.objectContaining({
          fullName: 'Ngô Minh Tâm',
          position: 'Pha chế',
          branchId: 1,
        }),
      ),
    )

    // Filter directory by role and search
    expect(await screen.findByText('Trần Văn An')).toBeInTheDocument()
    expect(screen.getByText('Lê Thị Bình')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Lọc theo vai trò'), { target: { value: 'Phục vụ' } })
    expect(screen.getByText('Trần Văn An')).toBeInTheDocument()
    expect(screen.queryByText('Lê Thị Bình')).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Lọc theo vai trò'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Tìm nhân viên'), { target: { value: '0907654321' } })
    expect(screen.queryByText('Trần Văn An')).not.toBeInTheDocument()
    expect(screen.getByText('Lê Thị Bình')).toBeInTheDocument()

    // Switch to Bảng công & Lương tháng, verify role filter updates summary total, and open Chi tiết modal
    fireEvent.click(screen.getByRole('tab', { name: /Bảng công/ }))
    expect(await screen.findByText('665.000 ₫')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Lọc vai trò bảng công'), { target: { value: 'Bếp & Quầy bar' } })
    expect(screen.queryByText('Trần Văn An')).not.toBeInTheDocument()
    expect(screen.getAllByText('245.000 ₫').length).toBeGreaterThan(0)
    expect(screen.queryByText('665.000 ₫')).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Lọc vai trò bảng công'), { target: { value: '' } })
    const detailBtns = await screen.findAllByRole('button', { name: 'Chi tiết' })
    fireEvent.click(detailBtns[0])
    expect(await screen.findByText('Đơn giá áp dụng')).toBeInTheDocument()
    expect(screen.getByText(/Công thường:/)).toBeInTheDocument()
    expect(screen.getByText(/Tiền OT:/)).toBeInTheDocument()
    expect(screen.getByText(/210\.000 ₫ \+ OT 22\.500 ₫/)).toBeInTheDocument()
  })

  it('lets Owner manage employee profiles (create/edit/delete) while keeping period lock and shifts restricted', async () => {
    mockPerms = new Set(['CHAIN_SCOPE', 'BRANCH_MANAGE', 'STAFF_MANAGE', 'HR_VIEW', 'HR_PERIOD_UNLOCK'])
    mockBranchId = null
    render(<HrPage />)

    expect(await screen.findByText('Trần Văn An')).toBeInTheDocument()
    expect(screen.queryByText('Chế độ xem')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Thêm nhân viên/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Chốt kỳ công/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Mở khóa/ }))
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/hr/periods/unlock', {
        branchId: 1,
        yearMonth: expect.any(String),
        reason: 'Bổ sung công thiếu',
      }),
    )

    // Switch to Nhân viên & Ca mẫu: Owner sees edit/delete buttons on employees, NOT shift creation
    fireEvent.click(screen.getByRole('tab', { name: /Nhân viên/ }))
    expect(await screen.findByRole('button', { name: 'Xóa Lê Thị Bình' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Thêm ca mẫu/ })).not.toBeInTheDocument()

    // Deleting an employee with no attendance calls DELETE /hr/employees/6
    fireEvent.click(screen.getByRole('button', { name: 'Xóa Lê Thị Bình' }))
    await waitFor(() => expect(del).toHaveBeenCalledWith('/hr/employees/6'))

    // Owner clicking Thêm nhân viên at chain scope gets branch selector
    fireEvent.click(screen.getByRole('button', { name: /Thêm nhân viên/ }))
    expect(await screen.findByLabelText('Chi nhánh làm việc')).toBeInTheDocument()
  })

  it('deletes employee cleanly when unused and offers TERMINATED fallback on 409 conflict', async () => {
    render(<HrPage />)
    fireEvent.click(screen.getByRole('tab', { name: /Nhân viên/ }))
    expect(await screen.findByText('Trần Văn An')).toBeInTheDocument()

    // Manager deletes unused employee cleanly
    fireEvent.click(screen.getByRole('button', { name: 'Xóa Lê Thị Bình' }))
    await waitFor(() => expect(del).toHaveBeenCalledWith('/hr/employees/6'))

    // When backend rejects deletion with 409 (attendance history exists), UI archives as TERMINATED + disables portal
    vi.mocked(del).mockRejectedValueOnce(new ApiError(409, { message: 'Nhân viên đã có dữ liệu chấm công' }))
    fireEvent.click(screen.getByRole('button', { name: 'Xóa Trần Văn An' }))
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        '/hr/employees/5',
        expect.objectContaining({ status: 'TERMINATED', portalEnabled: false }),
      ),
    )
  })

  it('supports one-click portal lock/unlock (with or without password) and auto-disables portal when status switches to TERMINATED', async () => {
    const lockedWithPw = {
      id: 7, branchId: 1, branchCode: 'CN01', code: 'NV-CN01-003', fullName: 'Hoàng Văn Cường',
      phone: '0911223344', position: 'Thu ngân', payType: 'PER_SHIFT', baseRate: 220000,
      overtimeMultiplier: 1.5, hireDate: '2026-12-01', status: 'ACTIVE', portalEnabled: false,
      hasPassword: true, mustChangePassword: false,
    }
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.startsWith('/hr/attendance')) return sampleBoard as never
      if (path.startsWith('/hr/employees')) return [...sampleEmployees, lockedWithPw] as never
      if (path.startsWith('/hr/shifts')) return sampleShifts as never
      return [] as never
    })

    render(<HrPage />)
    fireEvent.click(screen.getByRole('tab', { name: /Nhân viên/ }))
    expect(await screen.findByText('Trần Văn An')).toBeInTheDocument()

    // 1. One-click Lock on active portal employee -> PUT /hr/employees/5 with portalEnabled: false
    fireEvent.click(screen.getByRole('button', { name: 'Đóng quyền truy cập Trần Văn An' }))
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        '/hr/employees/5',
        expect.objectContaining({ portalEnabled: false, status: 'ACTIVE' }),
      ),
    )

    // 2. One-click Unlock on employee WITHOUT password opens Đặt mật khẩu tra cứu modal directly
    fireEvent.click(screen.getByRole('button', { name: 'Mở quyền truy cập Lê Thị Bình' }))
    expect(await screen.findByRole('heading', { name: 'Đặt mật khẩu tra cứu' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }))

    // 3. One-click Unlock on employee WITH password -> PUT /hr/employees/7 with portalEnabled: true
    fireEvent.click(screen.getByRole('button', { name: 'Mở quyền truy cập Hoàng Văn Cường' }))
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        '/hr/employees/7',
        expect.objectContaining({ portalEnabled: true, status: 'ACTIVE' }),
      ),
    )

    // 4. In Edit modal, switching status to TERMINATED automatically unchecks portalEnabled
    fireEvent.click(screen.getByRole('button', { name: 'Sửa Trần Văn An' }))
    const editHeading = await screen.findByRole('heading', { name: /Sửa hồ sơ nhân viên/ })
    const form = editHeading.closest('form')!
    const portalCheckbox = within(form).getByLabelText(/Cho phép đăng nhập cổng tra cứu bảng công/) as HTMLInputElement
    expect(portalCheckbox.checked).toBe(true)

    fireEvent.change(within(form).getByLabelText('Trạng thái'), { target: { value: 'TERMINATED' } })
    expect(portalCheckbox.checked).toBe(false)
  })
})
