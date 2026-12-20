import { ApiError, apiUrl } from './client'
import type { ErrorResponse } from './types'

export interface CustomerProfile {
  id: number
  fullName?: string
  phone: string
  email?: string
  points: number
  totalSpent: number
  tier: 'BRONZE' | 'SILVER' | 'GOLD' | 'PLATINUM'
  earnMultiplier: number
  nextTier?: 'BRONZE' | 'SILVER' | 'GOLD' | 'PLATINUM' | null
  spendToNextTier: number
  registeredBranchId?: number | null
  registeredBranchName?: string | null
  hasAccount?: boolean
  lastLoginAt?: string | null
  createdAt?: string
}

export interface CustomerSession {
  accessToken: string
  customer: CustomerProfile
}

export interface CustomerReservationSummary {
  id: number
  branchId: number
  branchName: string
  reservedAt: string
  guestCount: number
  status: string
  note?: string
  statusReason?: string
  tableName?: string
  holdExpiresAt?: string
}

export interface CustomerOrderSummary {
  id: number
  code: string
  branchId: number
  branchName: string
  orderType: string
  status: string
  takeawayStage?: string | null
  pickupAt?: string | null
  payMethod?: string | null
  paid?: boolean
  publicToken?: string | null
  cancelReason?: string | null
  canCancel?: boolean
  openedAt: string
  totalAmount: number
  items: { menuItemId: number; itemName: string; quantity: number; amount: number; status?: string; notes?: string }[]
}

export interface DishRatingSummary {
  count: number
  average: number
}

export interface DishReviewView {
  id: number
  menuItemId: number
  dishName: string
  customerId: number
  customerName: string
  rating: number
  comment?: string
  verifiedPurchase: boolean
  hidden: boolean
  createdAt: string
  updatedAt: string
}

export interface DishReviewFeed {
  menuItemId: number
  count: number
  average: number
  reviews: DishReviewView[]
}

const STORAGE_KEY = 'savoris.customer'
const listeners = new Set<(session: CustomerSession | null) => void>()

export function loadCustomerSession(): CustomerSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as CustomerSession
    return parsed?.accessToken && parsed?.customer?.id ? parsed : null
  } catch {
    return null
  }
}

let currentSession: CustomerSession | null = loadCustomerSession()

export function getCustomerSession(): CustomerSession | null {
  return currentSession
}

export function saveCustomerSession(next: CustomerSession | null) {
  try {
    if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore private storage restrictions
  }
  currentSession = next
  listeners.forEach((fn) => fn(next))
}

export function onCustomerSessionChange(listener: (session: CustomerSession | null) => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

async function request<T>(method: string, path: string, body?: unknown, auth = false): Promise<T> {
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (auth && currentSession?.accessToken) {
    headers.Authorization = `Bearer ${currentSession.accessToken}`
  }
  const res = await fetch(apiUrl(path), {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  let parsed: unknown = undefined
  if (text) {
    try { parsed = JSON.parse(text) } catch { parsed = undefined }
  }
  if (!res.ok) {
    const errBody = parsed as ErrorResponse | undefined
    if (auth && res.status === 401 && errBody?.code !== 'INVALID_CREDENTIALS') {
      saveCustomerSession(null)
    }
    throw new ApiError(res.status, errBody)
  }
  return parsed as T
}

export async function customerRegister(payload: { phone: string; fullName: string; email?: string; password: string }) {
  const res = await request<CustomerSession>('POST', '/customer/auth/register', payload)
  saveCustomerSession(res)
  return res
}

export async function customerLogin(payload: { phone: string; password: string }) {
  const res = await request<CustomerSession>('POST', '/customer/auth/login', payload)
  saveCustomerSession(res)
  return res
}

export function customerLogout() {
  saveCustomerSession(null)
}

export async function fetchCustomerMe() {
  const profile = await request<CustomerProfile>('GET', '/customer/me', undefined, true)
  if (currentSession) saveCustomerSession({ ...currentSession, customer: profile })
  return profile
}

export async function updateCustomerMe(payload: { fullName: string; email?: string }) {
  const profile = await request<CustomerProfile>('PUT', '/customer/me', payload, true)
  if (currentSession) saveCustomerSession({ ...currentSession, customer: profile })
  return profile
}

export async function changeCustomerPassword(payload: { currentPassword: string; newPassword: string }) {
  await request<void>('PUT', '/customer/me/password', payload, true)
}

export function fetchMyReservations() {
  return request<CustomerReservationSummary[]>('GET', '/customer/me/reservations', undefined, true)
}

export function cancelMyReservation(reservationId: number, reason?: string) {
  return request<CustomerReservationSummary>('PUT', `/customer/me/reservations/${reservationId}/cancel`, { reason: reason || undefined }, true)
}

export function fetchMyOrders() {
  return request<CustomerOrderSummary[]>('GET', '/customer/me/orders', undefined, true)
}

export function cancelMyOrder(orderId: number, reason?: string) {
  return request<CustomerOrderSummary>('PUT', `/customer/me/orders/${orderId}/cancel`, { reason: reason || undefined }, true)
}

export async function placeCustomerTakeawayOrder<T>(body: unknown, idempotencyKey?: string): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (currentSession?.accessToken) {
    headers.Authorization = `Bearer ${currentSession.accessToken}`
  }
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey
  }
  const res = await fetch(apiUrl('/public/takeaway-orders'), {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
  const text = await res.text()
  let parsed: unknown = undefined
  if (text) {
    try { parsed = JSON.parse(text) } catch { parsed = undefined }
  }
  if (!res.ok) {
    throw new ApiError(res.status, parsed as ErrorResponse | undefined)
  }
  return parsed as T
}

export function fetchReviewSummary() {
  return request<Record<string, DishRatingSummary>>('GET', '/public/reviews/summary')
}

export function fetchDishReviews(menuItemId: number) {
  return request<DishReviewFeed>('GET', `/public/reviews/dish/${menuItemId}`)
}

export function fetchEligibleReviewDishIds() {
  return request<number[]>('GET', '/customer/reviews/eligible-dishes', undefined, true)
}

export function fetchMyReviews() {
  return request<DishReviewView[]>('GET', '/customer/reviews/mine', undefined, true)
}

export function submitDishReview(payload: { menuItemId: number; rating: number; comment?: string }) {
  return request<DishReviewView>('POST', '/customer/reviews', payload, true)
}

export function deleteDishReview(reviewId: number) {
  return request<void>('DELETE', `/customer/reviews/${reviewId}`, undefined, true)
}
