import { describe, expect, it } from 'vitest'
import { can, homeFor } from './auth'

describe('role routes and capabilities', () => {
  it('routes each of the 4 consolidated roles to its own landing page', () => {
    expect(homeFor('OWNER')).toBe('/admin/overview')
    expect(homeFor('BRANCH_MANAGER')).toBe('/quanly/overview')
    expect(homeFor('CASHIER')).toBe('/thungan/pos')
    expect(homeFor('KITCHEN')).toBe('/bep/kitchen')
  })

  it('only OWNER edits branch data and only management sees staff administration', () => {
    expect(can.branchAdmin('OWNER')).toBe(true)
    expect(can.branchAdmin('BRANCH_MANAGER')).toBe(false)
    expect(can.manage('BRANCH_MANAGER')).toBe(true)
    expect(can.manage('KITCHEN')).toBe(false)
    expect(can.pos('CASHIER')).toBe(true)
  })
})
