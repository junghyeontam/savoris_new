import { useEffect, useState } from 'react'
import { resolvePublicBranch } from '../api/site'
import type { BranchMenuItemResponse, PublicBranchResponse } from '../api/types'

export interface TakeawayCartBranch {
  id: number
  code: string
  slug: string
  name: string
  address?: string
  city?: string
  transferAvailable?: boolean
  acceptingTakeaway?: boolean
}

export interface TakeawayCartItem {
  menuItemId: number
  name: string
  categoryName?: string
  imageUrl?: string
  unit?: string
  price: number
  quantity: number
  notes: string
  available: boolean
  unavailableReason?: string
}

export interface TakeawayCartState {
  branch: TakeawayCartBranch | null
  items: TakeawayCartItem[]
  orderNote: string
  promotionCode: string
  pickupMode: 'ASAP' | 'SCHEDULED'
  pickupTime: string
}

export interface BranchSyncReport {
  unavailableNames: string[]
  priceChanges: { name: string; oldPrice: number; newPrice: number }[]
}

const STORAGE_KEY = 'savoris.takeawayCart.v1'
const BRANCH_SESSION_KEY = 'savoris.takeawayBranch'

const EMPTY_CART: TakeawayCartState = {
  branch: null,
  items: [],
  orderNote: '',
  promotionCode: '',
  pickupMode: 'ASAP',
  pickupTime: '',
}

const listeners = new Set<(state: TakeawayCartState) => void>()

export function branchSlugOf(branch: Pick<PublicBranchResponse, 'slug' | 'code'>): string {
  if (branch.slug) return branch.slug.toLowerCase()
  return (branch.code ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

export function toCartBranch(b: PublicBranchResponse): TakeawayCartBranch {
  const clean = resolvePublicBranch(b)
  return {
    id: clean.id!,
    code: clean.code ?? '',
    slug: branchSlugOf(clean),
    name: clean.name ?? '',
    address: clean.address,
    city: clean.city,
    transferAvailable: clean.transferAvailable,
    acceptingTakeaway: clean.acceptingTakeaway,
  }
}

function readFromStorage(): TakeawayCartState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...EMPTY_CART, items: [] }
    const parsed = JSON.parse(raw) as Partial<TakeawayCartState>
    return {
      branch: parsed.branch && parsed.branch.id ? resolvePublicBranch(parsed.branch) : null,
      items: Array.isArray(parsed.items)
        ? parsed.items
            .filter((i) => i && typeof i.menuItemId === 'number' && Number(i.quantity) > 0)
            .map((i) => ({
              menuItemId: i.menuItemId,
              name: String(i.name ?? ''),
              categoryName: i.categoryName,
              imageUrl: i.imageUrl,
              unit: i.unit,
              price: Number(i.price ?? 0),
              quantity: Math.max(1, Math.floor(Number(i.quantity ?? 1))),
              notes: String(i.notes ?? ''),
              available: i.available !== false,
              unavailableReason: i.unavailableReason,
            }))
        : [],
      orderNote: String(parsed.orderNote ?? ''),
      promotionCode: String(parsed.promotionCode ?? ''),
      pickupMode: parsed.pickupMode === 'SCHEDULED' ? 'SCHEDULED' : 'ASAP',
      pickupTime: String(parsed.pickupTime ?? ''),
    }
  } catch {
    return { ...EMPTY_CART, items: [] }
  }
}

let currentCart: TakeawayCartState = readFromStorage()

function commit(next: TakeawayCartState) {
  currentCart = next
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    if (next.branch?.id) {
      sessionStorage.setItem(BRANCH_SESSION_KEY, String(next.branch.id))
    }
  } catch {
    // ignore storage quota / private mode restrictions
  }
  listeners.forEach((fn) => fn(next))
}

export function getTakeawayCart(): TakeawayCartState {
  return currentCart
}

