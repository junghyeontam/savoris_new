import { describe, expect, it } from 'vitest'
import { BRANCH_TEAM, CHAIN_ROLES, MENU, ROLES, ROLE_MATRIX, canFrom, homePath, type Permission } from './access'

describe('Consolidated 5-role access model', () => {
  it('defines exactly 5 staff roles without HOST, BAR, or ACCOUNTANT', () => {
    expect(ROLES).toEqual(['OWNER', 'BRANCH_MANAGER', 'CASHIER', 'WAITER', 'KITCHEN'])
    expect(CHAIN_ROLES).toEqual(['OWNER'])
    expect(BRANCH_TEAM).toEqual(['CASHIER', 'WAITER', 'KITCHEN'])
    expect(ROLE_MATRIX.map((r) => r.role)).toEqual(['OWNER', 'BRANCH_MANAGER', 'CASHIER', 'WAITER', 'KITCHEN'])
  })

  it('routes merged CASHIER (holding both PAYMENT_TAKE and RESERVATION_MANAGE) to /admin/billing', () => {
    const cashierPerms: Permission[] = [
      'RESERVATION_VIEW', 'RESERVATION_MANAGE', 'FLOOR_VIEW', 'FLOOR_MANAGE', 'TABLE_ASSIGN',
      'ORDER_VIEW', 'TAKEAWAY_VIEW', 'TAKEAWAY_MANAGE', 'MENU_VIEW', 'PRICE_VIEW',
      'PAYMENT_VIEW', 'PAYMENT_TAKE', 'DISCOUNT_APPLY', 'REFUND_REQUEST', 'CASH_SESSION',
      'CUSTOMER_MANAGE', 'SUPPORT_HANDLE',
    ]
    const can = canFrom(cashierPerms)
    expect(homePath(can)).toBe('/admin/billing')
    const paths = MENU.filter((m) => m.show(can)).map((m) => m.to)
    expect(paths).toEqual([
      '/admin/orders', '/admin/reservations', '/admin/floor', '/admin/billing',
      '/admin/my-shifts', '/admin/support', '/admin/customers',
    ])
  })

  it('exposes /admin/billing directly to OWNER (replacing ACCOUNTANT)', () => {
    const ownerCan = canFrom([
      'CHAIN_SCOPE', 'DASHBOARD_VIEW', 'REPORT_VIEW', 'REPORT_EXPORT',
      'RESERVATION_VIEW', 'FLOOR_VIEW', 'ORDER_VIEW', 'TAKEAWAY_VIEW', 'APPROVAL_VIEW', 'KITCHEN_VIEW',
      'MENU_VIEW', 'MENU_MANAGE', 'PRICE_VIEW', 'PAYMENT_VIEW', 'PAYMENT_SETTINGS',
      'BRANCH_MANAGE', 'BRANCH_SETTINGS', 'STAFF_VIEW', 'STAFF_MANAGE', 'AUDIT_VIEW',
    ])
    expect(homePath(ownerCan)).toBe('/admin/overview')
    expect(MENU.find((m) => m.to === '/admin/billing')?.show(ownerCan)).toBe(true)
  })
})
