import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { put } from '../api/client'
import { ChangePassword, passwordProblem } from './ChangePassword'

const logout = vi.fn()
vi.mock('../api/client', () => ({ ApiError: class ApiError extends Error {}, put: vi.fn() }))
vi.mock('../auth', () => ({
  useAuth: () => ({ session: { staff: { id: 9, username: 'thungan1', mustChangePassword: true } }, logout }),
}))

function fill(current: string, next: string, confirm = next) {
  fireEvent.change(screen.getByLabelText('Mật khẩu hiện tại'), { target: { value: current } })
  fireEvent.change(screen.getByLabelText('Mật khẩu mới'), { target: { value: next } })
  fireEvent.change(screen.getByLabelText('Nhập lại mật khẩu mới'), { target: { value: confirm } })
  fireEvent.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }))
}

describe('ChangePassword', () => {
  afterEach(cleanup)
  beforeEach(() => { vi.clearAllMocks(); vi.mocked(put).mockResolvedValue(undefined as never) })

  it('applies the same rule as the server', () => {
    expect(passwordProblem('abc123')).toMatch(/8 ký tự/)
    expect(passwordProblem('abcdefgh')).toMatch(/chữ và số/)
    expect(passwordProblem('thungan1-2026', 'thungan1')).toMatch(/tên đăng nhập/)
    expect(passwordProblem('Fresh2026x', 'thungan1')).toBeNull()
  })

  it('refuses a weak or mismatched password without calling the server', () => {
    render(<ChangePassword />)
    fill('Welcome@123', 'short1')
    expect(screen.getByRole('alert')).toHaveTextContent(/ít nhất 8 ký tự/)
    fill('Welcome@123', 'Fresh2026x', 'Fresh2026y')
    expect(screen.getByRole('alert')).toHaveTextContent(/chưa khớp/)
    expect(put).not.toHaveBeenCalled()
  })

  it('changes the password, then asks to sign in again', async () => {
    render(<ChangePassword />)
    fill('Welcome@123', 'Fresh2026x')
    await waitFor(() => expect(put).toHaveBeenCalledWith('/auth/me/password',
      { currentPassword: 'Welcome@123', newPassword: 'Fresh2026x' }))
    fireEvent.click(await screen.findByRole('button', { name: /Đăng nhập lại/ }))
    expect(logout).toHaveBeenCalled()
  })
})
