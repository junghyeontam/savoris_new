import { useCallback, useEffect, useRef, useState } from 'react'
import { get, subscribeEvents } from '../api/client'
import type { OrderManagementResponse } from '../api/types'
import { useAuth } from '../auth'
import { useToast } from '../components/Toast'
import { isChainWide } from '../lib/access'
import { chime, unlockSound } from '../lib/chime'
import { shiftIso, todayIso, vnd } from './shared'

/**
 * Watches incoming takeaway orders awaiting confirmation across the user's authorized scope
 * (whole chain for OWNER so orders in other branches are never missed, own branch for branch staff).
 */
export function useTakeawayWatcher() {
  const { session, can, branchId } = useAuth()
  const toast = useToast()
  const chain = isChainWide(can)
  const watches = Boolean(session) && (can('TAKEAWAY_VIEW') || can('ORDER_VIEW'))
  const [pending, setPending] = useState(0)
  const prevIdsRef = useRef<Set<number> | null>(null)

  useEffect(() => {
    if (watches) unlockSound()
  }, [watches])

  const refresh = useCallback(async () => {
    if (!watches) return
    try {
      const to = todayIso()
      const from = shiftIso(to, -6)
      const q = new URLSearchParams({ from, to, orderType: 'TAKEAWAY' })
      // Chain accounts always watch the entire chain for the sidebar badge
      if (!chain && branchId) q.set('branchId', String(branchId))
      const res = await get<OrderManagementResponse>(`/orders/manage?${q}`)
      const pendingOrders = (res.orders ?? []).filter(
        (o) => o.id != null && (o.status === 'AWAITING_PAYMENT' || o.takeawayStage === 'PENDING'),
      )
      const count = res.summary?.takeawayPending ?? pendingOrders.length
      setPending(count)

      const nextIds = new Set(pendingOrders.map((o) => o.id!))
      if (prevIdsRef.current !== null) {
        const newlyAdded = pendingOrders.filter((o) => !prevIdsRef.current!.has(o.id!))
        if (newlyAdded.length > 0) {
          chime(2)
          const first = newlyAdded[0]
          const who = first.guestName ? ` · ${first.guestName}` : ''
          const amt = first.totalAmount != null ? ` · ${vnd(first.totalAmount)}` : ''
          const extra = newlyAdded.length > 1 ? ` (+${newlyAdded.length - 1} đơn khác)` : ''
          toast(`Đơn mang về mới: ${first.code ?? `#${first.id}`}${who}${amt}${extra}`)
        }
      }
      prevIdsRef.current = nextIds
    } catch {
      // Errors are surfaced on /orders
    }
  }, [watches, chain, branchId, toast])

  const staffId = session?.staff?.id
  useEffect(() => {
    if (!watches || !staffId) {
      setPending(0)
      prevIdsRef.current = null
      return
    }
    void refresh()
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, 20_000)
    const streamPath = chain
      ? '/live/orders/events'
      : branchId
        ? `/live/branches/${branchId}/events`
        : null
    const unsub = streamPath ? subscribeEvents(streamPath, () => { void refresh() }, () => {}) : () => {}
    return () => {
      window.clearInterval(timer)
      unsub()
    }
  }, [watches, staffId, chain, branchId, refresh])

  return pending
}
