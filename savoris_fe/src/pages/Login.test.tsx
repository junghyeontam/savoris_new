import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Login } from './Login'

const mockLogin = vi.fn()

vi.mock('../auth', () => ({
  STAFF: '/nha-hang',
  useAuth: () => ({ login: mockLogin }),
}))

describe('Login', () => {
  afterEach(cleanup)
  beforeEach(() => vi.clearAllMocks())

  it('renders unified AuthShell with portal switcher, help toggle, and home link', () => {
    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>,
    )

    expect(screen.getByText('SAVORIS')).toBeInTheDocument()
    expect(screen.getByText('Quản trị & Máy trạm vận hành')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Đăng nhập hệ thống' })).toBeInTheDocument()

    const staffTab = screen.getByRole('link', { name: /Quản trị & POS/ })
    const employeeTab = screen.getByRole('link', { name: /Cổng nhân viên/ })
    expect(staffTab).toHaveAttribute('aria-current', 'page')
    expect(staffTab).toHaveAttribute('href', '/nha-hang/dang-nhap')
    expect(employeeTab).not.toHaveAttribute('aria-current')
    expect(employeeTab).toHaveAttribute('href', '/nhan-vien')

    expect(screen.getByRole('link', { name: /Về trang chủ/ })).toHaveAttribute('href', '/')

    fireEvent.click(screen.getByRole('button', { name: 'Quên mật khẩu?' }))
    expect(screen.getByRole('status')).toHaveTextContent(/Quản trị chuỗi hoặc Quản lý cơ sở/)
  })
})