export function onTakeawayCartChange(listener: (state: TakeawayCartState) => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useTakeawayCart(): TakeawayCartState {
  const [state, setState] = useState<TakeawayCartState>(() => getTakeawayCart())
  useEffect(() => {
    setState(getTakeawayCart())
    return onTakeawayCartChange(setState)
  }, [])
  return state
}

export function setCartBranch(branch: TakeawayCartBranch | null) {
  commit({ ...currentCart, branch })
}

export function addItemToCart(
  branch: TakeawayCartBranch,
  item: Omit<TakeawayCartItem, 'available' | 'unavailableReason'>,
) {
  const existingIndex = currentCart.items.findIndex((x) => x.menuItemId === item.menuItemId)
  let nextItems: TakeawayCartItem[]
  if (existingIndex >= 0) {
    nextItems = currentCart.items.map((x, idx) =>
      idx === existingIndex
        ? {
            ...x,
            name: item.name,
            imageUrl: item.imageUrl ?? x.imageUrl,
            unit: item.unit ?? x.unit,
            price: item.price,
            quantity: x.quantity + Math.max(1, item.quantity),
            notes: item.notes.trim() ? item.notes.trim() : x.notes,
            available: true,
            unavailableReason: undefined,
          }
        : x,
    )
  } else {
    nextItems = [
      ...currentCart.items,
      {
        ...item,
        quantity: Math.max(1, item.quantity),
        notes: item.notes.trim(),
        available: true,
      },
    ]
  }
  commit({ ...currentCart, branch, items: nextItems })
}

export function updateCartItemQty(menuItemId: number, delta: number) {
  const nextItems = currentCart.items
    .map((x) => (x.menuItemId === menuItemId ? { ...x, quantity: x.quantity + delta } : x))
    .filter((x) => x.quantity > 0)
  commit({ ...currentCart, items: nextItems })
}

export function setCartItemQty(menuItemId: number, quantity: number) {
  const nextItems = quantity <= 0
    ? currentCart.items.filter((x) => x.menuItemId !== menuItemId)
    : currentCart.items.map((x) => (x.menuItemId === menuItemId ? { ...x, quantity } : x))
  commit({ ...currentCart, items: nextItems })
}

export function updateCartItemNotes(menuItemId: number, notes: string) {
  commit({
    ...currentCart,
    items: currentCart.items.map((x) => (x.menuItemId === menuItemId ? { ...x, notes } : x)),
  })
}

export function removeCartItem(menuItemId: number) {
  commit({
    ...currentCart,
    items: currentCart.items.filter((x) => x.menuItemId !== menuItemId),
  })
}

export function setCartMeta(patch: Partial<Pick<TakeawayCartState, 'orderNote' | 'promotionCode' | 'pickupMode' | 'pickupTime'>>) {
  commit({ ...currentCart, ...patch })
}

export function clearTakeawayCart(keepBranch = true) {
  commit({
    ...EMPTY_CART,
    branch: keepBranch ? currentCart.branch : null,
    items: [],
  })
}

/**
 * Reconciles every item in the cart against a branch's live menu from Backend.
 * Never silently wipes the cart: marks unavailable items clearly and updates live branch prices.
 */
export function syncCartWithBranchMenu(
  branch: TakeawayCartBranch,
  liveMenu: BranchMenuItemResponse[],
): BranchSyncReport {
  const byId = new Map<number, BranchMenuItemResponse>()
  for (const m of liveMenu) {
    if (m.menuItemId != null) byId.set(m.menuItemId, m)
  }
  const unavailableNames: string[] = []
  const priceChanges: { name: string; oldPrice: number; newPrice: number }[] = []

  const nextItems = currentCart.items.map((item) => {
    const live = byId.get(item.menuItemId)
    if (!live) {
      unavailableNames.push(item.name)
      return { ...item, available: false, unavailableReason: 'Không bán tại chi nhánh này' }
    }
    if (live.takeawayAvailable === false) {
      unavailableNames.push(item.name)
      return { ...item, available: false, unavailableReason: 'Chỉ phục vụ tại bàn, không bán mang về' }
    }
    const isAvail = live.available !== false && !live.outOfStock
    const livePrice = Number(live.price ?? item.price)
    if (livePrice !== item.price) {
      priceChanges.push({ name: item.name, oldPrice: item.price, newPrice: livePrice })
    }
    if (!isAvail) {
      unavailableNames.push(item.name)
      return {
        ...item,
        price: livePrice,
        name: live.name ?? item.name,
        imageUrl: live.imageUrl ?? item.imageUrl,
        unit: live.unit ?? item.unit,
        available: false,
        unavailableReason: 'Tạm hết tại chi nhánh này',
      }
    }
    return {
      ...item,
      price: livePrice,
      name: live.name ?? item.name,
      imageUrl: live.imageUrl ?? item.imageUrl,
      unit: live.unit ?? item.unit,
      available: true,
      unavailableReason: undefined,
    }
  })

  commit({ ...currentCart, branch, items: nextItems })
  return { unavailableNames, priceChanges }
}

export function cartTotals(state: TakeawayCartState) {
  const validItems = state.items.filter((i) => i.available)
  const totalCount = state.items.reduce((n, i) => n + i.quantity, 0)
  const validCount = validItems.reduce((n, i) => n + i.quantity, 0)
  const subtotal = validItems.reduce((s, i) => s + i.quantity * i.price, 0)
  return { totalCount, validCount, subtotal, hasUnavailable: state.items.some((i) => !i.available) }
}
