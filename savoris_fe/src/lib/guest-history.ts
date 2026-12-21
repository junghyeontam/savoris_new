import { useEffect, useState } from 'react'
import type { ReservationResponse, WebTakeawayResponse } from '../api/types'

const ORDERS_KEY = 'savoris.guest.orders.v1'
const RESERVATIONS_KEY = 'savoris.guest.reservations.v1'
const CHANGE_EVENT = 'savoris-guest-history-change'
const MAX_ENTRIES = 50

export interface GuestOrderRecord {
  token: string
  code: string
  branchId?: number
  branchName?: string
  status?: string
  takeawayStage?: string
  payMethod?: string
  paid?: boolean
  totalAmount?: number
  pickupCode?: string
  pickupAt?: string
  customerName?: string
  customerPhone?: string
  itemSummary?: string
  itemCount?: number
  cancelReason?: string
  createdAt: string
  updatedAt: string
}

export interface GuestReservationRecord {
  id: number
  code: string
  branchId?: number
  branchName?: string
  branchAddress?: string
  reservationDate: string
  numberOfGuests: number
  customerName?: string
  customerPhone: string
  notes?: string
  status?: string
  statusReason?: string
  createdAt: string
  updatedAt: string
}

function safeRead<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as T[]) : []
  } catch {
    return []
  }
}

function safeWrite<T>(key: string, rows: T[]) {
  try {
    if (rows.length === 0) {
      localStorage.removeItem(key)
    } else {
      localStorage.setItem(key, JSON.stringify(rows.slice(0, MAX_ENTRIES)))
    }
  } catch {
    // ignore storage quota / private-mode errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(CHANGE_EVENT))
  }
}

export function formatGuestOrderItems(items?: { itemName?: string; menuItemName?: string; quantity?: number; status?: string }[]): {
  summary: string
  count: number
} {
  if (!Array.isArray(items) || items.length === 0) return { summary: '', count: 0 }
  const live = items.filter((i) => i.status !== 'CANCELLED')
  const source = live.length > 0 ? live : items
  const count = source.reduce((sum, i) => sum + (i.quantity ?? 1), 0)
  const parts = source
    .slice(0, 3)
    .map((i) => `${i.quantity ?? 1} × ${i.itemName || i.menuItemName || 'Món ăn'}`)
  const summary = source.length > 3 ? `${parts.join(', ')} và ${source.length - 3} món khác` : parts.join(', ')
  return { summary, count }
}

export function getGuestOrders(): GuestOrderRecord[] {
  return safeRead<GuestOrderRecord>(ORDERS_KEY).filter((r) => Boolean(r && typeof r.token === 'string' && r.token))
}

export function saveGuestOrder(order: WebTakeawayResponse, extra?: { branchName?: string; itemSummary?: string; itemCount?: number; customerPhone?: string }): GuestOrderRecord | null {
  if (!order.token) return null
  const now = new Date().toISOString()
  const existing = getGuestOrders()
  const prev = existing.find((o) => o.token === order.token)
  const computedItems = formatGuestOrderItems(order.items)
  const resolvedCode = order.code || prev?.code || order.token.slice(0, 8).toUpperCase()
  const digits = resolvedCode.match(/(\d{4})$/)?.[1]
  const next: GuestOrderRecord = {
    token: order.token,
    code: resolvedCode,
    branchId: order.branchId ?? prev?.branchId,
    branchName: extra?.branchName || order.branchName || prev?.branchName,
    status: order.status ?? prev?.status,
    takeawayStage: order.takeawayStage ?? prev?.takeawayStage,
    payMethod: order.payMethod ?? prev?.payMethod,
    paid: order.paid ?? prev?.paid,
    totalAmount: order.totalAmount ?? prev?.totalAmount,
    pickupCode: digits ?? prev?.pickupCode,
    pickupAt: order.pickupAt ?? prev?.pickupAt,
    customerName: order.guestName ?? prev?.customerName,
    customerPhone: extra?.customerPhone ?? prev?.customerPhone,
    itemSummary: extra?.itemSummary || computedItems.summary || prev?.itemSummary,
    itemCount: extra?.itemCount ?? (computedItems.count > 0 ? computedItems.count : prev?.itemCount),
    cancelReason: order.cancelReason ?? prev?.cancelReason,
    createdAt: order.createdAt || prev?.createdAt || now,
    updatedAt: now,
  }
  const merged = [next, ...existing.filter((o) => o.token !== order.token)]
  safeWrite(ORDERS_KEY, merged)
  return next
}

