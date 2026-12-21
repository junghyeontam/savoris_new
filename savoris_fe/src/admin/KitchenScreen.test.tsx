import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { get, put, subscribeEvents } from '../api/client'
import { KitchenScreen } from './KitchenScreen'

vi.mock('../api/client', () => ({
  ApiError: class ApiError extends Error {},
  get: vi.fn(),
  put: vi.fn(),
  subscribeEvents: vi.fn(() => () => {}),
}))
vi.mock('../components/Toast', () => ({ useToast: () => vi.fn() }))
vi.mock('../components/ui/Dialog', () => ({
  promptDialog: vi.fn(async () => 'Hết nước dùng'),
}))
vi.mock('../auth', () => ({
  useAuth: () => ({
    branchId: 1,
    branches: [{ id: 1, code: 'CN01', name: 'Hoàn Kiếm' }],
    role: 'KITCHEN',
    can: (p: string) => ['KITCHEN_VIEW', 'KITCHEN_WORK', 'MENU_VIEW', 'MENU_AVAILABILITY'].includes(p),
  }),
}))

describe('KitchenScreen unified KDS station filter, issues & sold-out controls', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.includes('/queue')) return [] as never
      return { loadPercent: 10, status: 'NORMAL' } as never
    })
    vi.mocked(put).mockResolvedValue({} as never)
  })

  it('always loads KITCHEN-only queue, has no Bar station switcher, and hides BAR drinks', async () => {
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.includes('/queue')) {
        return [
          { itemId: 1, orderId: 1, orderCode: 'B1-1', orderType: 'DINE_IN', tableId: 1, tableName: 'S1', itemName: 'Phở bò', quantity: 1, status: 'PENDING', station: 'KITCHEN', orderedAt: new Date().toISOString() },
          { itemId: 2, orderId: 1, orderCode: 'B1-1', orderType: 'DINE_IN', tableId: 1, tableName: 'S1', itemName: 'Trà đào', quantity: 1, status: 'PENDING', station: 'BAR', orderedAt: new Date().toISOString() },
        ] as never
      }
      return { loadPercent: 10, status: 'NORMAL' } as never
    })

    render(<KitchenScreen />)

    await waitFor(() => expect(get).toHaveBeenCalledWith('/kitchen/branches/1/queue?station=KITCHEN&includeCancelled=true'))
    expect(screen.queryByRole('radio', { name: 'Bar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('radiogroup', { name: 'Trạm' })).not.toBeInTheDocument()
    expect(await screen.findByText(/Phở bò/)).toBeInTheDocument()
    expect(screen.queryByText(/Trà đào/)).not.toBeInTheDocument()
  })

  it('broadcasts DISH_READY via BroadcastChannel when clicking Ra món on COOKING item and renders waitDuration cleanly', async () => {
    const postMessage = vi.fn()
    const close = vi.fn()
    vi.stubGlobal('BroadcastChannel', class {
      postMessage = postMessage
      close = close
    })
    const twoHoursAgo = new Date(Date.now() - 135 * 60_000).toISOString()
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.includes('/queue')) {
        return [{
          itemId: 55,
          orderId: 9,
          orderCode: 'B1-TEST-0009',
          orderType: 'DINE_IN',
          tableId: 4,
          tableName: 'B04',
          itemName: 'Phở bò',
          quantity: 1,
          status: 'COOKING',
          station: 'KITCHEN',
          orderedAt: twoHoursAgo,
        }] as never
      }
      return { loadPercent: 25, status: 'NORMAL' } as never
    })

    render(<KitchenScreen />)
    expect(await screen.findByText(/Bàn B04/)).toBeInTheDocument()
    expect(screen.getByText(/2g 15p/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Nhận' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Ra món/ }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/kitchen/items/55/ready'))
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: 'DISH_READY',
      itemName: 'Phở bò',
      tableName: 'B04',
      tableId: 4,
    }))
    expect(close).toHaveBeenCalled()
  })

  it('marks PENDING item READY directly via Ra món without showing Nhận or calling /start', async () => {
    const postMessage = vi.fn()
    const close = vi.fn()
    vi.stubGlobal('BroadcastChannel', class {
      postMessage = postMessage
      close = close
    })
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.includes('/queue')) {
        return [{
          itemId: 88,
          orderId: 12,
          orderCode: 'B1-TEST-0012',
          orderType: 'DINE_IN',
          tableId: 5,
          tableName: 'S4',
          itemName: 'Bún đậu mắm tôm',
          quantity: 1,
          status: 'PENDING',
          station: 'KITCHEN',
          orderedAt: new Date().toISOString(),
        }] as never
      }
      return { loadPercent: 5, status: 'NORMAL' } as never
    })

    render(<KitchenScreen />)
    expect(await screen.findByText(/Bàn S4/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Nhận' })).not.toBeInTheDocument()
    expect(screen.getByText(/chờ ra món 1/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Ra món/ }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/kitchen/items/88/ready'))
    expect(put).not.toHaveBeenCalledWith('/kitchen/items/88/start')
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: 'DISH_READY',
      itemName: 'Bún đậu mắm tôm',
      tableName: 'S4',
      tableId: 5,
    }))
    expect(close).toHaveBeenCalled()
  })

  it('filters sold-out kitchen menu by search/outOfStock, hides BAR drinks, and blocks toggling outOfStock items', async () => {
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.includes('/queue')) return [] as never
      if (path === '/branches/1/menu') {
        return [
          { menuItemId: 1, name: 'Bún chả', available: true, outOfStock: false, station: 'KITCHEN', needsKitchen: true },
          { menuItemId: 2, name: 'Phở bò', available: false, outOfStock: false, station: 'KITCHEN', needsKitchen: true },
          { menuItemId: 3, name: 'Chả cá', available: false, outOfStock: true, station: 'KITCHEN', needsKitchen: true },
          { menuItemId: 4, name: 'Trà đào', available: false, outOfStock: false, station: 'BAR', needsKitchen: false },
        ] as never
      }
      return { loadPercent: 0, status: 'NORMAL' } as never
    })

    render(<KitchenScreen />)
    expect(await screen.findByRole('button', { name: 'Báo hết món (2)' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Báo hết món/ }))

    expect(await screen.findByRole('button', { name: 'Đang hết (2)' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Trà đào/ })).not.toBeInTheDocument()
    expect(await screen.findByRole('button', { name: /Chả cá/ })).toBeDisabled()
    expect(screen.getByText(/Hết tồn kho · cần nhập kho/)).toBeInTheDocument()

    fireEvent.change(screen.getByRole('searchbox', { name: 'Tìm món báo hết' }), { target: { value: 'phở' } })
    expect(screen.getByRole('button', { name: /Phở bò/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Bún chả/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Phở bò/ }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/branches/1/menu/2/availability', { available: true }))
  })

  it('reloads sold-out menu automatically after reporting OUT_OF_STOCK issue or receiving SSE event', async () => {
    let menuCalls = 0
    const sseListeners: (() => void)[] = []
    vi.mocked(subscribeEvents).mockImplementation((_url, cb) => {
      sseListeners.push(cb)
      return () => {}
    })
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.includes('/queue')) {
        return [{
          itemId: 55, orderId: 9, orderCode: 'B1-0009', orderType: 'DINE_IN',
          tableId: 4, tableName: 'B04', itemName: 'Phở bò', quantity: 1,
          status: 'COOKING', station: 'KITCHEN', orderedAt: new Date().toISOString(),
        }] as never
      }
      if (path === '/branches/1/menu') {
        menuCalls += 1
        return [{ menuItemId: 1, name: 'Phở bò', available: true, outOfStock: false, station: 'KITCHEN' }] as never
      }
      return { loadPercent: 10, status: 'NORMAL' } as never
    })

    render(<KitchenScreen />)
    expect(await screen.findByText('Phở bò')).toBeInTheDocument()
    await waitFor(() => expect(menuCalls).toBeGreaterThanOrEqual(1))
    const initialCalls = menuCalls

    fireEvent.click(screen.getByRole('button', { name: 'Báo sự cố Phở bò' }))
    fireEvent.click(screen.getByRole('button', { name: 'Thiếu nguyên liệu' }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/kitchen/items/55/issue', { type: 'OUT_OF_STOCK', note: null }))
    await waitFor(() => expect(menuCalls).toBeGreaterThan(initialCalls))

    const beforeSse = menuCalls
    sseListeners.forEach((fn) => fn())
    await waitFor(() => expect(menuCalls).toBeGreaterThan(beforeSse))
  })

  it('shows CANCELLED items with ĐÃ HỦY badge, reason, no Ra món button, and dismisses on Đã hiểu', async () => {
    sessionStorage.clear()
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.includes('/queue')) {
        return [{
          itemId: 99,
          orderId: 20,
          orderCode: 'B1-261220-0007',
          orderType: 'DINE_IN',
          tableId: 1,
          tableName: 'S1',
          itemName: 'Bún đậu mắm tôm',
          quantity: 1,
          status: 'CANCELLED',
          cancelReason: 'Khách đổi ý',
          station: 'KITCHEN',
          orderedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }] as never
      }
      return { loadPercent: 0, status: 'NORMAL' } as never
    })

    render(<KitchenScreen />)
    expect(await screen.findByText('ĐÃ HỦY')).toBeInTheDocument()
    expect(screen.getByText(/Thu ngân đã hủy: Khách đổi ý/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Ra món/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Đã hiểu/ }))
    await waitFor(() => expect(screen.queryByText('ĐÃ HỦY')).not.toBeInTheDocument())
  })

  it('lets kitchen confirm or reject VOID_REQUESTED items and broadcasts VOID_DECISION to POS', async () => {
    const postMessage = vi.fn()
    const close = vi.fn()
    vi.stubGlobal('BroadcastChannel', class {
      postMessage = postMessage
      close = close
    })
    vi.mocked(get).mockImplementation(async (path: string) => {
      if (path.includes('/queue')) {
        return [{
          itemId: 105,
          orderId: 30,
          orderCode: 'B1-261221-0008',
          orderType: 'DINE_IN',
          tableId: 5,
          tableName: 'S5',
          itemName: 'Chả giò giòn rụm',
          quantity: 1,
          status: 'VOID_REQUESTED',
          voidReason: 'Khách đổi ý',
          station: 'KITCHEN',
          orderedAt: new Date().toISOString(),
        }] as never
      }
      return { loadPercent: 5, status: 'NORMAL' } as never
    })

    render(<KitchenScreen />)
    expect(await screen.findByText('YÊU CẦU HỦY')).toBeInTheDocument()
    expect(screen.getByText(/Thu ngân báo hủy: Khách đổi ý/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Ra món/ })).not.toBeInTheDocument()

    // Test reject flow with preset reason
    fireEvent.click(screen.getByRole('button', { name: /Từ chối/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Gửi từ chối' }))

    await waitFor(() =>
      expect(put).toHaveBeenCalledWith('/kitchen/items/105/void-decision', {
        approve: false,
        reason: 'Đang chế biến gần xong',
      }),
    )
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: 'VOID_DECISION',
      itemId: 105,
      approve: false,
      reason: 'Đang chế biến gần xong',
      itemName: 'Chả giò giòn rụm',
    }))

    // Test confirm approve flow
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận hủy/ }))
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith('/kitchen/items/105/void-decision', {
        approve: true,
        reason: undefined,
      }),
    )
  })
})
