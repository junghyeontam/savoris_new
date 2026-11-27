import { useCallback, useEffect, useRef, useState } from 'react'
import { get, subscribeEvents } from '../api/client'
import type { ApprovalResponse } from '../api/admin-types'
import { useAuth } from '../auth'
import { useToast } from '../components/Toast'
import { APPROVAL_TYPE_LABEL, approvalDone } from '../lib/access'

/**
 * Keeps an eye on approvals: the manager hears about new requests (badge + toast, fine on a phone),
 * the waiter or cashier hears when their request was approved or rejected.
 * Returns the number of requests waiting for this account's decision.
 */
export function useApprovalWatcher() {
  const { session, can, branchId } = useAuth()
  const toast = useToast()
  const decides = can('APPROVAL_DECIDE')
  const asks = can('VOID_REQUEST') || can('DISCOUNT_APPLY') || can('REFUND_REQUEST')
  const [pending, setPending] = useState(0)
  const seenPending = useRef<Set<number> | null>(null)
  const seenMine = useRef<Map<number, string> | null>(null)

  const refresh = useCallback(async () => {
    if (decides) {
      try {
        const rows = await get<ApprovalResponse[]>('/approvals')
        setPending(rows.length)
        const ids = new Set(rows.map((r) => r.id))
        if (seenPending.current) {
          const fresh = rows.filter((r) => !seenPending.current!.has(r.id))
          if (fresh.length) {
            const r = fresh[0]
            toast(`Yêu cầu duyệt mới: ${APPROVAL_TYPE_LABEL[r.type]} · ${r.requestedByName ?? ''}${fresh.length > 1 ? ` (+${fresh.length - 1})` : ''}`)
          }
        }
        seenPending.current = ids
      } catch { /* the queue page shows errors */ }
    }
    if (asks) {
      try {
        const rows = await get<ApprovalResponse[]>('/approvals/mine')
        if (seenMine.current) {
          for (const r of rows) {
            const before = seenMine.current.get(r.id)
            if (before === 'PENDING' && r.status !== 'PENDING') {
              // Approved and carried out, approved but impossible to carry out, or rejected
              const outcome = approvalDone(r.status) ? 'đã được duyệt' : r.status === 'FAILED' ? `được duyệt nhưng không thực hiện được${r.executionResult ? ` (${r.executionResult})` : ''}` : 'bị từ chối'
              toast(`${APPROVAL_TYPE_LABEL[r.type]} ${r.orderCode ?? ''}: ${outcome}${r.decisionNote ? ` · ${r.decisionNote}` : ''}`, !approvalDone(r.status))
            }
          }
        }
        seenMine.current = new Map(rows.map((r) => [r.id, r.status]))
      } catch { /* shown where requests are listed */ }
    }
  }, [decides, asks, toast])

  const staffId = session?.staff?.id
  useEffect(() => {
    if (!staffId || (!decides && !asks)) return
    void refresh()
    // Branch live stream already publishes approval updates, so reuse it instead of opening a second SSE connection
    const path = branchId ? `/live/branches/${branchId}/events` : '/approvals/events'
    return subscribeEvents(path, () => { void refresh() }, () => {})
  }, [staffId, decides, asks, branchId, refresh])

  return pending
}
