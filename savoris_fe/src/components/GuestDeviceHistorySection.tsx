import { CalendarDays, ExternalLink, ReceiptText, RefreshCw, ShoppingBag, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { get } from '../api/client'
import { subscribeCustomerEvents } from '../api/customer-events'
import type { ReservationResponse, WebTakeawayResponse } from '../api/types'
import { confirmDialog } from './ui/Dialog'
import { RESERVATION_STATUS_LABEL } from '../lib/access'
import { money } from '../lib/format'
import {
  clearAllGuestHistory,
  getGuestOrders,
  getGuestReservations,
  removeGuestOrder,
  removeGuestReservation,
  saveGuestOrder,
  saveGuestReservation,
  useGuestHistory,
} from '../lib/guest-history'

const ORDER_STATUS_LABEL: Record<string, string> = {
  AWAITING_PAYMENT: 'Chờ xác nhận / thanh toán',
  OPEN: 'Đang xử lý',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
}

const TAKEAWAY_STAGE_LABEL: Record<string, string> = {
  PENDING: 'Chờ xác nhận',
  CONFIRMED: 'Đã xác nhận',
  PREPARING: 'Đang chế biến',
  PACKING: 'Sẵn sàng nhận món',
  READY_FOR_PICKUP: 'Sẵn sàng nhận món',
  HANDED_OVER: 'Đã bàn giao · chờ xác nhận',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
  REJECTED: 'Đã từ chối',
}

function formatDateTime(iso?: string) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

export function GuestDeviceHistorySection() {
  const { orders, reservations, totalCount } = useGuestHistory()
  const [tab, setTab] = useState<'reservations' | 'orders'>(() =>
    reservations.length === 0 && orders.length > 0 ? 'orders' : 'reservations',
  )
  const [refreshing, setRefreshing] = useState(false)
  const [liveCount, setLiveCount] = useState(0)
  const syncedOnceRef = useRef(false)

  const refreshOneOrder = useCallback(async (token: string) => {
    try {
      const fresh = await get<WebTakeawayResponse>(`/public/takeaway-orders/${encodeURIComponent(token)}`)
      if (fresh?.token) saveGuestOrder(fresh)
    } catch {
      // ignore transient error
    }
  }, [])

  const refreshOneReservation = useCallback(async (id: number, phone: string) => {
    try {
      const fresh = await get<ReservationResponse>(`/reservations/guest/${id}?phone=${encodeURIComponent(phone)}`)
      if (typeof fresh?.id === 'number') saveGuestReservation(fresh)
    } catch {
      // ignore transient error
    }
  }, [])

  const refreshLiveStatuses = useCallback(async () => {
    const currentOrders = getGuestOrders()
    const currentReservations = getGuestReservations()
    if (currentOrders.length === 0 && currentReservations.length === 0) return
    setRefreshing(true)
    try {
      await Promise.allSettled([
        ...currentOrders.slice(0, 15).map(async (o) => {
          const fresh = await get<WebTakeawayResponse>(`/public/takeaway-orders/${encodeURIComponent(o.token)}`)
          if (fresh?.token) saveGuestOrder(fresh)
        }),
        ...currentReservations
          .filter((r) => Boolean(r.customerPhone))
          .slice(0, 15)
          .map(async (r) => {
            const fresh = await get<ReservationResponse>(
              `/reservations/guest/${r.id}?phone=${encodeURIComponent(r.customerPhone)}`,
            )
            if (typeof fresh?.id === 'number') saveGuestReservation(fresh)
          }),
      ])
    } finally {
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    if (syncedOnceRef.current) return
    syncedOnceRef.current = true
    void refreshLiveStatuses()
  }, [refreshLiveStatuses])

  // Subscribe to realtime SSE for the most recent active (non-terminal) reservations & orders
  const activeResKey = reservations
    .filter((r) => Boolean(r.customerPhone) && !['COMPLETED', 'CANCELLED', 'REJECTED', 'NO_SHOW', 'EXPIRED'].includes(r.status ?? ''))
    .slice(0, 3)
    .map((r) => `${r.id}:${r.customerPhone}`)
    .join('|')
  const activeOrdKey = orders
    .filter((o) => !['COMPLETED', 'CANCELLED'].includes(o.status ?? '') && !['COMPLETED', 'CANCELLED', 'REJECTED'].includes(o.takeawayStage ?? ''))
    .slice(0, 3)
    .map((o) => o.token)
    .join('|')

  useEffect(() => {
    if (typeof subscribeCustomerEvents !== 'function') return
    const unsubs: (() => void)[] = []
    const connectedMap = new Map<string, boolean>()
    const updateCount = () => {
      let c = 0
      connectedMap.forEach((ok) => { if (ok) c += 1 })
      setLiveCount(c)
    }

    if (activeResKey) {
      for (const pair of activeResKey.split('|')) {
        const sep = pair.indexOf(':')
        const id = Number(pair.slice(0, sep))
        const phone = pair.slice(sep + 1)
        if (!id || !phone) continue
        const key = `res:${id}`
        unsubs.push(
          subscribeCustomerEvents(
            `/reservations/guest/${id}/events?phone=${encodeURIComponent(phone)}`,
            () => { void refreshOneReservation(id, phone) },
            { onConnection: (ok) => { connectedMap.set(key, ok); updateCount() } },
          ),
        )
      }
    }

    if (activeOrdKey) {
      for (const token of activeOrdKey.split('|')) {
        if (!token) continue
        const key = `ord:${token}`
        unsubs.push(
          subscribeCustomerEvents(
            `/public/takeaway-orders/${encodeURIComponent(token)}/events`,
            () => { void refreshOneOrder(token) },
            { onConnection: (ok) => { connectedMap.set(key, ok); updateCount() } },
          ),
        )
      }
    }

    return () => {
      unsubs.forEach((fn) => fn())
      setLiveCount(0)
    }
  }, [activeResKey, activeOrdKey, refreshOneReservation, refreshOneOrder])

  async function handleClearAll() {
    const ok = await confirmDialog({
      title: 'Xóa lịch sử trên thiết bị này?',
      message: 'Các mã đặt bàn và đơn mang về đã lưu trong trình duyệt này sẽ bị xóa khỏi danh sách xem nhanh (không ảnh hưởng đến đơn trên hệ thống nhà hàng).',
      confirmLabel: 'Xóa lịch sử',
      danger: true,
    })
    if (!ok) return
    clearAllGuestHistory()
  }

  return (
    <section
      id="lich-su-thiet-bi"
      className="svc-guest-history"
      aria-label="Lịch sử đặt trên thiết bị này"
    >
      <div className="svc-guest-head">
        <div>
          <span className="sv-eyebrow">
            KHÔNG CẦN ĐĂNG NHẬP
            {liveCount > 0 && <span className="svc-live-pill">● Trực tiếp</span>}
          </span>
          <h2>Lịch sử đặt trên <em>thiết bị này.</em></h2>
          <p className="svc-guest-lead">
            Tự động lưu lại các đơn mang về và lịch đặt bàn bạn đã gửi trên trình duyệt này. Trạng thái được đồng bộ trực tiếp từ chi nhánh.
          </p>
        </div>
        {totalCount > 0 && (
          <div className="svc-guest-actions">
            <button
              type="button"
              className="svc-btn svc-btn--ghost svc-btn--sm"
              onClick={() => void refreshLiveStatuses()}
              disabled={refreshing}
            >
              <RefreshCw size={13} /> {refreshing ? 'Đang cập nhật…' : 'Làm mới trạng thái'}
            </button>
            <button
              type="button"
              className="svc-btn svc-btn--ghost svc-btn--sm"
              onClick={() => void handleClearAll()}
            >
              <Trash2 size={13} /> Xóa lịch sử
            </button>
          </div>
        )}
      </div>

      <div className="svc-tabs-wrap">
        <div className="svc-tabs" role="tablist" aria-label="Lịch sử khách chưa đăng nhập">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'reservations'}
            className={tab === 'reservations' ? 'is-active' : ''}
            onClick={() => setTab('reservations')}
          >
            <CalendarDays size={14} />
            <span>Đặt bàn</span>
            <em className="svc-tab-count">{reservations.length}</em>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'orders'}
            className={tab === 'orders' ? 'is-active' : ''}
            onClick={() => setTab('orders')}
          >
            <ReceiptText size={14} />
            <span>Đơn mang về</span>
            <em className="svc-tab-count">{orders.length}</em>
          </button>
        </div>
      </div>

      {tab === 'reservations' && (
        reservations.length === 0 ? (
          <div className="svc-empty">
            <span className="svc-empty-icon" aria-hidden="true"><CalendarDays size={20} /></span>
            <h3>Chưa có lịch đặt bàn trên thiết bị này</h3>
            <p>Khi bạn đặt bàn trực tuyến mà không đăng nhập, mã đặt bàn và trạng thái xác nhận sẽ tự động được lưu tại đây.</p>
            <Link className="svc-btn svc-btn--primary" to="/dat-ban">Đặt bàn ngay</Link>
          </div>
        ) : (
          <div className="svc-list">
            {reservations.map((r) => {
              const status = r.status ?? 'PENDING'
              const tone = status === 'CONFIRMED' || status === 'CHECKED_IN' || status === 'SEATED' || status === 'COMPLETED'
                ? 'ok'
                : status === 'REJECTED' || status === 'CANCELLED' || status === 'EXPIRED' || status === 'NO_SHOW'
                  ? 'bad'
                  : 'warn'
              return (
                <article key={r.id} className="svc-card">
                  <div className="svc-card-main">
                    <div className="svc-card-code">MÃ ĐẶT BÀN · {r.code}</div>
                    <h3>{r.branchName || `Chi nhánh #${r.branchId ?? ''}`}</h3>
                    <p>{formatDateTime(r.reservationDate)} · {r.numberOfGuests} khách</p>
                    <p className="svc-card-note">
                      Liên hệ: {r.customerName || 'Khách hàng'} · {r.customerPhone}
                    </p>
                    {r.notes && <p className="svc-card-note">Ghi chú: {r.notes}</p>}
                    {r.statusReason && <p className="svc-card-reason">Lý do: {r.statusReason}</p>}
                  </div>
                  <div className="svc-card-right">
                    <span className={`svc-status svc-status--${tone}`}>
                      {RESERVATION_STATUS_LABEL[status] ?? status}
                    </span>
                    <button
                      type="button"
                      className="svc-cancel-btn"
                      onClick={() => removeGuestReservation(r.id)}
                      title="Xóa khỏi thiết bị này"
                    >
                      <Trash2 size={12} /> Xóa
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        )
      )}

      {tab === 'orders' && (
        orders.length === 0 ? (
          <div className="svc-empty">
            <span className="svc-empty-icon" aria-hidden="true"><ShoppingBag size={20} /></span>
            <h3>Chưa có đơn mang về trên thiết bị này</h3>
            <p>Các đơn đặt mang về bạn tạo trên trình duyệt này sẽ tự động được lưu để tiện theo dõi và thanh toán lại.</p>
            <Link className="svc-btn svc-btn--primary" to="/mang-ve">Đặt món mang về</Link>
          </div>
        ) : (
          <div className="svc-list">
            {orders.map((o) => {
              const stage = o.takeawayStage
              const statusLabel = (stage && TAKEAWAY_STAGE_LABEL[stage])
                || (o.status && ORDER_STATUS_LABEL[o.status])
                || 'Đang xử lý'
              const tone = o.status === 'COMPLETED' || stage === 'COMPLETED' || stage === 'READY_FOR_PICKUP' || stage === 'PACKING' || stage === 'HANDED_OVER'
                ? 'ok'
                : o.status === 'CANCELLED' || stage === 'CANCELLED' || stage === 'REJECTED'
                  ? 'bad'
                  : 'warn'
              return (
                <article key={o.token} className="svc-card">
                  <div className="svc-card-main">
                    <div className="svc-card-code">
                      ĐƠN MANG VỀ · {o.code}
                      {o.pickupCode ? ` · MÃ NHẬN ${o.pickupCode}` : ''}
                    </div>
                    <h3>{o.branchName || `Chi nhánh #${o.branchId ?? ''}`}</h3>
                    <p>
                      {formatDateTime(o.createdAt)}
                      {typeof o.totalAmount === 'number' ? ` · ${money(o.totalAmount)}` : ''}
                      {o.paid ? ' · Đã thanh toán' : o.status === 'AWAITING_PAYMENT' ? ' · Chờ thanh toán' : ''}
                    </p>
                    {o.itemSummary && <p className="svc-card-note">{o.itemSummary}</p>}
                    {o.cancelReason && <p className="svc-card-reason">Lý do: {o.cancelReason}</p>}
                  </div>
                  <div className="svc-card-right">
                    <span className={`svc-status svc-status--${tone}`}>{statusLabel}</span>
                    <div className="svc-card-actions">
                      <Link className="svc-btn svc-btn--outline svc-btn--sm" to={`/don-mang-ve/${o.token}`}>
                        <ExternalLink size={12} /> Theo dõi đơn
                      </Link>
                      <button
                        type="button"
                        className="svc-cancel-btn"
                        onClick={() => removeGuestOrder(o.token)}
                        title="Xóa khỏi thiết bị này"
                      >
                        <Trash2 size={12} /> Xóa
                      </button>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )
      )}
    </section>
  )
}
