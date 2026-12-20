import { useCallback, useEffect, useRef, useState } from 'react'
import { get, subscribeEvents } from '../api/client'
import type { ReservationView } from '../api/admin-types'
import { useAuth } from '../auth'
import { useToast } from '../components/Toast'
import { isChainWide } from '../lib/access'
import { chime, unlockSound } from '../lib/chime'

function formatShortDateTime(iso?: string) {
  if (!iso || iso.length < 16) return ''
  return `${iso.slice(11, 16)} ngày ${iso.slice(8, 10)}/${iso.slice(5, 7)}`
}

/**
 * Watches PENDING table reservations across all dates (not limited to today's filter)
 * so cashiers/managers never miss an upcoming booking that needs confirmation before hold expiry.
 */
export function useReservationWatcher() {
  const { session, can, branchId, branches } = useAuth()
  const toast = useToast()
  const chain = isChainWide(can)
  const watches = Boolean(session) && can('RESERVATION_VIEW')
  const [pending, setPending] = useState(0)
  const prevIdsRef = useRef<Set<number> | null>(null)
  const branchesRef = useRef(branches)
  branchesRef.current = branches
  const branchIdsKey = branches.map((b) => b.id).join(',')

  useEffect(() => {
    if (watches) unlockSound()
  }, [watches])

  const refresh = useCallback(async () => {
    if (!watches) return
    try {
      let rows: ReservationView[] = []
      if (!chain && branchId) {
        rows = await get<ReservationView[]>(`/reservations/branch/${branchId}?status=PENDING`)
      } else if (chain && branchId) {
        rows = await get<ReservationView[]>(`/reservations/branch/${branchId}?status=PENDING`)
      } else if (chain && branchesRef.current.length > 0) {
        const lists = await Promise.all(
          branchesRef.current.map((b) => get<ReservationView[]>(`/reservations/branch/${b.id}?status=PENDING`).catch(() => [] as ReservationView[])),
        )
        rows = lists.flat()
      }

      const valid = rows.filter((r) => r.status === 'PENDING' && r.id != null)
      setPending(valid.length)

      const nextIds = new Set(valid.map((r) => r.id!))
      if (prevIdsRef.current !== null) {
        const newlyAdded = valid.filter((r) => !prevIdsRef.current!.has(r.id!))
        if (newlyAdded.length > 0) {
          chime(2)
          const first = newlyAdded[0]
          const when = formatShortDateTime(first.reservationDate)
          const who = first.customerName ?? `Đặt bàn #${first.id}`
          const extra = newlyAdded.length > 1 ? ` (+${newlyAdded.length - 1} lịch khác)` : ''
          toast(`Đặt bàn mới: ${who}${when ? ` · ${when}` : ''} (${first.numberOfGuests ?? 1} khách)${extra}`)
        }
      }
      prevIdsRef.current = nextIds
    } catch {
      // Errors are surfaced on /admin/reservations
    }
  }, [watches, chain, branchId, branchIdsKey, toast])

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
      ? '/reservations/events'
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
