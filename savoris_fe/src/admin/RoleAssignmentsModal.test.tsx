import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { del, get, post } from '../api/client'
import { RoleAssignmentsModal } from './RoleAssignmentsModal'

vi.mock('../api/client', () => ({
  ApiError: class ApiError extends Error {},
  del: vi.fn(),
  get: vi.fn(),
  post: vi.fn(),
}))

const branches = [
  { id: 1, name: 'Hoàn Kiếm' },
  { id: 2, name: 'Long Biên' },
]

const primary = {
  id: 5, staffId: 7, role: 'WAITER', roleName: 'Phục vụ', scopeType: 'BRANCH', branchId: 1,
  source: 'LEGACY_PRIMARY', status: 'ACTIVE', effective: true, primary: true, validFrom: '2026-01-01T00:00:00',
}
const extra = {
  ...primary, id: 6, role: 'CASHIER', roleName: 'Thu ngân', branchId: 2, source: 'MANUAL', primary: false,
}

describe('RoleAssignmentsModal', () => {
  afterEach(cleanup)
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(get).mockResolvedValue([extra, primary] as never)
    vi.mocked(post).mockResolvedValue({} as never)
    vi.mocked(del).mockResolvedValue({} as never)
  })

  it('lists assignments and only offers revoking non-primary ones', async () => {
    render(<RoleAssignmentsModal staff={{ id: 7, username: 'waiter7' }} branches={branches} chainManager onClose={vi.fn()} />)
    await screen.findByText('Vai trò chính')
    expect(get).toHaveBeenCalledWith('/staff/7/assignments')
    const revoke = screen.getAllByRole('button', { name: 'Thu hồi' })
    expect(revoke).toHaveLength(1)
    fireEvent.click(revoke[0])
    await waitFor(() => expect(del).toHaveBeenCalledWith('/staff/7/assignments/6'))
  })

  it('sends a chain role without a branch', async () => {
    render(<RoleAssignmentsModal staff={{ id: 7, username: 'waiter7' }} branches={branches} chainManager onClose={vi.fn()} />)
    await screen.findByText('Vai trò chính')
    fireEvent.change(screen.getByLabelText('Vai trò'), { target: { value: 'ACCOUNTANT' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cấp vai trò' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/staff/7/assignments',
      { role: 'ACCOUNTANT', branchId: null, validTo: null }))
  })

  it('limits a branch manager to branch-team roles at their own branch', async () => {
    render(<RoleAssignmentsModal staff={{ id: 7, username: 'waiter7' }} branches={branches} chainManager={false}
      manageableBranchId={1} onClose={vi.fn()} />)
    await screen.findByText('Vai trò chính')
    const roles = Array.from((screen.getByLabelText('Vai trò') as HTMLSelectElement).options).map((o) => o.value)
    expect(roles).toEqual(['HOST', 'WAITER', 'CASHIER', 'KITCHEN', 'BAR'])
    const branchOptions = Array.from((screen.getByLabelText('Chi nhánh') as HTMLSelectElement).options).map((o) => o.value)
    expect(branchOptions).toEqual(['1'])
    fireEvent.click(screen.getByRole('button', { name: 'Cấp vai trò' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/staff/7/assignments',
      { role: 'HOST', branchId: 1, validTo: null }))
  })
})
