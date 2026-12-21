import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GuestDeviceHistorySection } from '../components/GuestDeviceHistorySection'
import {
  clearAllGuestHistory,
  getGuestOrders,
  getGuestReservations,
  removeGuestOrder,
  removeGuestReservation,
  saveGuestOrder,
  saveGuestReservation,
} from './guest-history'

const { mockGet, mockSubscribe } = vi.hoisted(() => ({
  mockGet: vi.fn(),
  mockSubscribe: vi.fn(),
}))

vi.mock('../api/client', () => ({
  get: mockGet,
}))

vi.mock('../api/customer-events', () => ({
  subscribeCustomerEvents: mockSubscribe,
}))

describe('guest-history localStorage store & UI', () => {
  beforeEach(() => {
    localStorage.clear()
    mockGet.mockReset()
    mockSubscribe.mockReset()
    mockSubscribe.mockImplementation(() => () => {})
  })

  it('persists, deduplicates, updates and removes guest reservations & orders in localStorage', () => {
    saveGuestReservation(
      {
        id: 14,
        branchId: 1,
        customerName: 'Vũ Đạt Cường',
        customerPhone: '0769845313',
        reservationDate: '2026-12-21T13:00:00',
        numberOfGuests: 2,
        status: 'PENDING',
      },
      { branchName: 'CN01 · Hoàn Kiếm' },
    )
    saveGuestReservation({
      id: 14,
      branchId: 1,
      customerName: 'Vũ Đạt Cường',
      customerPhone: '0769845313',
      reservationDate: '2026-12-21T13:00:00',
      numberOfGuests: 2,
      status: 'CONFIRMED',
    })

    const resList = getGuestReservations()
    expect(resList).toHaveLength(1)
    expect(resList[0].code).toBe('DB-14')
    expect(resList[0].branchName).toBe('CN01 · Hoàn Kiếm')
    expect(resList[0].status).toBe('CONFIRMED')

    saveGuestOrder(
      {
        token: 'tok-abc-123',
        code: 'B1-261221-0009',
        branchId: 1,
        branchName: 'CN01 · Hoàn Kiếm',
        status: 'AWAITING_PAYMENT',
        takeawayStage: 'PENDING',
        paid: false,
        totalAmount: 102600,
        items: [{ itemName: 'Bún đậu mắm tôm', quantity: 1 }],
      },
    )
    saveGuestOrder({
      token: 'tok-abc-123',
      code: 'B1-261221-0009',
      status: 'OPEN',
      takeawayStage: 'READY_FOR_PICKUP',
      paid: true,
    })

    const orderList = getGuestOrders()
    expect(orderList).toHaveLength(1)
    expect(orderList[0].takeawayStage).toBe('READY_FOR_PICKUP')
    expect(orderList[0].paid).toBe(true)
    expect(orderList[0].itemSummary).toBe('1 × Bún đậu mắm tôm')
    expect(orderList[0].pickupCode).toBe('0009')

    removeGuestReservation(14)
    removeGuestOrder('tok-abc-123')
    expect(getGuestReservations()).toHaveLength(0)
    expect(getGuestOrders()).toHaveLength(0)

    localStorage.setItem('savoris.guest.orders.v1', '{broken-json')
    expect(getGuestOrders()).toEqual([])
    clearAllGuestHistory()
  })

  it('displays saved guest history and refreshes live statuses from public endpoints', async () => {
    saveGuestReservation(
      {
        id: 14,
        branchId: 1,
        customerName: 'Vũ Đạt Cường',
        customerPhone: '0769845313',
        reservationDate: '2026-12-21T13:00:00',
        numberOfGuests: 2,
        status: 'PENDING',
      },
      { branchName: 'CN01 · Hoàn Kiếm' },
    )
    saveGuestOrder({
      token: 'tok-live-1',
      code: 'B1-261221-0010',
      branchName: 'CN01 · Hoàn Kiếm',
      status: 'AWAITING_PAYMENT',
      takeawayStage: 'PENDING',
      paid: false,
      totalAmount: 81000,
      items: [{ itemName: 'Chả giò giòn rụm', quantity: 1 }],
    })

    mockGet.mockImplementation((url: string) => {
      if (url.startsWith('/reservations/guest/14')) {
        return Promise.resolve({
          id: 14,
          branchId: 1,
          customerName: 'Vũ Đạt Cường',
          customerPhone: '0769845313',
          reservationDate: '2026-12-21T13:00:00',
          numberOfGuests: 2,
          status: 'CONFIRMED',
        })
      }
      if (url.startsWith('/public/takeaway-orders/tok-live-1')) {
        return Promise.resolve({
          token: 'tok-live-1',
          code: 'B1-261221-0010',
          status: 'OPEN',
          takeawayStage: 'PREPARING',
          paid: true,
          totalAmount: 81000,
        })
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`))
    })

    render(
      <MemoryRouter>
        <GuestDeviceHistorySection />
      </MemoryRouter>,
    )

    expect(screen.getByText(/DB-14/)).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByText('Đã xác nhận')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('tab', { name: /Đơn mang về/i }))
    expect(screen.getByText(/B1-261221-0010/)).toBeInTheDocument()
    expect(screen.getByText('Đang chế biến')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Theo dõi đơn/i })).toHaveAttribute('href', '/don-mang-ve/tok-live-1')
  })

  it('subscribes to SSE streams and updates reservation status live when cashier confirms', async () => {
    saveGuestReservation(
      {
        id: 15,
        branchId: 1,
        customerName: 'TRAN VAN TAM',
        customerPhone: '0897456312',
        reservationDate: '2026-12-21T17:00:00',
        numberOfGuests: 2,
        status: 'PENDING',
      },
      { branchName: 'CN01 · Hoàn Kiếm' },
    )

    let currentStatus: 'PENDING' | 'CONFIRMED' | 'SEATED' = 'PENDING'
    const listeners = new Map<string, () => void>()

    mockSubscribe.mockImplementation((path: string, onUpdate: () => void, opts?: { onConnection?: (ok: boolean) => void }) => {
      listeners.set(path, onUpdate)
      opts?.onConnection?.(true)
      return () => { listeners.delete(path) }
    })

    mockGet.mockImplementation((url: string) => {
      if (url.startsWith('/reservations/guest/15')) {
        return Promise.resolve({
          id: 15,
          branchId: 1,
          customerName: 'TRAN VAN TAM',
          customerPhone: '0897456312',
          reservationDate: '2026-12-21T17:00:00',
          numberOfGuests: 2,
          status: currentStatus,
        })
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`))
    })

    render(
      <MemoryRouter>
        <GuestDeviceHistorySection />
      </MemoryRouter>,
    )

    expect(screen.getByText('Chờ xác nhận')).toBeInTheDocument()
    const streamPath = '/reservations/guest/15/events?phone=0897456312'
    await waitFor(() => {
      expect(listeners.has(streamPath)).toBe(true)
    })
    expect(screen.getByText(/Trực tiếp/)).toBeInTheDocument()

    // Cashier clicks "Xác nhận" -> backend emits SSE customer-updated -> UI flips live without reload
    currentStatus = 'CONFIRMED'
    listeners.get(streamPath)?.()

    await waitFor(() => {
      expect(screen.getByText('Đã xác nhận')).toBeInTheDocument()
    })
    expect(getGuestReservations()[0].status).toBe('CONFIRMED')
  })
})