export function removeGuestOrder(token: string) {
  const existing = getGuestOrders()
  safeWrite(ORDERS_KEY, existing.filter((o) => o.token !== token))
}

export function clearGuestOrders() {
  safeWrite(ORDERS_KEY, [])
}

export function getGuestReservations(): GuestReservationRecord[] {
  return safeRead<GuestReservationRecord>(RESERVATIONS_KEY).filter((r) => Boolean(r && typeof r.id === 'number'))
}

export function saveGuestReservation(
  reservation: ReservationResponse,
  extra?: {
    branchName?: string
    branchAddress?: string
    fallbackDate?: string
    fallbackGuests?: number
    fallbackName?: string
    fallbackPhone?: string
    fallbackNotes?: string
  },
): GuestReservationRecord | null {
  if (typeof reservation.id !== 'number') return null
  const now = new Date().toISOString()
  const existing = getGuestReservations()
  const prev = existing.find((r) => r.id === reservation.id)
  const next: GuestReservationRecord = {
    id: reservation.id,
    code: `DB-${reservation.id}`,
    branchId: reservation.branchId ?? prev?.branchId,
    branchName: extra?.branchName || prev?.branchName,
    branchAddress: extra?.branchAddress || prev?.branchAddress,
    reservationDate: reservation.reservationDate || extra?.fallbackDate || prev?.reservationDate || now,
    numberOfGuests: reservation.numberOfGuests ?? extra?.fallbackGuests ?? prev?.numberOfGuests ?? 2,
    customerName: reservation.customerName || extra?.fallbackName || prev?.customerName,
    customerPhone: reservation.customerPhone || extra?.fallbackPhone || prev?.customerPhone || '',
    notes: reservation.notes ?? extra?.fallbackNotes ?? prev?.notes,
    status: reservation.status ?? prev?.status ?? 'PENDING',
    statusReason: reservation.statusReason ?? prev?.statusReason,
    createdAt: reservation.createdAt || prev?.createdAt || now,
    updatedAt: now,
  }
  const merged = [next, ...existing.filter((r) => r.id !== reservation.id)]
  safeWrite(RESERVATIONS_KEY, merged)
  return next
}

export function removeGuestReservation(id: number) {
  const existing = getGuestReservations()
  safeWrite(RESERVATIONS_KEY, existing.filter((r) => r.id !== id))
}

export function clearGuestReservations() {
  safeWrite(RESERVATIONS_KEY, [])
}

export function clearAllGuestHistory() {
  clearGuestOrders()
  clearGuestReservations()
}

export function useGuestHistory(): {
  orders: GuestOrderRecord[]
  reservations: GuestReservationRecord[]
  totalCount: number
} {
  const [state, setState] = useState(() => {
    const orders = getGuestOrders()
    const reservations = getGuestReservations()
    return { orders, reservations, totalCount: orders.length + reservations.length }
  })

  useEffect(() => {
    const sync = () => {
      const orders = getGuestOrders()
      const reservations = getGuestReservations()
      setState({ orders, reservations, totalCount: orders.length + reservations.length })
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === ORDERS_KEY || e.key === RESERVATIONS_KEY) {
        sync()
      }
    }
    window.addEventListener(CHANGE_EVENT, sync)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  return state
}
