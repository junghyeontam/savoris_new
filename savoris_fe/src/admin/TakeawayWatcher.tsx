import { useCallback, useEffect, useRef, useState } from 'react'
import { get, subscribeEvents } from '../api/client'
import type { OrderManagementResponse } from '../api/types'
import { useAuth } from '../auth'
import { useToast } from '../components/Toast'
import { isChainWide, isWaiter } from '../lib/access'
import { shiftIso, todayIso } from './shared'

/**
 * Watches incoming takeaway orders awaiting confirmation across the user's authorized scope
 * (whole chain for OWNER/ACCOUNTANT so orders in other branches are never missed, own branch for branch staff).
 */
export function useTakeawayWatcher() {
  const { session, can, branchId } = useAuth()
  const toast = useToast()
  const chain = isChainWide(can)
  const watches = Boolean(session) && !isWaiter(can) && (can('TAKEAWAY_VIEW') || can('ORDER_VIEW'))
  const [pending, setPending] = useState(0)
  const prevRef = useRef<number | null>(null)

  const refresh = useCallback(async () => {
    if (!watches) return
    try {
      const to = todayIso()
      const from = shiftIso(to, -6)
      const q = new URLSearchParams({ from, to, orderType: 'TAKEAWAY' })
      // Chain accounts always watch the entire chain for the sidebar badge
      if (!chain && branchId) q.set('branchId', String(branchId))
      const res = await get<OrderManagementResponse>(`/orders/manage?${q}`)
      const count = res.summary?.takeawayPending ?? 0
      setPending(count)
      if (prevRef.current !== null && count > prevRef.current) {
        toast(`Có đơn mang về mới chờ tiếp nhận (${count} đơn chờ)`)
      }
      prevRef.current = count
    } catch {
      // Errors are surfaced on /admin/orders
    }
  }, [watches, chain, branchId, toast])

  const staffId = session?.staff?.id
  useEffect(() => {
    if (!watches || !staffId) {
      setPending(0)
      prevRef.current = null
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
