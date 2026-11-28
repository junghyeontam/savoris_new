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
  Search,
  ShoppingBag,
  Wallet,
} from 'lucide-react'
import { ApiError, get, put } from '../api/client'
import type { OrderManagementResponse, OrderResponse, TakeawayStage } from '../api/types'
import { useAuth } from '../auth'
import { ErrorNotice } from '../components/Feedback'
import { useToast } from '../components/Toast'
import { confirmDialog, promptDialog } from '../components/ui/Dialog'
import { PAYMENT_METHOD_LABEL, TAKEAWAY_STAGE_LABEL, isChainWide, isOwner } from '../lib/access'
import { ITEM_STATUS_LABEL, ORDER_TYPE_LABEL } from '../lib/format'
import { PageHeading, clock, dayTime, shiftIso, todayIso, useLiveBranch, useLiveChainOrders, vnd } from './shared'

type OrderTypeFilter = 'ALL' | 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY'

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
  COMPLETED: 'active',
  CANCELLED: '',
  REJECTED: '',
}

export function OrdersAdminPage({ branchId: forBranch, viewOnly: forcedView }: { branchId?: number; viewOnly?: boolean }) {
  const { can, branchId: ownBranchId, branches, setBranchId } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const chain = isChainWide(can)
  const branchId = forBranch ?? ownBranchId ?? undefined
  const activeBranchObj = branchId ? branches.find((b) => b.id === branchId) : undefined
  const canSeeAllTypes = can('ORDER_VIEW')
  const canSeePrices = can('PRICE_VIEW')
  const viewOnly = Boolean(forcedView) || isOwner(can) || (chain && !can('TAKEAWAY_MANAGE'))
  const canManageTakeaway = !viewOnly && can('TAKEAWAY_MANAGE')
  const canFulfill = !viewOnly && (can('TAKEAWAY_MANAGE') || can('SERVE') || can('PAYMENT_TAKE'))
  const canTakePayment = !viewOnly && can('PAYMENT_TAKE')

  const [typeFilter, setTypeFilter] = useState<OrderTypeFilter>(canSeeAllTypes ? 'TAKEAWAY' : 'TAKEAWAY')
  const [statusFilter, setStatusFilter] = useState<string>('')
  const [stageFilter, setStageFilter] = useState<string>('')
  const [paidFilter, setPaidFilter] = useState<string>('')
  const [search, setSearch] = useState('')
  const [from, setFrom] = useState(() => shiftIso(todayIso(), -6))
  const [to, setTo] = useState(todayIso)

  const [data, setData] = useState<OrderManagementResponse | null>(null)
  const [chainOverview, setChainOverview] = useState<{ total: number; pending: number; otherBranches: string[] } | null>(null)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const prevPendingRef = useRef<number | null>(null)

  const load = useCallback(async () => {
    try {
      const q = new URLSearchParams({ from, to })
      if (branchId) q.set('branchId', String(branchId))
      const effectiveType = canSeeAllTypes ? typeFilter : 'TAKEAWAY'
      if (effectiveType !== 'ALL') q.set('orderType', effectiveType)
      if (statusFilter) q.set('status', statusFilter)
      if (stageFilter) q.set('takeawayStage', stageFilter)
      if (paidFilter === 'PAID') q.set('paid', 'true')
      if (paidFilter === 'UNPAID') q.set('paid', 'false')
      if (search.trim()) q.set('search', search.trim())
      const res = await get<OrderManagementResponse>(`/orders/manage?${q}`)
      setData(res)
      setError('')

      // When a chain-wide role (OWNER / ACCOUNTANT) is filtered to a single branch, also check if other branches have takeaways
      if (chain && branchId && !forBranch) {
        try {
          const allQ = new URLSearchParams({ from, to, orderType: 'TAKEAWAY' })
          const allRes = await get<OrderManagementResponse>(`/orders/manage?${allQ}`)
          const otherOrders = (allRes.orders ?? []).filter((o) => o.branchId !== branchId)
          const otherPending = otherOrders.filter((o) => o.status === 'AWAITING_PAYMENT' || o.takeawayStage === 'PENDING').length
          const otherBranches = Array.from(new Set(otherOrders.map((o) => o.branchCode || `CN#${o.branchId}`)))
          setChainOverview({ total: otherOrders.length, pending: otherPending, otherBranches })
        } catch {
          setChainOverview(null)
        }
      } else {
        setChainOverview(null)
      }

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
  }, [branchId, chain, forBranch, canSeeAllTypes, from, to, typeFilter, statusFilter, stageFilter, paidFilter, search, toast])

  useEffect(() => {
    setLoading(true)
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
  const selected = useMemo(() => orders.find((o) => o.id === selectedId) ?? pagedOrders[0] ?? orders[0] ?? null, [orders, pagedOrders, selectedId])

  useEffect(() => {
    setPage(1)
  }, [branchId, typeFilter, statusFilter, stageFilter, paidFilter, search, from, to])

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

  async function rejectOrder(order: OrderResponse) {
    const reason = await promptDialog({
      title: `Từ chối đơn mang về ${order.code}`,
      label: 'Lý do từ chối (gửi hiển thị cho khách)',
      confirmLabel: 'Xác nhận từ chối',
      minLength: 3,
    })
    if (!reason) return
    await runAction('reject', `Đã từ chối đơn ${order.code}`, () =>
      put(`/orders/${order.id}/takeaway/reject`, { reason }),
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
  const kitchenAlreadyCooking = activeItems.some(
    (i) => i.needsKitchen !== false && (i.status === 'COOKING' || i.status === 'READY' || i.status === 'SERVED'),
  )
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
              ? 'Theo dõi toàn bộ đơn mang về, trạng thái chế biến, đóng gói và thanh toán theo phạm vi được cấp.'
              : 'Tiếp nhận, xác nhận gửi bếp, theo dõi chế biến, đóng gói, thu tiền và bàn giao đơn mang về đồng bộ trực tiếp.'
          }
          actions={
            <button type="button" className="ap-secondary" onClick={() => void load()}>
              <RefreshCw size={15} /> Làm mới
            </button>
          }
        />
      )}

      {error && <ErrorNotice message={error} onRetry={() => void load()} />}

      {chain && branchId && !forBranch && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            padding: '10px 14px',
            marginBottom: 14,
            borderRadius: 10,
            border: chainOverview && chainOverview.total > 0 ? '1px solid #f59e0b' : '1px solid #cbd5e1',
            background: chainOverview && chainOverview.total > 0 ? '#fffbeb' : '#f8fafc',
            color: '#1e293b',
            fontSize: 13.5,
          }}
        >
          <span>
            Đang lọc riêng phạm vi <strong>{activeBranchObj ? `${activeBranchObj.code} · ${activeBranchObj.name}` : `Chi nhánh #${branchId}`}</strong>.
            {chainOverview && chainOverview.total > 0 ? (
              <>
                {' '}Toàn chuỗi hiện có{' '}
                <strong>
                  {chainOverview.total} đơn mang về{chainOverview.pending > 0 ? ` (${chainOverview.pending} chờ xác nhận)` : ''}
                </strong>{' '}
                tại chi nhánh khác ({chainOverview.otherBranches.join(', ')}).
              </>
            ) : null}
          </span>
          <button type="button" className="ap-primary" onClick={() => setBranchId(null)}>
            Xem toàn chuỗi
          </button>
        </div>
      )}

      {/* Summary KPIs */}
      {summary && (
        <div className="ap-stat-grid" style={{ marginBottom: 16 }}>
          <div className="ap-stat-card tone-purple">
            <div className="ap-stat-top">
              <span className="ap-stat-icon"><ShoppingBag size={18} /></span>
              <span className="ap-stat-title">Tổng đơn mang về</span>
            </div>
            <strong>{summary.takeawayTotal}</strong>
            <small>Trong tổng {summary.totalOrders} đơn hàng</small>
          </div>
          <div className={`ap-stat-card tone-amber${summary.takeawayPending > 0 ? ' ap-stat-card--warn' : ''}`}>
            <div className="ap-stat-top">
              <span className="ap-stat-icon"><Bell size={18} /></span>
              <span className="ap-stat-title">Chờ tiếp nhận</span>
            </div>
            <strong>{summary.takeawayPending}</strong>
            <small>Cần xác nhận gửi bếp / kiểm tra thanh toán</small>
          </div>
          <div className="ap-stat-card tone-blue">
            <div className="ap-stat-top">
              <span className="ap-stat-icon"><Package size={18} /></span>
              <span className="ap-stat-title">Đang xử lý · Sẵn sàng</span>
            </div>
            <strong>{summary.takeawayInProgress + summary.takeawayReady}</strong>
            <small>{summary.takeawayInProgress} đang nấu/đóng gói · {summary.takeawayReady} chờ lấy</small>
          </div>
          <div className="ap-stat-card tone-emerald">
            <div className="ap-stat-top">
              <span className="ap-stat-icon"><CheckCircle2 size={18} /></span>
              <span className="ap-stat-title">{canSeePrices ? 'Doanh thu mang về' : 'Hoàn thành / Hủy'}</span>
            </div>
            <strong>{canSeePrices ? vnd(summary.takeawayRevenue) : summary.takeawayCompleted}</strong>
            <small>{summary.takeawayCompleted} hoàn thành · {summary.takeawayCancelled} hủy/từ chối</small>
          </div>
        </div>
      )}

      {/* Filters */}
      <section className="ad-panel" style={{ marginBottom: 16 }}>
        <div className="ad-panel-head" style={{ flexWrap: 'wrap', gap: 10 }}>
          {canSeeAllTypes ? (
            <div className="ad-tabs" role="tablist" aria-label="Loại đơn hàng" style={{ marginBottom: 0 }}>
              {([
                ['ALL', 'Tất cả đơn'],
                ['TAKEAWAY', 'Mang về'],
                ['DINE_IN', 'Tại nhà hàng'],
                ['DELIVERY', 'Giao hàng'],
              ] as [OrderTypeFilter, string][]).map(([k, lbl]) => (
                <button key={k} role="tab" aria-selected={typeFilter === k} className={typeFilter === k ? 'is-on' : ''} onClick={() => setTypeFilter(k)}>
                  {lbl}
                </button>
              ))}
            </div>
          ) : (
            <strong>Đơn đặt mang về</strong>
          )}
          <div className="ad-row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <label className="ap-filter-label">
              Từ ngày
              <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label className="ap-filter-label">
              Đến ngày
              <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
            </label>
            <select aria-label="Lọc trạng thái đơn" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">Tất cả trạng thái</option>
              <option value="AWAITING_PAYMENT">Chờ xác nhận / thanh toán</option>
              <option value="OPEN">Đang xử lý</option>
              <option value="COMPLETED">Hoàn thành</option>
              <option value="CANCELLED">Đã hủy</option>
            </select>
            <select aria-label="Lọc tiến độ mang về" value={stageFilter} onChange={(e) => setStageFilter(e.target.value)}>
              <option value="">Mọi bước mang về</option>
              {Object.entries(TAKEAWAY_STAGE_LABEL).map(([k, lbl]) => (
                <option key={k} value={k}>{lbl}</option>
              ))}
            </select>
            <select aria-label="Lọc thanh toán" value={paidFilter} onChange={(e) => setPaidFilter(e.target.value)}>
              <option value="">Mọi thanh toán</option>
              <option value="PAID">Đã thanh toán</option>
              <option value="UNPAID">Chưa thanh toán</option>
            </select>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Search size={14} />
              <input
                placeholder="Tìm mã đơn, tên, SĐT…"
                aria-label="Tìm kiếm đơn hàng"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          </div>
        </div>
      </section>

      {/* Master-detail */}
      <div className="ad-till">
        <ul className="ad-bill-list" aria-label="Danh sách đơn hàng">
          {loading && orders.length === 0 && <li className="ad-muted">Đang tải danh sách đơn…</li>}
          {!loading && orders.length === 0 && <li className="ad-muted">Không có đơn hàng nào khớp bộ lọc.</li>}
          {pagedOrders.map((o) => {
            const liveCount = (o.items ?? []).filter((i) => i.status !== 'CANCELLED').reduce((s, i) => s + (i.quantity ?? 0), 0)
            return (
            <li key={o.id}>
              <button
                className={`${selected?.id === o.id ? 'is-on ' : ''}${o.takeawayStage === 'PENDING' ? 'is-asked' : ''}`}
                onClick={() => setSelectedId(o.id!)}
              >
                <strong>
                  {o.code} · {ORDER_TYPE_LABEL[o.orderType ?? ''] ?? o.orderType}
                  {o.branchCode && !branchId ? ` (${o.branchCode})` : ''}
                </strong>
                <span>
                  {o.guestName ? `${o.guestName} · ` : o.tableId ? `Bàn ${o.tableId} · ` : ''}
                  {liveCount} phần ·{' '}
                  {o.takeawayStage ? (TAKEAWAY_STAGE_LABEL[o.takeawayStage] ?? o.takeawayStage) : (ORDER_STATUS_VI[o.status ?? ''] ?? o.status)}
                  {' · '}
                  {paymentLabelOf(o)}
                </span>
                {canSeePrices && <b>{vnd(o.totalAmount)}</b>}
                <small style={{ color: '#64748B' }}>
                  Đặt {dayTime(o.createdAt)}
                  {o.pickupAt ? ` · Nhận ${clock(o.pickupAt)}` : ''}
                  {o.handledByName ? ` · NV: ${o.handledByName}` : ''}
                </small>
              </button>
            </li>
            )
          })}
          {totalPages > 1 && (
            <li style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', fontSize: 12.5 }}>
              <button type="button" className="ap-secondary" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Trước</button>
              <span>Trang {safePage}/{totalPages} ({orders.length} đơn)</span>
              <button type="button" className="ap-secondary" disabled={safePage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Sau</button>
            </li>
          )}
        </ul>

        {selected ? (
          <section className="ad-invoice" aria-label={`Chi tiết đơn ${selected.code}`}>
            <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h2 style={{ margin: 0 }}>
                  {selected.code} · {ORDER_TYPE_LABEL[selected.orderType ?? ''] ?? selected.orderType}
                </h2>
                <span>
                  {selected.branchCode ? `${selected.branchCode} · ${selected.branchName} · ` : ''}
                  Đặt lúc {dayTime(selected.createdAt)}
                  {selected.pickupAt ? ` · Giờ nhận dự kiến: ${dayTime(selected.pickupAt)}` : ''}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {selected.takeawayStage && (
                  <span className={`ap-status ${STAGE_CLASS[selected.takeawayStage] ?? ''}`}>
                    {TAKEAWAY_STAGE_LABEL[selected.takeawayStage] ?? selected.takeawayStage}
                  </span>
                )}
                <span className={`ap-status ${selected.paid ? 'active' : selected.paymentStatus === 'REFUNDED' ? '' : 'pending'}`}>
                  {paymentLabelOf(selected)}
                </span>
              </div>
            </header>

            <div style={{ margin: '10px 0', padding: '10px 12px', borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: 13 }}>
              <div>
                <strong>Khách hàng:</strong> {selected.guestName || (selected.tableId ? `Bàn ${selected.tableId}` : 'Khách tại quầy')}
                {selected.guestPhone ? ` · SĐT: ${selected.guestPhone}` : ''}
              </div>
              {selected.handledByName && (
                <div>
                  <strong>Nhân viên xử lý:</strong> {selected.handledByName}
                  {selected.confirmedByName ? ` · Xác nhận: ${selected.confirmedByName}` : ''}
                  {selected.packedByName ? ` · Đóng gói: ${selected.packedByName}` : ''}
                </div>
              )}
              {selected.payMethod && (
                <div>
                  <strong>Phương thức:</strong> {PAYMENT_METHOD_LABEL[selected.payMethod] ?? selected.payMethod}
                  {selected.transferClaimedAt ? ` (Khách đã báo chuyển lúc ${clock(selected.transferClaimedAt)})` : ''}
                </div>
              )}
              {selected.notes && <div><strong>Ghi chú đơn:</strong> {selected.notes}</div>}
              {selected.cancelReason && <div style={{ color: '#b91c1c' }}><strong>Lý do hủy / từ chối:</strong> {selected.cancelReason}</div>}
            </div>

            <table className="ap-table ad-num">
              <thead>
                <tr>
                  <th>Món ăn</th>
                  <th>Trạng thái bếp</th>
                  {canSeePrices && <th>Thành tiền</th>}
                </tr>
              </thead>
              <tbody>
                {(selected.items ?? []).map((i) => (
                  <tr key={i.id}>
                    <td>
                      <strong>{i.quantity} × {i.itemName}</strong>
                      {i.notes && <small style={{ display: 'block', color: '#64748B' }}>Ghi chú: {i.notes}</small>}
                    </td>
                    <td>{ITEM_STATUS_LABEL[i.status ?? ''] ?? i.status}</td>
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
                  <tr><td colSpan={2}>VAT</td><td>{vnd(selected.vatAmount)}</td></tr>
                  <tr className="ad-grand"><td colSpan={2}>Tổng cộng</td><td>{vnd(selected.totalAmount)}</td></tr>
                  <tr><td colSpan={2}>Đã thanh toán / Còn phải thu</td><td>{vnd(selected.paidAmount)} / <strong>{vnd(selected.remainingAmount)}</strong></td></tr>
                </tfoot>
              )}
            </table>

            {/* Lifecycle timeline timestamps */}
            {isTakeaway && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, fontSize: 12, color: '#64748B', marginTop: 10 }}>
                {selected.confirmedAt && <span><Clock size={12} /> Xác nhận: {dayTime(selected.confirmedAt)}</span>}
                {selected.packedAt && <span><Package size={12} /> Đóng gói: {dayTime(selected.packedAt)}</span>}
                {selected.readyForPickupAt && <span><PackageCheck size={12} /> Sẵn sàng nhận: {dayTime(selected.readyForPickupAt)}</span>}
              </div>
            )}

            {/* View-only notice for chain oversight roles */}
            {viewOnly && isTakeaway && (selected.status === 'AWAITING_PAYMENT' || stage === 'PENDING') && (
              <div
                style={{
                  marginTop: 14,
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: '#fffbeb',
                  border: '1px solid #fde68a',
                  color: '#92400e',
                  fontSize: 13,
                }}
              >
                Tài khoản đang ở <strong>Chế độ xem</strong> (giám sát toàn chuỗi). Để xác nhận gửi bếp, từ chối hoặc xử lý đơn này, đăng nhập bằng <strong>Quản lý chi nhánh</strong>, <strong>Lễ tân</strong> hoặc <strong>Thu ngân</strong> của chi nhánh {selected.branchCode || `#${selected.branchId}`}.
              </div>
            )}

            {/* Action buttons strictly by Permission */}
            {!viewOnly && isTakeaway && selected.status !== 'COMPLETED' && selected.status !== 'CANCELLED' && (
              <div className="ad-actions" style={{ marginTop: 14, flexWrap: 'wrap' }}>
                {canManageTakeaway && (selected.status === 'AWAITING_PAYMENT' || stage === 'PENDING') && (
                  <>
                    <button
                      disabled={busyAction !== null}
                      onClick={() => void confirmOrder(selected)}
                    >
                      <Check size={15} /> Xác nhận &amp; gửi bếp
                    </button>
                    {!selected.paid && (
                      <button type="button" className="ap-secondary" disabled={busyAction !== null} onClick={() => void rejectOrder(selected)}>
                        <Ban size={15} /> Từ chối đơn
                      </button>
                    )}
                  </>
                )}

                {canFulfill && selected.status === 'OPEN' && allDishesReady && stage !== 'PACKING' && stage !== 'READY_FOR_PICKUP' && (
                  <button
                    className="ap-secondary"
                    disabled={busyAction !== null}
                    onClick={() => void runAction('pack', `Đơn ${selected.code} đang đóng gói`, () => put(`/orders/${selected.id}/takeaway/pack`))}
                  >
                    <Package size={15} /> Bắt đầu đóng gói
                  </button>
                )}

                {canFulfill && selected.status === 'OPEN' && allDishesReady && stage !== 'READY_FOR_PICKUP' && (
                  <button
                    disabled={busyAction !== null}
                    onClick={() => void runAction('ready', `Đơn ${selected.code} đã sẵn sàng nhận món`, () => put(`/orders/${selected.id}/takeaway/ready`))}
                  >
                    <PackageCheck size={15} /> Sẵn sàng nhận món
                  </button>
                )}

                {canTakePayment && !selected.paid && (
                  <button type="button" onClick={() => navigate(`/admin/billing?order=${selected.id}`)}>
                    <Wallet size={15} /> Thu tiền tại quầy
                  </button>
                )}

                {canFulfill && selected.status === 'OPEN' && allDishesReady && selected.paid && (
                  <button
                    disabled={busyAction !== null}
                    onClick={() => void runAction('handover', `Đã bàn giao & hoàn thành đơn ${selected.code}`, () => put(`/orders/${selected.id}/takeaway/handover`))}
                  >
                    <CheckCircle2 size={15} /> Bàn giao &amp; Hoàn thành
                  </button>
                )}

                {canTakePayment && !selected.paid && selected.status === 'OPEN' && !kitchenAlreadyCooking && (
                  <button type="button" className="ap-secondary" disabled={busyAction !== null} onClick={() => void cancelOrder(selected)}>
                    <Ban size={15} /> Hủy đơn
                  </button>
                )}

                {selected.status === 'OPEN' && !allDishesReady && (
                  <span className="ad-muted" style={{ fontSize: 12.5 }}>Đang chờ bếp/bar hoàn thành tất cả món trước khi đóng gói &amp; bàn giao.</span>
                )}
                {selected.status === 'OPEN' && allDishesReady && !selected.paid && (
                  <span className="ad-muted" style={{ fontSize: 12.5 }}>Món đã xong — cần thu ngân xác nhận thanh toán trước khi bàn giao hoàn tất.</span>
                )}
              </div>
            )}
          </section>
        ) : (
          <div className="ap-empty">
            <ShoppingBag size={28} />
            <p>Chọn một đơn hàng bên trái để xem chi tiết món, trạng thái bếp và thanh toán.</p>
          </div>
        )}
      </div>
    </div>
  )
}
