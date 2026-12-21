import { describe, expect, it } from 'vitest'
import { BRANCH_TEAM, CHAIN_ROLES, MENU, ROLES, ROLE_MATRIX, canFrom, homePath, portalPath, roleBase, type Permission } from './access'

describe('Consolidated 4-role access model', () => {
  it('defines exactly 4 staff roles without WAITER, HOST, BAR, or ACCOUNTANT', () => {
    expect(ROLES).toEqual(['OWNER', 'BRANCH_MANAGER', 'CASHIER', 'KITCHEN'])
    expect(CHAIN_ROLES).toEqual(['OWNER'])
    expect(BRANCH_TEAM).toEqual(['CASHIER', 'KITCHEN'])
    expect(ROLE_MATRIX.map((r) => r.role)).toEqual(['OWNER', 'BRANCH_MANAGER', 'CASHIER', 'KITCHEN'])
  })

  it('routes consolidated CASHIER (Máy POS Quầy) to /thungan/pos and exposes POS + billing routes', () => {
    const cashierPerms: Permission[] = [
      'RESERVATION_VIEW', 'RESERVATION_MANAGE', 'FLOOR_VIEW', 'FLOOR_MANAGE',
      'ORDER_VIEW', 'TAKEAWAY_VIEW', 'TAKEAWAY_MANAGE', 'ORDER_TAKE', 'VOID_REQUEST', 'SERVE',
      'MENU_VIEW', 'PRICE_VIEW',
      'PAYMENT_VIEW', 'PAYMENT_TAKE', 'DISCOUNT_APPLY', 'REFUND_REQUEST', 'CASH_SESSION',
      'CUSTOMER_MANAGE', 'SUPPORT_HANDLE',
    ]
    const can = canFrom(cashierPerms)
    expect(roleBase('OWNER')).toBe('/admin')
    expect(roleBase('BRANCH_MANAGER')).toBe('/quanly')
    expect(roleBase('CASHIER')).toBe('/thungan')
    expect(roleBase('KITCHEN')).toBe('/bep')
    expect(homePath(can, 'CASHIER')).toBe('/thungan/pos')
    expect(homePath(canFrom(['DASHBOARD_VIEW']), 'BRANCH_MANAGER')).toBe('/quanly/overview')
    expect(homePath(canFrom(['KITCHEN_WORK']), 'KITCHEN')).toBe('/bep/kitchen')
    const paths = MENU.filter((m) => m.show(can)).map((m) => portalPath(m.to, 'CASHIER'))
    expect(paths).toEqual([
      '/thungan/pos', '/thungan/orders', '/thungan/reservations', '/thungan/floor', '/thungan/billing',
      '/thungan/support', '/thungan/customers',
    ])
  })

  it('does not expose /admin/shifts or /admin/my-shifts to any role', () => {
    expect(MENU.some((m) => m.to === '/admin/shifts' || m.to === '/admin/my-shifts')).toBe(false)
  })

  it('exposes /admin/billing, /admin/stock, /admin/hr, and /admin/customers to OWNER', () => {
    const ownerCan = canFrom([
      'CHAIN_SCOPE', 'DASHBOARD_VIEW', 'REPORT_VIEW', 'REPORT_EXPORT',
      'RESERVATION_VIEW', 'FLOOR_VIEW', 'ORDER_VIEW', 'TAKEAWAY_VIEW', 'APPROVAL_VIEW', 'KITCHEN_VIEW',
      'MENU_VIEW', 'MENU_MANAGE', 'PRICE_VIEW', 'PAYMENT_VIEW', 'PAYMENT_SETTINGS',
      'BRANCH_MANAGE', 'BRANCH_SETTINGS', 'STAFF_VIEW', 'STAFF_MANAGE', 'AUDIT_VIEW',
      'CUSTOMER_MANAGE', 'HR_VIEW', 'HR_PERIOD_UNLOCK',
    ])
    expect(homePath(ownerCan)).toBe('/admin/overview')
    expect(MENU.find((m) => m.to === '/admin/billing')?.show(ownerCan)).toBe(true)
    expect(MENU.find((m) => m.to === '/admin/stock')?.show(ownerCan)).toBe(true)
    expect(MENU.find((m) => m.to === '/admin/hr')?.show(ownerCan)).toBe(true)
    expect(MENU.find((m) => m.to === '/admin/customers')?.show(ownerCan)).toBe(true)
  })
})
