import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Ban,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Package,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  Wallet,
} from 'lucide-react'
import { ApiError, get, postWithHeaders, put } from '../api/client'
import type { OrderManagementResponse, OrderResponse, TakeawayStage } from '../api/types'
import { useAuth } from '../auth'
import { ErrorNotice } from '../components/Feedback'
import { useToast } from '../components/Toast'
import { confirmDialog } from '../components/ui/Dialog'
import { PAYMENT_METHOD_LABEL, TAKEAWAY_FILTER_STAGES, TAKEAWAY_STAGE_LABEL, isChainWide, isOwner, portalPath } from '../lib/access'
import { ITEM_STATUS_LABEL, ORDER_TYPE_LABEL } from '../lib/format'
import { PageHeading, clock, dayTime, shiftIso, todayIso, useLiveBranch, useLiveChainOrders, vnd } from './shared'

type OrderTypeFilter = 'ALL' | 'DINE_IN' | 'TAKEAWAY'

const ORDER_STATUS_VI: Record<string, string> = {
  AWAITING_PAYMENT: 'Chờ thanh toán / xác nhận',
  OPEN: 'Đang xử lý',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
}

const PAYMENT_STATUS_VI: Record<string, string> = {
  PAID: 'Đã thanh toán',
  REFUNDED: 'Đã hoàn tiền',
  CANCELLED: 'Đã hủy',
  UNPAID: 'Chưa thanh toán',
}

const PAGE_SIZE = 20

const STAGE_CLASS: Record<string, string> = {
  PENDING: 'pending',
  CONFIRMED: 'pending',
  PREPARING: 'pending',
  PACKING: 'pending',
  READY_FOR_PICKUP: 'active',
  HANDED_OVER: 'active',
  COMPLETED: 'active',
  CANCELLED: '',
  REJECTED: '',
}

function orderDotClass(o: OrderResponse): string {
  if (o.status === 'CANCELLED' || o.takeawayStage === 'REJECTED' || o.takeawayStage === 'CANCELLED') return 'is-cancel'
  if (o.status === 'COMPLETED' || o.takeawayStage === 'COMPLETED') return 'is-done'
  if (o.takeawayStage === 'READY_FOR_PICKUP' || o.takeawayStage === 'HANDED_OVER') return 'is-ready'
  if (o.status === 'AWAITING_PAYMENT' || o.takeawayStage === 'PENDING') return 'is-pending'
  return 'is-open'
}

