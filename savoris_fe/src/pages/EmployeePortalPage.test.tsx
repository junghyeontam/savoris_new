import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as employeeClient from '../api/employee-client'
import { EmployeePortalPage } from './EmployeePortalPage'

vi.mock('../components/Toast', () => ({ useToast: () => vi.fn() }))

const baseProfile: employeeClient.EmployeeProfile = {
  id: 5,
  branchId: 1,
  branchCode: 'CN01',
  branchName: 'Hoàn Kiếm',
  code: 'NV-CN01-001',
  fullName: 'Trần Văn An',
  phone: '0901234567',
  position: 'Phục vụ',
  payType: 'PER_SHIFT',
  baseRate: 220000,
  overtimeMultiplier: 1.5,
  hireDate: '2026-12-01',
  status: 'ACTIVE',
  mustChangePassword: true,
}

describe('EmployeePortalPage', () => {
  afterEach(cleanup)
  beforeEach(() => {
    vi.restoreAllMocks()
    employeeClient.saveEmployeeSession(null)
  })

  it('logs in, enforces first-time password change, and displays monthly timesheet & payroll', async () => {
    const loginSpy = vi.spyOn(employeeClient, 'employeeLogin').mockImplementation(async () => {
      const s = { accessToken: 'tok-emp', employee: { ...baseProfile, mustChangePassword: true } }
      employeeClient.saveEmployeeSession(s)
      return s
    })
    vi.spyOn(employeeClient, 'fetchEmployeeMe').mockResolvedValue({ ...baseProfile, mustChangePassword: true })
    const changePwSpy = vi.spyOn(employeeClient, 'changeEmployeePassword').mockImplementation(async () => {
      employeeClient.saveEmployeeSession({
        accessToken: 'tok-emp',
        employee: { ...baseProfile, mustChangePassword: false },
      })
    })
    vi.spyOn(employeeClient, 'fetchEmployeeTimesheet').mockResolvedValue({
      yearMonth: '2026-12',
      periodStatus: 'LOCKED',
      lockedAt: '2026-12-16T09:00:00',
      employee: { ...baseProfile, mustChangePassword: false },
      summary: {
        presentCount: 3, lateCount: 0, halfDayCount: 0, absentExcusedCount: 0, absentUnexcusedCount: 0,
        totalLateMinutes: 0, totalWorkUnits: 3, totalWorkedHours: 21, totalOvertimeHours: 1,
        regularPayAmount: 660000, overtimePayAmount: 47143, totalPayAmount: 707143,
      },
      records: [
        {
          id: 1, workDate: '2026-12-15', shiftName: 'Ca Sáng', shiftStandardHours: 7, status: 'PRESENT',
          workUnits: 1, workedHours: 7, overtimeHours: 1, lateMinutes: 0, payTypeSnapshot: 'PER_SHIFT',
          rateSnapshot: 220000, overtimeMultiplierSnapshot: 1.5, regularPayAmount: 220000,
          overtimePayAmount: 47143, totalPayAmount: 267143, note: 'Tăng ca dọn quầy',
        },
      ],
    })

    render(
      <MemoryRouter>
        <EmployeePortalPage />
      </MemoryRouter>,
    )

    expect(screen.getByText('Cổng tra cứu nhân viên')).toBeInTheDocument()
    const staffTab = screen.getByRole('link', { name: /Quản trị & POS/ })
    const employeeTab = screen.getByRole('link', { name: /Cổng nhân viên/ })
    expect(staffTab).toHaveAttribute('href', '/nha-hang/dang-nhap')
    expect(staffTab).not.toHaveAttribute('aria-current')
    expect(employeeTab).toHaveAttribute('aria-current', 'page')
    expect(employeeTab).toHaveAttribute('href', '/nhan-vien')
    expect(screen.getByRole('link', { name: /Về trang chủ/ })).toHaveAttribute('href', '/')

    fireEvent.click(screen.getByRole('button', { name: 'Quên mật khẩu?' }))
    expect(screen.getByRole('status')).toHaveTextContent(/Quản lý chi nhánh/)

    fireEvent.change(screen.getByPlaceholderText(/Nhập mã nhân viên/), { target: { value: 'NV-CN01-001' } })
    fireEvent.change(screen.getByPlaceholderText('••••••'), { target: { value: 'InitPass99' } })
    fireEvent.click(screen.getByRole('button', { name: /Đăng nhập/ }))

    await waitFor(() => expect(loginSpy).toHaveBeenCalledWith('NV-CN01-001', 'InitPass99'))
    expect(await screen.findByText('Đổi mật khẩu lần đầu')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Mật khẩu hiện tại'), { target: { value: 'InitPass99' } })
    fireEvent.change(screen.getByLabelText(/Mật khẩu mới/), { target: { value: 'NewEmpPass88' } })
    fireEvent.change(screen.getByLabelText('Nhập lại mật khẩu mới'), { target: { value: 'NewEmpPass88' } })
    fireEvent.click(screen.getByRole('button', { name: /Lưu mật khẩu/ }))

    await waitFor(() => expect(changePwSpy).toHaveBeenCalledWith('InitPass99', 'NewEmpPass88'))
    expect(await screen.findByText(/Trần Văn An/)).toBeInTheDocument()
    expect(await screen.findByText('Tăng ca dọn quầy')).toBeInTheDocument()
    expect(screen.getAllByText(/707\.143 ₫/).length).toBeGreaterThanOrEqual(2)
    expect(document.querySelector('table.ep-table')).toBeInTheDocument()
    expect(document.querySelector('.ep-period-badge.is-locked')).toBeInTheDocument()
    expect(screen.getByText('Tổng cộng tháng 2026-12')).toBeInTheDocument()
  })
})