export function OrdersAdminPage({ branchId: forBranch, viewOnly: forcedView }: { branchId?: number; viewOnly?: boolean }) {
  const { can, branchId: ownBranchId, role } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const chain = isChainWide(can)
  const branchId = forBranch ?? ownBranchId ?? undefined
  const canSeeAllTypes = can('ORDER_VIEW')
  const canSeePrices = can('PRICE_VIEW')
  const viewOnly = Boolean(forcedView) || isOwner(can) || (chain && !can('TAKEAWAY_MANAGE'))
  const canManageTakeaway = !viewOnly && can('TAKEAWAY_MANAGE')
  const canFulfill = !viewOnly && (can('TAKEAWAY_MANAGE') || can('SERVE') || can('PAYMENT_TAKE'))
  const canTakePayment = !viewOnly && can('PAYMENT_TAKE')

  const [typeFilter, setTypeFilter] = useState<OrderTypeFilter>(canSeeAllTypes ? 'ALL' : 'TAKEAWAY')
  const [statusFilter, setStatusFilter] = useState<string>('')
  const [stageFilter, setStageFilter] = useState<string>('')
  const [paidFilter, setPaidFilter] = useState<string>('')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [from, setFrom] = useState(() => shiftIso(todayIso(), -6))
  const [to, setTo] = useState(todayIso)

  const [data, setData] = useState<OrderManagementResponse | null>(null)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [rejectTarget, setRejectTarget] = useState<OrderResponse | null>(null)
  const [rejectPreset, setRejectPreset] = useState('Hết nguyên liệu / Hết món')
  const [rejectCustom, setRejectCustom] = useState('')

  const REJECT_REASONS = [
    'Hết nguyên liệu / Hết món',
    'Bếp đang quá tải',
    'Chi nhánh sắp đóng cửa',
    'Không liên hệ được với khách',
  ]
  const prevPendingRef = useRef<number | null>(null)

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(search.trim()), 250)
    return () => window.clearTimeout(id)
  }, [search])

  const load = useCallback(async () => {
    try {
      const q = new URLSearchParams({ from, to })
      if (branchId) q.set('branchId', String(branchId))
      const effectiveType = canSeeAllTypes ? typeFilter : 'TAKEAWAY'
      if (effectiveType !== 'ALL') q.set('orderType', effectiveType)
      if (statusFilter) q.set('status', statusFilter)
      if (stageFilter && (effectiveType === 'ALL' || effectiveType === 'TAKEAWAY')) {
        q.set('takeawayStage', stageFilter)
      }
      if (paidFilter === 'PAID') q.set('paid', 'true')
      else if (paidFilter === 'UNPAID') q.set('paid', 'false')
      else if (paidFilter) q.set('paymentStatus', paidFilter)
      if (debouncedSearch) q.set('search', debouncedSearch)
      const res = await get<OrderManagementResponse>(`/orders/manage?${q}`)
      setData(res)
      setError('')

      const pendingNow = res.summary?.takeawayPending ?? 0
      if (prevPendingRef.current !== null && pendingNow > prevPendingRef.current) {
        toast(`Có đơn mang về mới chờ tiếp nhận (${pendingNow} đơn chờ)`)
      }
      prevPendingRef.current = pendingNow
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không tải được danh sách đơn hàng')
    } finally {
      setLoading(false)
    }
  }, [branchId, canSeeAllTypes, from, to, typeFilter, statusFilter, stageFilter, paidFilter, debouncedSearch, toast])

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load()
    }, 15_000)
    return () => window.clearInterval(timer)
  }, [load])

  // Chain accounts already receive every branch's order changes over /live/orders/events; avoid opening a second SSE stream
  useLiveBranch(chain ? undefined : branchId, () => { void load() })
  useLiveChainOrders(chain, () => { void load() })

  const orders = data?.orders ?? []
  const summary = data?.summary
  const totalPages = Math.max(1, Math.ceil(orders.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pagedOrders = useMemo(
    () => orders.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [orders, safePage],
  )
  const selected = useMemo(
    () => pagedOrders.find((o) => o.id === selectedId) ?? pagedOrders[0] ?? null,
    [pagedOrders, selectedId],
  )

  useEffect(() => {
    setPage(1)
  }, [branchId, typeFilter, statusFilter, stageFilter, paidFilter, debouncedSearch, from, to])

  function handleSelectType(nextType: OrderTypeFilter) {
    setTypeFilter(nextType)
    if (nextType === 'DINE_IN') {
      setStageFilter('')
    }
  }

  function handleFromChange(nextFrom: string) {
    if (!nextFrom) return
    setFrom(nextFrom)
    if (nextFrom > to) setTo(nextFrom)
  }

  function handleToChange(nextTo: string) {
    if (!nextTo) return
    setTo(nextTo)
    if (nextTo < from) setFrom(nextTo)
  }

  function applyRangeDays(daysBack: number) {
    const end = todayIso()
    setTo(end)
    setFrom(daysBack <= 0 ? end : shiftIso(end, -daysBack))
  }

  function resetFilters() {
    setStatusFilter('')
    setStageFilter('')
    setPaidFilter('')
    setSearch('')
    setDebouncedSearch('')
  }

  const today = todayIso()
  const isTodayRange = from === today && to === today
  const isWeekRange = from === shiftIso(today, -6) && to === today
  const isMonthRange = from === shiftIso(today, -29) && to === today
  const hasSecondaryFilters = Boolean(statusFilter || stageFilter || paidFilter || search.trim())
  const showStageSelect = !canSeeAllTypes || typeFilter === 'ALL' || typeFilter === 'TAKEAWAY'

  async function runAction(key: string, label: string, call: () => Promise<unknown>) {
    if (busyAction) return
    setBusyAction(key)
    try {
      await call()
      toast(label)
      await load()
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không thực hiện được thao tác', true)
    } finally {
      setBusyAction(null)
    }
  }

  async function confirmTransferPayment(order: OrderResponse) {
    if (!order.id) return
    const ok = await confirmDialog({
      title: `Xác nhận đã nhận chuyển khoản đơn ${order.code}?`,
      message: `${!order.transferClaimedAt ? 'Khách chưa bấm "Tôi đã chuyển khoản". ' : ''}Nếu đã thấy đủ ${vnd(order.totalAmount)} về tài khoản chi nhánh, bấm xác nhận để chuyển đơn sang Đã thanh toán và đẩy thẳng xuống Bếp ngay.`,
      confirmLabel: 'Xác nhận đã nhận tiền',
    })
    if (!ok) return
    const key = `pay-transfer-${order.id}-${Date.now()}`
    await runAction('confirm-transfer', `Đã xác nhận chuyển khoản đơn ${order.code} và chuyển xuống bếp`, () =>
      postWithHeaders(
        '/payments',
        { orderId: order.id, paymentMethod: 'BANK_TRANSFER' },
        { 'Idempotency-Key': key },
      ),
    )
  }

  async function confirmOrder(order: OrderResponse) {
    if (order.payMethod === 'BANK_TRANSFER' && !order.paid) {
      const ok = await confirmDialog({
        title: `Xác nhận đơn chuyển khoản chưa thanh toán ${order.code}?`,
        message: 'Khách chọn Chuyển khoản nhưng hệ thống chưa ghi nhận PAID. Bạn chỉ nên gửi bếp trước khi chắc chắn theo chính sách chi nhánh.',
        confirmLabel: 'Vẫn xác nhận & gửi bếp',
      })
      if (!ok) return
    }
    await runAction('confirm', `Đã xác nhận đơn ${order.code} và chuyển xuống bếp`, () =>
      put(`/orders/${order.id}/takeaway/confirm`),
    )
  }

  function rejectOrder(order: OrderResponse) {
    setRejectTarget(order)
    setRejectPreset(REJECT_REASONS[0])
    setRejectCustom('')
  }

  async function submitRejectOrder() {
    if (!rejectTarget) return
    const reason = rejectPreset === 'OTHER' ? rejectCustom.trim() : rejectPreset
    if (reason.length < 3) return
    const target = rejectTarget
    setRejectTarget(null)
    await runAction('reject', `Đã từ chối đơn ${target.code} và gửi thông báo cho khách`, () =>
      put(`/orders/${target.id}/takeaway/reject`, { reason }),
    )
  }

  async function cancelOrder(order: OrderResponse) {
    const ok = await confirmDialog({
      title: `Hủy đơn ${order.code}?`,
      message: 'Đơn chưa thanh toán sẽ bị hủy và gỡ khỏi hàng đợi bếp.',
      confirmLabel: 'Hủy đơn',
    })
    if (!ok) return
    await runAction('cancel', `Đã hủy đơn ${order.code}`, () => put(`/orders/${order.id}/cancel`))
  }

  const activeItems = (selected?.items ?? []).filter((i) => i.status !== 'CANCELLED')
  const allDishesReady =
    activeItems.length > 0 && activeItems.every((i) => i.status === 'READY' || i.status === 'SERVED')
  const hasServedItems = activeItems.some((i) => i.status === 'SERVED')
  const isTakeaway = selected?.orderType === 'TAKEAWAY'
  const stage = selected?.takeawayStage as TakeawayStage | undefined
  const paymentLabelOf = (o: OrderResponse) =>
    PAYMENT_STATUS_VI[o.paymentStatus ?? ''] ?? (o.paid ? 'Đã thanh toán' : 'Chưa thanh toán')

  return (
    <div className={forBranch ? 'ad-embedded' : 'ap-page'}>
      {!forBranch && (
        <PageHeading
          kicker="SAVORIS · VẬN HÀNH"
          title="Đơn hàng & Mang về"
          viewOnly={viewOnly}
          subtitle={
            viewOnly
              ? 'Theo dõi toàn bộ đơn hàng, trạng thái chế biến, đóng gói và thanh toán theo phạm vi được cấp.'
              : 'Tiếp nhận, xác nhận gửi bếp, theo dõi chế biến, đóng gói, thu tiền và bàn giao đơn đồng bộ trực tiếp.'
          }
          actions={
            <button type="button" className="ap-secondary" onClick={() => void load()}>
              <RefreshCw size={15} /> Làm mới
            </button>
          }
        />
      )}

      {error && <ErrorNotice message={error} onRetry={() => void load()} />}

      {/* Compact Summary KPIs */}
      {summary && (
        <div className="ap-stat-grid ad-orders-kpis">
          <div className="ap-stat-card tone-purple">
            <div className="ap-stat-top">
              <span className="ap-stat-icon"><ShoppingBag size={15} /></span>
              <span className="ap-stat-title">Tổng đơn mang về</span>
            </div>
            <strong>{summary.takeawayTotal}</strong>
            <small>Trong tổng {summary.totalOrders} đơn hàng</small>
          </div>
          <div className={`ap-stat-card tone-amber${summary.takeawayPending > 0 ? ' ap-stat-card--warn' : ''}`}>
            <div className="ap-stat-top">
              <span className="ap-stat-icon"><Bell size={15} /></span>
              <span className="ap-stat-title">Chờ tiếp nhận</span>
            </div>
            <strong>{summary.takeawayPending}</strong>
            <small>Cần xác nhận gửi bếp / kiểm tra thanh toán</small>
          </div>
          <div className="ap-stat-card tone-blue">
            <div className="ap-stat-top">
              <span className="ap-stat-icon"><Package size={15} /></span>
              <span className="ap-stat-title">Đang xử lý · Sẵn sàng</span>
            </div>
            <strong>{summary.takeawayInProgress + summary.takeawayReady}</strong>
            <small>{summary.takeawayInProgress} đang nấu/đóng gói · {summary.takeawayReady} chờ lấy</small>
          </div>
          <div className="ap-stat-card tone-emerald">
            <div className="ap-stat-top">
              <span className="ap-stat-icon"><CheckCircle2 size={15} /></span>
              <span className="ap-stat-title">{canSeePrices ? 'Doanh thu mang về' : 'Hoàn thành / Hủy'}</span>
            </div>
            <strong>{canSeePrices ? vnd(summary.takeawayRevenue) : summary.takeawayCompleted}</strong>
            <small>{summary.takeawayCompleted} hoàn thành · {summary.takeawayCancelled} hủy/từ chối</small>
          </div>
        </div>
      )}

      {/* Compact Filters */}
      <section className="ad-orders-filter-bar" aria-label="Bộ lọc đơn hàng">
        <div className="ad-orders-filter-top">
          {canSeeAllTypes ? (
            <div className="ad-tabs" role="tablist" aria-label="Loại đơn hàng" style={{ marginBottom: 0 }}>
              {([
                ['ALL', 'Tất cả đơn'],
                ['TAKEAWAY', 'Mang về'],
                ['DINE_IN', 'Tại nhà hàng'],
              ] as [OrderTypeFilter, string][]).map(([k, lbl]) => (
                <button key={k} type="button" role="tab" aria-selected={typeFilter === k} className={typeFilter === k ? 'is-on' : ''} onClick={() => handleSelectType(k)}>
                  {lbl}
                </button>
              ))}
            </div>
          ) : (
            <strong style={{ fontSize: 13 }}>Đơn đặt mang về</strong>
          )}

          <div className="ad-orders-presets">
            <button type="button" className={`ad-orders-preset-btn${isTodayRange ? ' is-on' : ''}`} onClick={() => applyRangeDays(0)}>
              Hôm nay
            </button>
            <button type="button" className={`ad-orders-preset-btn${isWeekRange ? ' is-on' : ''}`} onClick={() => applyRangeDays(6)}>
              7 ngày
            </button>
            <button type="button" className={`ad-orders-preset-btn${isMonthRange ? ' is-on' : ''}`} onClick={() => applyRangeDays(29)}>
              30 ngày
            </button>
            {hasSecondaryFilters && (
              <button type="button" className="ad-orders-preset-btn ad-orders-reset-btn" onClick={resetFilters}>
                <RotateCcw size={12} /> Xóa lọc
              </button>
            )}
          </div>
        </div>

        <div className="ad-orders-filter-controls">
          <label className="ad-orders-date">
            Từ
            <input type="date" aria-label="Từ ngày" value={from} max={to} onChange={(e) => handleFromChange(e.target.value)} />
          </label>
          <label className="ad-orders-date">
            Đến
            <input type="date" aria-label="Đến ngày" value={to} min={from} onChange={(e) => handleToChange(e.target.value)} />
          </label>
          <select aria-label="Lọc trạng thái đơn" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">Tất cả trạng thái</option>
            <option value="AWAITING_PAYMENT">Chờ xác nhận / thanh toán</option>
            <option value="OPEN">Đang xử lý</option>
            <option value="COMPLETED">Hoàn thành</option>
            <option value="CANCELLED">Đã hủy</option>
          </select>
          {showStageSelect && (
            <select aria-label="Lọc tiến độ mang về" value={stageFilter} onChange={(e) => setStageFilter(e.target.value)}>
              <option value="">Mọi bước mang về</option>
              {TAKEAWAY_FILTER_STAGES.map(([k, lbl]) => (
                <option key={k} value={k}>{lbl}</option>
              ))}
            </select>
          )}
          <select aria-label="Lọc thanh toán" value={paidFilter} onChange={(e) => setPaidFilter(e.target.value)}>
            <option value="">Mọi thanh toán</option>
            <option value="PAID">Đã thanh toán</option>
            <option value="UNPAID">Chưa thanh toán</option>
            <option value="REFUNDED">Đã hoàn tiền</option>
          </select>
          <label className="ad-orders-search">
            <Search size={14} aria-hidden="true" />
            <input
              placeholder="Tìm mã đơn, tên, SĐT…"
              aria-label="Tìm kiếm đơn hàng"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>
      </section>

      {/* Master-detail: narrow order-code list on the left, full detail on the right */}
      <div className="ad-orders-split">
        <div className="ad-order-codes-panel">
          <div className="ad-order-codes-head">
            <span>Mã đơn</span>
            <span>{orders.length}</span>
          </div>
          <ul className="ad-order-codes" aria-label="Danh sách mã đơn hàng">
            {loading && orders.length === 0 && <li className="ad-order-codes-empty">Đang tải mã đơn…</li>}
            {!loading && orders.length === 0 && <li className="ad-order-codes-empty">Không có đơn phù hợp.</li>}
            {pagedOrders.map((o) => {
              const isSelected = selected?.id === o.id
              return (
                <li key={o.id}>
                  <button
                    type="button"
                    aria-current={isSelected ? 'true' : undefined}
                    className={`ad-order-code-btn${isSelected ? ' is-on' : ''}`}
                    onClick={() => setSelectedId(o.id!)}
                  >
                    <span className="ad-order-code-main">
                      <i className={`ad-order-dot ${orderDotClass(o)}`} aria-hidden="true" />
                      <span>{o.code}</span>
                    </span>
                    {!branchId && o.branchCode && <span className="ad-order-code-branch">{o.branchCode}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
          {totalPages > 1 && (
            <div className="ad-order-codes-pager">
              <button
                type="button"
                className="ap-secondary"
                disabled={safePage <= 1}
                onClick={() => {
                  setPage((p) => Math.max(1, p - 1))
                  setSelectedId(null)
                }}
              >
                Trước
              </button>
              <span>{safePage}/{totalPages}</span>
              <button
                type="button"
                className="ap-secondary"
                disabled={safePage >= totalPages}
                onClick={() => {
                  setPage((p) => Math.min(totalPages, p + 1))
                  setSelectedId(null)
                }}
              >
                Sau
              </button>
            </div>
          )}
        </div>

        {selected ? (
          <section className="ad-invoice ad-order-detail" aria-label={`Chi tiết đơn ${selected.code}`}>
            <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h2>
                  {selected.code} · {ORDER_TYPE_LABEL[selected.orderType ?? ''] ?? selected.orderType}
                </h2>
                <span>
                  {selected.branchCode ? `${selected.branchCode} · ${selected.branchName} · ` : ''}
                  Đặt lúc {dayTime(selected.createdAt)}
                  {selected.pickupAt ? ` · Giờ nhận dự kiến: ${dayTime(selected.pickupAt)}` : ''}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {selected.status === 'OPEN' && isTakeaway && allDishesReady && stage !== 'PACKING' && stage !== 'READY_FOR_PICKUP' && stage !== 'HANDED_OVER' ? (
                  <span className="ap-status pending">Bếp đã xong · Chờ đóng gói</span>
                ) : selected.takeawayStage ? (
                  <span className={`ap-status ${STAGE_CLASS[selected.takeawayStage] ?? ''}`}>
                    {TAKEAWAY_STAGE_LABEL[selected.takeawayStage] ?? selected.takeawayStage}
                  </span>
                ) : (
                  <span className={`ap-status ${selected.status === 'COMPLETED' ? 'active' : selected.status === 'AWAITING_PAYMENT' ? 'pending' : ''}`}>
                    {ORDER_STATUS_VI[selected.status ?? ''] ?? selected.status}
                  </span>
                )}
                <span className={`ap-status ${selected.paid ? 'active' : selected.paymentStatus === 'REFUNDED' ? '' : 'pending'}`}>
                  {paymentLabelOf(selected)}
                </span>
              </div>
            </header>

            <div className="ad-order-meta">
              <div>
                <strong>Khách hàng:</strong> {selected.guestName || (selected.tableId ? (selected.tableName ? `Bàn ${selected.tableName}` : `Bàn #${selected.tableId}`) : 'Khách tại quầy')}
                {selected.guestPhone ? ` · SĐT: ${selected.guestPhone}` : ''}
              </div>
              {selected.handledByName && (
                <div>
                  <strong>Nhân viên:</strong> {selected.handledByName}
                  {selected.confirmedByName ? ` · Xác nhận: ${selected.confirmedByName}` : ''}
                  {selected.packedByName ? ` · Đóng gói: ${selected.packedByName}` : ''}
                </div>
              )}
              {selected.payMethod && (
                <div>
                  <strong>Phương thức:</strong> {PAYMENT_METHOD_LABEL[selected.payMethod] ?? selected.payMethod}
                  {selected.transferClaimedAt ? ` (Đã báo CK lúc ${clock(selected.transferClaimedAt)})` : ''}
                </div>
              )}
              {selected.tableId && (
                <div>
                  <strong>Bàn:</strong> {selected.tableName ? `Bàn ${selected.tableName}` : `Bàn #${selected.tableId}`}
                </div>
              )}
              {selected.notes && (
                <div className="ad-order-meta-full">
                  <strong>Ghi chú đơn:</strong> {selected.notes}
                </div>
              )}
              {selected.cancelReason && (
                <div className="ad-order-meta-full" style={{ color: '#b91c1c' }}>
                  <strong>Lý do hủy / từ chối:</strong> {selected.cancelReason}
                </div>
              )}
            </div>

            <table className="ap-table ad-num">
              <thead>
                <tr>
                  <th>Món ăn</th>
                  <th className="is-left">Trạng thái bếp</th>
                  {canSeePrices && <th>Thành tiền</th>}
                </tr>
              </thead>
              <tbody>
                {(selected.items ?? []).map((i) => (
                  <tr key={i.id} className={i.status === 'CANCELLED' ? 'ad-order-item-cancelled' : undefined}>
                    <td>
                      <strong>{i.quantity} × {i.itemName}</strong>
                      {i.notes && <small style={{ display: 'block', color: '#64748B' }}>Ghi chú: {i.notes}</small>}
                    </td>
                    <td className="is-left">{ITEM_STATUS_LABEL[i.status ?? ''] ?? i.status}</td>
                    {canSeePrices && <td>{vnd(i.amount)}</td>}
                  </tr>
                ))}
              </tbody>
              {canSeePrices && (
                <tfoot>
                  <tr><td colSpan={2}>Tạm tính</td><td>{vnd(selected.subtotal)}</td></tr>
                  {(selected.discountAmount ?? 0) > 0 && <tr><td colSpan={2}>Khuyến mãi</td><td>−{vnd(selected.discountAmount)}</td></tr>}
                  {(selected.pointsDiscount ?? 0) > 0 && <tr><td colSpan={2}>Điểm thưởng</td><td>−{vnd(selected.pointsDiscount)}</td></tr>}
                  {(selected.manualDiscountAmount ?? 0) > 0 && <tr><td colSpan={2}>Giảm thủ công ({selected.manualDiscountPercent}%)</td><td>−{vnd(selected.manualDiscountAmount)}</td></tr>}
                  {(selected.serviceChargeAmount ?? 0) > 0 && <tr><td colSpan={2}>Phí phục vụ</td><td>{vnd(selected.serviceChargeAmount)}</td></tr>}
                  <tr><td colSpan={2}>VAT</td><td>{vnd(selected.vatAmount)}</td></tr>
                  <tr className="ad-grand"><td colSpan={2}>Tổng cộng</td><td>{vnd(selected.totalAmount)}</td></tr>
                  {(selected.refundedAmount ?? 0) > 0 && (
                    <tr><td colSpan={2}>Đã hoàn tiền</td><td style={{ color: '#b91c1c' }}>−{vnd(selected.refundedAmount)}</td></tr>
                  )}
                  <tr><td colSpan={2}>Đã thanh toán / Còn phải thu</td><td>{vnd(selected.paidAmount)} / <strong>{vnd(selected.remainingAmount)}</strong></td></tr>
                </tfoot>
              )}
            </table>

            {/* Lifecycle timeline timestamps */}
            {isTakeaway && (selected.confirmedAt || selected.packedAt || selected.readyForPickupAt) && (
              <div className="ad-order-timeline">
                {selected.confirmedAt && <span><Clock size={12} aria-hidden="true" /> Xác nhận: {dayTime(selected.confirmedAt)}</span>}
                {selected.packedAt && <span><Package size={12} aria-hidden="true" /> Đóng gói: {dayTime(selected.packedAt)}</span>}
                {selected.readyForPickupAt && <span><PackageCheck size={12} aria-hidden="true" /> Sẵn sàng nhận: {dayTime(selected.readyForPickupAt)}</span>}
              </div>
            )}

            {/* View-only notice for chain oversight roles */}
            {viewOnly && isTakeaway && (selected.status === 'AWAITING_PAYMENT' || stage === 'PENDING') && (
              <div
                style={{
                  marginTop: 6,
                  padding: '9px 12px',
                  borderRadius: 8,
                  background: '#fffbeb',
                  border: '1px solid #fde68a',
                  color: '#92400e',
                  fontSize: 12.5,
                }}
              >
                Tài khoản đang ở <strong>Chế độ xem</strong> (giám sát toàn chuỗi). Để xác nhận gửi bếp, từ chối hoặc xử lý đơn này, đăng nhập bằng <strong>Quản lý cơ sở</strong> hoặc <strong>Máy POS Quầy</strong> của chi nhánh {selected.branchCode || `#${selected.branchId}`}.
              </div>
            )}

            {/* Action buttons strictly by Permission */}
            {!viewOnly && isTakeaway && selected.status !== 'COMPLETED' && selected.status !== 'CANCELLED' && (
              <div className="ad-actions" style={{ marginTop: 6, flexWrap: 'wrap' }}>
                {canManageTakeaway && (selected.status === 'AWAITING_PAYMENT' || stage === 'PENDING') && (
                  <>
                    {selected.paid ? (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void confirmOrder(selected)}
                      >
                        <Check size={15} /> Xác nhận &amp; gửi bếp
                      </button>
                    ) : null}
                    {!selected.paid && (
                      <button type="button" className="ap-secondary" disabled={busyAction !== null} onClick={() => void rejectOrder(selected)}>
                        <Ban size={15} /> Từ chối đơn
                      </button>
                    )}
                  </>
                )}

                {canTakePayment && !selected.paid && selected.status === 'AWAITING_PAYMENT' && (
                  <>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void confirmTransferPayment(selected)}
                    >
                      <Wallet size={15} /> {busyAction === 'confirm-transfer' ? 'Đang xác nhận…' : 'Xác nhận đã chuyển khoản'}
                    </button>
                    <button
                      type="button"
                      className="ap-secondary"
                      disabled={busyAction !== null}
                      onClick={() => navigate(portalPath(`/billing?order=${selected.id}`, role))}
                    >
                      Mở trang Thanh toán
                    </button>
                  </>
                )}

                {canTakePayment && !selected.paid && selected.status !== 'AWAITING_PAYMENT' && (
                  <button type="button" onClick={() => navigate(portalPath(`/billing?order=${selected.id}`, role))}>
                    <Wallet size={15} /> Thu tiền tại quầy
                  </button>
                )}

                {canFulfill && selected.status === 'OPEN' && allDishesReady && selected.paid && stage !== 'HANDED_OVER' && selected.orderSource === 'WEB_TAKEAWAY' && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void runAction('dispatch', `Đã bàn giao đơn ${selected.code} · chờ khách xác nhận`, () => put(`/orders/${selected.id}/takeaway/dispatch`))}
                  >
                    <CheckCircle2 size={15} /> Bàn giao · Chờ khách xác nhận
                  </button>
                )}

                {canFulfill && selected.status === 'OPEN' && allDishesReady && selected.paid && stage !== 'HANDED_OVER' && selected.orderSource !== 'WEB_TAKEAWAY' && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void runAction('handover', `Đã bàn giao & hoàn thành đơn ${selected.code}`, () => put(`/orders/${selected.id}/takeaway/handover`))}
                  >
                    <CheckCircle2 size={15} /> Bàn giao &amp; Hoàn thành
                  </button>
                )}

                {canFulfill && selected.status === 'OPEN' && stage === 'HANDED_OVER' && (
                  <span className="ad-muted" style={{ fontSize: 12.5 }}>
                    Đã bàn giao{selected.handedOverAt ? ` lúc ${new Intl.DateTimeFormat('vi-VN', { timeStyle: 'short' }).format(new Date(selected.handedOverAt))}` : ''} — đang chờ khách xác nhận nhận hàng (tự hoàn tất sau 2 giờ).
                  </span>
                )}

                {canTakePayment && !selected.paid && selected.status === 'OPEN' && !hasServedItems && (
                  <button type="button" className="ap-secondary" disabled={busyAction !== null} onClick={() => void cancelOrder(selected)}>
                    <Ban size={15} /> Hủy đơn
                  </button>
                )}

                {selected.status === 'AWAITING_PAYMENT' && !selected.paid && (
                  <span className="ad-muted" style={{ fontSize: 12.5 }}>Chờ thu ngân xác nhận đã nhận chuyển khoản trước khi gửi bếp.</span>
                )}

                {selected.status === 'OPEN' && !allDishesReady && (
                  <span className="ad-muted" style={{ fontSize: 12.5 }}>Đang chờ bếp/bar hoàn thành tất cả món để sẵn sàng bàn giao.</span>
                )}
                {selected.status === 'OPEN' && allDishesReady && !selected.paid && (
                  <span className="ad-muted" style={{ fontSize: 12.5 }}>Món đã xong — cần thu ngân xác nhận thanh toán trước khi bàn giao hoàn tất.</span>
                )}
              </div>
            )}

            {!viewOnly && !isTakeaway && canTakePayment && !selected.paid && selected.status !== 'COMPLETED' && selected.status !== 'CANCELLED' && (
              <div className="ad-actions" style={{ marginTop: 6, flexWrap: 'wrap' }}>
                <button type="button" onClick={() => navigate(portalPath(`/billing?order=${selected.id}`, role))}>
                  <Wallet size={15} /> Thu tiền tại quầy
                </button>
                {selected.status === 'OPEN' && !hasServedItems && (
                  <button type="button" className="ap-secondary" disabled={busyAction !== null} onClick={() => void cancelOrder(selected)}>
                    <Ban size={15} /> Hủy đơn
                  </button>
                )}
              </div>
            )}
            {!viewOnly && selected.status === 'CANCELLED' && selected.refundDueAt && canTakePayment && (
              <div className="ad-actions" style={{ marginTop: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={async () => {
                    const ok = await confirmDialog({
                      title: `Đã hoàn tiền cho đơn hủy ${selected.code}?`,
                      message: `Khách đã báo chuyển khoản ${vnd(selected.totalAmount)} trước khi đơn bị hủy.`,
                      confirmLabel: 'Xác nhận đã hoàn tiền',
                    })
                    if (ok) void runAction('refund-settled', `Đã tất toán hoàn tiền ${selected.code}`, () => put(`/orders/${selected.id}/refund-settled`, {}))
                  }}
                >
                  <CheckCircle2 size={15} /> Xác nhận đã hoàn tiền chuyển khoản
                </button>
              </div>
            )}
          </section>
        ) : (
          <div className="ap-empty">
            <ShoppingBag size={28} />
            <p>Chọn một mã đơn hàng bên trái để xem chi tiết món, trạng thái bếp và thanh toán.</p>
          </div>
        )}
      </div>

      {rejectTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Từ chối đơn mang về ${rejectTarget.code}`}
          onClick={() => setRejectTarget(null)}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.5)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#fff', borderRadius: 12, width: '100%', maxWidth: 460,
              padding: 22, boxShadow: '0 20px 50px rgba(15, 23, 42, 0.25)',
            }}
          >
            <h3 style={{ margin: '0 0 8px', fontSize: 17 }}>Từ chối đơn mang về {rejectTarget.code}</h3>
            <p className="ad-muted" style={{ margin: '0 0 14px', fontSize: 13 }}>
              Lý do từ chối sẽ được gửi thông báo trực tiếp tới trang theo dõi đơn của khách hàng.
            </p>
            <label className="ad-field" style={{ marginBottom: 12 }}>
              Lý do từ chối
              <select
                aria-label="Chọn lý do từ chối đơn"
                value={rejectPreset}
                onChange={(e) => setRejectPreset(e.target.value)}
              >
                {REJECT_REASONS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
                <option value="OTHER">Khác</option>
              </select>
            </label>
            {rejectPreset === 'OTHER' && (
              <label className="ad-field" style={{ marginBottom: 12 }}>
                Nhập lý do cụ thể
                <input
                  autoFocus
                  placeholder="Nhập lý do từ chối đơn…"
                  value={rejectCustom}
                  onChange={(e) => setRejectCustom(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void submitRejectOrder()}
                />
              </label>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button type="button" className="ap-secondary" onClick={() => setRejectTarget(null)}>
                Đóng
              </button>
              <button
                type="button"
                className="ap-primary"
                disabled={busyAction !== null || (rejectPreset === 'OTHER' && rejectCustom.trim().length < 3)}
                onClick={() => void submitRejectOrder()}
              >
                Xác nhận từ chối
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
