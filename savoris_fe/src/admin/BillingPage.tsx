import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Award, Ban, Check, CheckCircle2, Copy, Download, FileSpreadsheet, Landmark, Maximize2, Printer, QrCode, RefreshCw, Scissors, Search, ShoppingBag, Ticket, Undo2, Wallet, X } from 'lucide-react'
import { ApiError, del, get, post, postWithHeaders, put, subscribeEvents } from '../api/client'
import { mediaUrl } from '../api/site'
import type { CustomerResponse, OrderResponse } from '../api/types'
import type { ApprovalResponse, CashSessionResponse, InvoiceResponse, OrderVietQrResponse } from '../api/admin-types'
import { useAuth } from '../auth'
import { ErrorNotice } from '../components/Feedback'
import { useToast } from '../components/Toast'
import { confirmDialog, promptDialog } from '../components/ui/Dialog'
import { APPROVAL_STATUS_LABEL, APPROVAL_TYPE_LABEL, PAYMENT_METHOD_LABEL, REFUND_STATUS_LABEL, ROLE_NAME, TAKEAWAY_STAGE_LABEL, approvalDone, isOwner } from '../lib/access'
import type { RefundResponse } from '../api/admin-types'
import { chime, unlockSound } from '../lib/chime'
import { ITEM_STATUS_LABEL, ORDER_TYPE_LABEL } from '../lib/format'
import { bankDisplayName } from '../lib/vietqr-banks'
import { readDecimalInput, readIntInput } from '../lib/number-input'
import { PageHeading, clock, dayTime, downloadCsv, downloadExcel, shiftIso, todayIso, useLiveBranch, vnd } from './shared'
import { CounterOrderComposer } from './CounterOrderComposer'

type Tab = 'till' | 'approvals' | 'invoices' | 'sessions' | 'mine'

export function BillingPage({ branchId: forBranch, viewOnly: forcedView }: { branchId?: number; viewOnly?: boolean }) {
  const { can, branchId: own } = useAuth()
  const branchId = forBranch ?? own
  const viewOnly = forcedView || isOwner(can)
  const cashier = !viewOnly && can('PAYMENT_TAKE')
  const decides = !viewOnly && can('APPROVAL_DECIDE')
  const seesApprovals = can('APPROVAL_VIEW')
  const tabs: [Tab, string][] = [
    ...(cashier ? [['till', 'Chờ thanh toán'] as [Tab, string]] : []),
    ...(seesApprovals ? [['approvals', 'Hàng chờ duyệt'] as [Tab, string]] : []),
    ['invoices', 'Hóa đơn'],
    ...(can('PAYMENT_VIEW') ? [['sessions', 'Ca thu ngân'] as [Tab, string]] : []),
    ...(cashier ? [['mine', 'Yêu cầu của tôi'] as [Tab, string]] : []),
  ]
  const [tab, setTab] = useState<Tab>(tabs[0][0])
  const activeTab = tabs.some(([k]) => k === tab) ? tab : tabs[0][0]

  return <div className={forBranch ? 'ad-embedded' : 'ap-page ad-billing'}>
    {!forBranch && <PageHeading kicker="SAVORIS · VẬN HÀNH" title="Thanh toán" viewOnly={viewOnly}
      subtitle={cashier ? 'Thu tiền mặt / Thẻ / VietQR tại quầy, tạo đơn mang về, tách hóa đơn, giảm giá, hoàn tiền và chốt ca.' : decides ? 'Duyệt yêu cầu và theo dõi hóa đơn của chi nhánh.' : 'Hóa đơn đã thanh toán, ca thu ngân và đối soát.'} />}
    <div className="ad-tabs" role="tablist" aria-label="Thanh toán">{tabs.map(([key, label]) =>
      <button key={key} role="tab" aria-selected={activeTab === key} className={activeTab === key ? 'is-on' : ''} onClick={() => setTab(key)}>{label}</button>)}
    </div>
    {activeTab === 'till' && branchId && <Till branchId={branchId} />}
    {activeTab === 'approvals' && <ApprovalQueue branchId={branchId} decide={decides} />}
    {activeTab === 'invoices' && <Invoices branchId={branchId} canRefund={!viewOnly && can('REFUND_REQUEST')} canSettle={!viewOnly && can('PAYMENT_TAKE')} />}
    {activeTab === 'sessions' && <CashSessions branchId={branchId} canManageSession={!viewOnly && can('CASH_SESSION')} />}
    {activeTab === 'mine' && <MyRequests />}
  </div>
}

// ── Cashier: bills waiting to be paid ─────────────────────────────────────────────────────────────────

function Till({ branchId }: { branchId: number }) {
  const toast = useToast()
  const initialOrderId = typeof window !== 'undefined' ? (Number(new URLSearchParams(window.location.search).get('order')) || null) : null
  const [orders, setOrders] = useState<OrderResponse[]>([])
  const [refundsDue, setRefundsDue] = useState<OrderResponse[]>([])
  const [session, setSession] = useState<CashSessionResponse | null>(null)
  const [selected, setSelected] = useState<number | null>(initialOrderId)
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'DINE_IN' | 'TAKEAWAY'>('ALL')
  const [query, setQuery] = useState('')
  const [composing, setComposing] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const [o, s, rf] = await Promise.all([
        get<OrderResponse[]>(`/orders/branch/${branchId}`),
        get<CashSessionResponse | null>('/payments/cash-session').catch(() => null),
        get<OrderResponse[]>(`/orders/branch/${branchId}/refunds-due`).catch(() => [] as OrderResponse[]),
      ])
      setOrders(o); setSession(s || null); setRefundsDue(Array.isArray(rf) ? rf : []); setError('')
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Không tải được hóa đơn') }
  }, [branchId])
  useEffect(() => { void load() }, [load])
  useEffect(() => { unlockSound() }, [])
  useLiveBranch(branchId, () => { void load() })

  // Asked-for bills first, then web takeaway waiting for money, then the rest
  const sorted = useMemo(() => {
    const q = query.trim().toLowerCase()
    return [...orders]
      .filter((o) => typeFilter === 'ALL' || o.orderType === typeFilter)
      .filter((o) => !q
        || (o.code ?? '').toLowerCase().includes(q)
        || (o.guestName ?? '').toLowerCase().includes(q)
        || (o.guestPhone ?? '').toLowerCase().includes(q))
      .sort((a, b) => rank(a) - rank(b) || (a.id ?? 0) - (b.id ?? 0))
  }, [orders, typeFilter, query])
  const order = orders.find((o) => o.id === selected)

  async function openSession() {
    const cash = await promptDialog({ title: 'Mở ca thu ngân', label: 'Tiền đầu ca (VND)', confirmLabel: 'Mở ca', type: 'number' })
    if (cash == null) return
    try { await post('/payments/cash-session', { openingCash: Number(cash) || 0 }); toast('Đã mở ca'); await load() }
    catch (e) { toast(e instanceof ApiError ? e.message : 'Không mở được ca', true) }
  }
  async function closeSession() {
    const counted = await promptDialog({ title: 'Chốt ca', label: `Tiền mặt đếm được (dự kiến ${vnd(session?.expectedCash)})`, confirmLabel: 'Chốt ca', type: 'number' })
    if (counted == null) return
    try {
      const closed = await put<CashSessionResponse>('/payments/cash-session/close', { countedCash: Number(counted) || 0 })
      setComposing(false)
      toast(`Đã chốt ca: ${closed.invoiceCount} hóa đơn, chênh lệch ${vnd(closed.difference)}`)
      await load()
    } catch (e) { toast(e instanceof ApiError ? e.message : 'Không chốt được ca', true) }
  }
  async function settleTransferRefund(o: OrderResponse) {
    if (!o.id) return
    const ok = await confirmDialog({
      title: `Xác nhận đã hoàn tiền ${o.code}?`,
      message: `Khách đã báo chuyển khoản ${vnd(o.totalAmount)} trước khi đơn bị hủy. Xác nhận đã hoàn trả lại cho khách?`,
      confirmLabel: 'Đã hoàn tiền',
    })
    if (!ok) return
    try { await put(`/orders/${o.id}/refund-settled`); toast(`Đã tất toán hoàn tiền ${o.code}`); await load() }
    catch (e) { toast(e instanceof ApiError ? e.message : 'Không cập nhật được', true) }
  }

  return <>
    {error && <ErrorNotice message={error} onRetry={() => void load()} />}
    <div className="ad-session">
      {session
        ? <><span>Ca mở lúc {clock(session.openedAt)} · {session.invoiceCount} hóa đơn · tiền mặt {vnd(session.totalCash)} · thẻ {vnd(session.totalCard)} · chuyển khoản {vnd(session.totalTransfer)}</span>
          <div className="ad-row">
            <button onClick={() => { setComposing(true); setSelected(null) }}><ShoppingBag size={15} /> Tạo đơn mang về tại quầy</button>
            <button className="ap-secondary" onClick={() => void closeSession()}>Chốt ca</button>
          </div></>
        : <><span>Chưa mở ca thu ngân. Vui lòng mở ca trước khi tạo đơn tại quầy và thu tiền.</span>
          <div className="ad-row">
            <button onClick={() => void openSession()}>Mở ca</button>
          </div></>}
    </div>
    {refundsDue.length > 0 && <section className="ad-panel" aria-label="Đơn chuyển khoản đã hủy cần hoàn tiền">
      <div className="ad-panel-head">
        <h2>Đơn chuyển khoản đã hủy cần hoàn tiền ({refundsDue.length})</h2>
      </div>
      <ul className="ad-list">
        {refundsDue.map((o) => <li key={o.id}>
          <span><strong>{o.code}</strong> · {o.guestName ?? 'Khách web'} ({o.guestPhone ?? '—'}) · <b>{vnd(o.totalAmount)}</b></span>
          <button className="ap-secondary" onClick={() => void settleTransferRefund(o)}>Đã hoàn tiền</button>
        </li>)}
      </ul>
    </section>}
    {composing && session ? (
      <CounterOrderComposer
        branchId={branchId}
        onCancel={() => setComposing(false)}
        onCreated={async (created) => {
          setComposing(false)
          await load()
          if (created.id) setSelected(created.id)
        }}
      />
    ) : (
      <>
        <div className="ad-row" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
          <div className="ad-seg" role="group" aria-label="Lọc loại hóa đơn">
            {([['ALL', 'Tất cả'], ['DINE_IN', 'Tại bàn'], ['TAKEAWAY', 'Mang về']] as const).map(([k, lbl]) => (
              <button key={k} type="button" className={typeFilter === k ? 'is-on' : ''} onClick={() => setTypeFilter(k)}>{lbl}</button>
            ))}
          </div>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm theo mã đơn, tên hoặc SĐT…"
            aria-label="Tìm hóa đơn tại quầy"
            style={{ minWidth: 220 }}
          />
        </div>
        <div className="ad-till">
          <ul className="ad-bill-list" aria-label="Hóa đơn chờ thanh toán">
            {sorted.map((o) => <li key={o.id}><button className={`${selected === o.id ? 'is-on ' : ''}${o.status === 'AWAITING_PAYMENT' || o.takeawayStage === 'PENDING' ? 'is-asked' : ''}`} onClick={() => setSelected(o.id!)}>
              <strong>{o.orderType === 'DINE_IN' ? (o.tableName ? `Bàn ${o.tableName}` : `Bàn ${o.tableId}`) : ORDER_TYPE_LABEL[o.orderType ?? ''] ?? 'Mang về'} · {o.code}</strong>
              <span>
                {o.guestName ? `${o.guestName} · ` : ''}
                {o.takeawayStage ? `${TAKEAWAY_STAGE_LABEL[o.takeawayStage] ?? o.takeawayStage} · ` : ''}
                {o.paid ? 'Đã thu tiền' : o.status === 'AWAITING_PAYMENT' ? 'Chờ trả tiền / xác nhận' : `Mở lúc ${clock(o.createdAt)}`}
              </span>
              <b>{vnd(o.totalAmount)}</b>
              {!o.paid && o.transferClaimedAt && <i className="ad-flag is-transfer">Khách báo đã CK</i>}
              {(o.pendingApprovals?.length ?? 0) > 0 && <i className="ad-flag">Chờ duyệt</i>}
            </button></li>)}
            {sorted.length === 0 && <li className="ad-muted">Không có hóa đơn đang mở.</li>}
          </ul>
          {order ? (
            <BillDetail key={order.id} order={order} hasOpenSession={Boolean(session)} onOpenSession={openSession} onChanged={load} />
          ) : (
            <div className="ap-empty">
              <Wallet size={28} />
              {session ? (
                <>
                  <p>Chọn một hóa đơn bên trái để <strong>thu tiền mặt / thẻ / VietQR</strong>, hoặc tạo đơn bán mang về trực tiếp tại quầy.</p>
                  <button onClick={() => setComposing(true)}><ShoppingBag size={15} /> Tạo đơn mang về tại quầy</button>
                </>
              ) : (
                <>
                  <p>Chưa mở ca thu ngân. Hãy <strong>mở ca</strong> trước khi tạo đơn bán mang về tại quầy hoặc thu tiền hóa đơn.</p>
                  <button onClick={() => void openSession()}>Mở ca thu ngân</button>
                </>
              )}
            </div>
          )}
        </div>
      </>
    )}
  </>
}

const rank = (o: OrderResponse) => (o.status === 'AWAITING_PAYMENT' || o.takeawayStage === 'PENDING' ? 0 : 1)

function newIdempotencyKey(orderId?: number) {
  const rand = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  return `pay-${orderId ?? '0'}-${rand}`
}

function BillDetail({ order, hasOpenSession, onOpenSession, onChanged }: { order: OrderResponse; hasOpenSession: boolean; onOpenSession: () => Promise<void>; onChanged: () => Promise<void> }) {
  const toast = useToast()
  const [percent, setPercent] = useState('')
  const [reason, setReason] = useState('')
  const [promoCode, setPromoCode] = useState(order.promotionCode ?? '')
  const [promoBusy, setPromoBusy] = useState(false)
  const [memberPhone, setMemberPhone] = useState('')
  const [member, setMember] = useState<CustomerResponse | null>(null)
  const [pointsInput, setPointsInput] = useState(order.pointsUsed ? String(order.pointsUsed) : '')
  const [loyaltyBusy, setLoyaltyBusy] = useState(false)
  const [method, setMethod] = useState<'CASH' | 'CARD' | 'BANK_TRANSFER'>(order.payMethod === 'BANK_TRANSFER' ? 'BANK_TRANSFER' : 'CASH')
  useEffect(() => { setMethod(order.payMethod === 'BANK_TRANSFER' ? 'BANK_TRANSFER' : 'CASH') }, [order.id, order.payMethod])
  useEffect(() => { setPromoCode(order.promotionCode ?? '') }, [order.id, order.promotionCode])
  useEffect(() => {
    setPointsInput(order.pointsUsed ? String(order.pointsUsed) : '')
    if (!order.customerId) {
      setMember(null)
      setMemberPhone('')
      return
    }
    let active = true
    void get<CustomerResponse>(`/customers/${order.customerId}`)
      .then((c) => { if (active) setMember(c) })
      .catch(() => { if (active) setMember(null) })
    return () => { active = false }
  }, [order.id, order.customerId, order.pointsUsed])
  const [splitMode, setSplitMode] = useState(false)
  const [splitMethod2, setSplitMethod2] = useState<'CASH' | 'CARD' | 'BANK_TRANSFER'>('CARD')
  const [splitAmount1, setSplitAmount1] = useState('')
  const [cash, setCash] = useState('')
  const [reference, setReference] = useState('')
  const [justPaid, setJustPaid] = useState(false)
  const [payBusy, setPayBusy] = useState(false)
  const [handoverBusy, setHandoverBusy] = useState(false)
  const [splitBillOpen, setSplitBillOpen] = useState(false)
  const [splitItemIds, setSplitItemIds] = useState<number[]>([])
  const [vietQr, setVietQr] = useState<OrderVietQrResponse | null>(null)
  const [vietQrLoading, setVietQrLoading] = useState(false)
  const [vietQrError, setVietQrError] = useState('')
  const [qrImgError, setQrImgError] = useState(false)
  const [qrModalOpen, setQrModalOpen] = useState(false)
  const [qrReloadSeq, setQrReloadSeq] = useState(0)
  const [idempotencyKey, setIdempotencyKey] = useState(() => newIdempotencyKey(order.id))
  const prevPaidRef = useRef(Boolean(order.paid))
  useEffect(() => { setIdempotencyKey(newIdempotencyKey(order.id)) }, [order.id, method, splitMode, splitAmount1, order.totalAmount])
  const paid = Boolean(order.paid) || justPaid
  const items = (order.items ?? []).filter((i) => i.status !== 'CANCELLED')
  const splittableItems = items.filter((i) => i.status !== 'VOID_REQUESTED' && i.id != null)
  const readyItems = items.filter((i) => i.status === 'READY' && i.id != null)
  const unfinished = items.some((i) => i.status !== 'READY' && i.status !== 'SERVED')
  const allPrepared = items.length > 0 && items.every((i) => i.status === 'READY' || i.status === 'SERVED')
  const canHandover = order.orderType !== 'DINE_IN' && order.status === 'OPEN' && readyItems.length > 0
  const isTakeaway = order.orderType === 'TAKEAWAY'
  const isWebTakeaway = isTakeaway && order.orderSource === 'WEB_TAKEAWAY'
  const isHandedOver = isTakeaway && order.takeawayStage === 'HANDED_OVER'
  const canCompleteTakeawayHandover = isTakeaway && order.status === 'OPEN' && allPrepared
  const discountPending = order.pendingApprovals?.includes('DISCOUNT')
  const voidPending = items.some((i) => i.status === 'VOID_REQUESTED')
  const canSplitBill = !paid && !discountPending
    && !(order.discountAmount ?? 0) && !(order.manualDiscountAmount ?? 0) && !(order.pointsDiscount ?? 0)
    && splittableItems.length > 1
  const canCancelUnpaid = !paid && order.orderType !== 'DINE_IN'
  const total = order.totalAmount ?? 0
  const altSplitMethods = (['CASH', 'CARD', 'BANK_TRANSFER'] as const).filter((m) => m !== method)
  const effectiveSplitMethod2 = splitMethod2 === method ? altSplitMethods[0] : splitMethod2
  const part1 = splitMode ? Math.max(0, Number(splitAmount1) || 0) : total
  const part2 = splitMode ? Math.max(0, total - part1) : 0
  const splitValid = !splitMode || (part1 > 0 && part2 > 0 && part1 + part2 === total && method !== effectiveSplitMethod2)
  const cashTarget = splitMode ? (method === 'CASH' ? part1 : effectiveSplitMethod2 === 'CASH' ? part2 : 0) : (method === 'CASH' ? total : 0)
  const transferTarget = splitMode
    ? (method === 'BANK_TRANSFER' ? part1 : 0) + (effectiveSplitMethod2 === 'BANK_TRANSFER' ? part2 : 0)
    : (method === 'BANK_TRANSFER' ? total : 0)
  const change = cashTarget > 0 && cash ? Number(cash) - cashTarget : null
  const cashQuickOptions = cashTarget > 0 ? [cashTarget, ...[100000, 200000, 500000, 1000000].filter((v) => v > cashTarget)].slice(0, 4) : []
  const orderExt = order as OrderResponse & { serviceChargePercent?: number; serviceChargeAmount?: number }
  const resolvedQrUrl = vietQr?.qrUrl ? (mediaUrl(vietQr.qrUrl) ?? vietQr.qrUrl) : null

  useEffect(() => {
    if (!prevPaidRef.current && order.paid && !justPaid) {
      chime(2)
      toast(`Đã nhận chuyển khoản VietQR cho đơn ${order.code}`)
    }
    prevPaidRef.current = Boolean(order.paid)
  }, [order.paid, order.code, justPaid, toast])

  useEffect(() => {
    if (paid || !order.id || transferTarget <= 0 || transferTarget > total) {
      setVietQr(null)
      setVietQrError('')
      setVietQrLoading(false)
      return
    }
    let cancelled = false
    const query = transferTarget < total ? `?amount=${Math.round(transferTarget)}` : ''
    const delay = splitMode ? 220 : 0
    const timer = window.setTimeout(() => {
      setVietQrLoading(true)
      setVietQrError('')
      get<OrderVietQrResponse>(`/payments/orders/${order.id}/vietqr${query}`)
        .then((res) => {
          if (cancelled) return
          if (res && typeof res === 'object' && 'orderCode' in res) {
            setVietQr(res)
            setQrImgError(false)
          } else {
            setVietQr(null)
          }
        })
        .catch((e) => {
          if (cancelled) return
          setVietQr(null)
          setVietQrError(e instanceof ApiError ? e.message : 'Không tải được mã VietQR')
        })
        .finally(() => {
          if (!cancelled) setVietQrLoading(false)
        })
    }, delay)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [paid, order.id, transferTarget, total, splitMode, qrReloadSeq])

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text)
      toast(`Đã sao chép ${label}`)
    } catch {
      toast(`Không sao chép được ${label}`, true)
    }
  }

  async function run(label: string, call: () => Promise<unknown>) {
    try { await call(); if (label) toast(label); await onChanged() }
    catch (e) { toast(e instanceof ApiError ? e.message : 'Không thực hiện được', true) }
  }
  async function discount() {
    try {
      const result = await put<OrderResponse>(`/orders/${order.id}/discount`, { percent: Number(percent), reason })
      toast(result.pendingApprovals?.includes('DISCOUNT') ? 'Vượt ngưỡng: đã gửi quản lý duyệt' : 'Đã giảm giá')
      setPercent(''); setReason('')
      await onChanged()
    } catch (e) { toast(e instanceof ApiError ? e.message : 'Không giảm giá được', true) }
  }
  async function applyPromo() {
    const code = promoCode.trim().toUpperCase()
    if (!code || promoBusy) return
    setPromoBusy(true)
    try {
      const result = await put<OrderResponse>(`/orders/${order.id}/promotion`, { code })
      setPromoCode(result.promotionCode ?? code)
      toast(`Đã áp mã ${result.promotionCode ?? code} (−${vnd(result.discountAmount)})`)
      await onChanged()
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không áp dụng được mã giảm giá', true)
    } finally {
      setPromoBusy(false)
    }
  }
  async function removePromo() {
    if (promoBusy) return
    setPromoBusy(true)
    try {
      await del<OrderResponse>(`/orders/${order.id}/promotion`)
      setPromoCode('')
      toast('Đã gỡ mã giảm giá')
      await onChanged()
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không gỡ được mã giảm giá', true)
    } finally {
      setPromoBusy(false)
    }
  }
  const currentPointsUsed = order.pointsUsed ?? 0
  const memberAvailableTotal = (member?.points ?? 0) + (member && member.id === order.customerId ? currentPointsUsed : 0)
  const maxBillPoints = Math.floor(Math.max(0, (order.subtotal ?? 0) - (order.discountAmount ?? 0)) / 1000)
  const maxLoyaltyPoints = Math.min(memberAvailableTotal, maxBillPoints)

  async function lookupMember() {
    if (!memberPhone.trim()) return
    setLoyaltyBusy(true)
    try {
      const found = await get<CustomerResponse>(`/customers/by-phone?phone=${encodeURIComponent(memberPhone.trim())}`)
      setMember(found)
      setPointsInput('')
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không tìm thấy hội viên với SĐT này', true)
    } finally {
      setLoyaltyBusy(false)
    }
  }

  async function applyMemberLoyalty(targetPoints?: number) {
    if (!member || loyaltyBusy) return
    const pts = targetPoints != null ? targetPoints : Math.max(0, Math.min(maxLoyaltyPoints, Number(pointsInput) || 0))
    setLoyaltyBusy(true)
    try {
      await put<OrderResponse>(`/orders/${order.id}/loyalty`, { customerId: member.id, pointsToUse: pts })
      setPointsInput(pts > 0 ? String(pts) : '')
      toast(pts > 0 ? `Đã đổi ${pts} điểm (−${vnd(pts * 1000)})` : `Đã gắn hội viên ${member.fullName ?? member.phone}`)
      await onChanged()
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không áp dụng được điểm thưởng', true)
    } finally {
      setLoyaltyBusy(false)
    }
  }
  async function pay() {
    if (payBusy) return
    setPayBusy(true)
    try {
      await run('', async () => {
        const body = splitMode
          ? {
              orderId: order.id,
              tenders: [
                { method, amount: part1, cashReceived: method === 'CASH' ? Number(cash) : undefined, referenceCode: method !== 'CASH' ? (reference || undefined) : undefined },
                { method: effectiveSplitMethod2, amount: part2, cashReceived: effectiveSplitMethod2 === 'CASH' ? Number(cash) : undefined, referenceCode: effectiveSplitMethod2 !== 'CASH' ? (reference || undefined) : undefined },
              ],
            }
          : { orderId: order.id, paymentMethod: method, cashReceived: method === 'CASH' ? Number(cash) : undefined, referenceCode: reference || undefined }
        await postWithHeaders('/payments', body, { 'Idempotency-Key': idempotencyKey })
        setJustPaid(true)
        toast(change && change > 0 ? `Đã thu tiền · trả lại ${vnd(change)}` : 'Đã thu tiền')
        if (!unfinished && !isTakeaway) await put(`/orders/${order.id}/complete`)
      })
    } finally {
      setPayBusy(false)
    }
  }
  async function handoverReadyItems() {
    if (handoverBusy || readyItems.length === 0) return
    setHandoverBusy(true)
    try {
      await run('Đã giao món cho khách', async () => {
        for (const item of readyItems) {
          await put(`/kitchen/items/${item.id}/served`)
        }
      })
    } finally {
      setHandoverBusy(false)
    }
  }

  return <section className="ad-invoice" aria-label={`Hóa đơn ${order.code}`}>
    <div className="ad-print">
      <header>
        <h2>Hóa đơn {order.code}</h2>
        <span>
          {order.orderType === 'DINE_IN' ? (order.tableName ? `Bàn ${order.tableName}` : `Bàn ${order.tableId}`) : ORDER_TYPE_LABEL[order.orderType ?? '']} · {dayTime(order.createdAt)}
          {order.guestName ? ` · ${order.guestName}${order.guestPhone ? ` (${order.guestPhone})` : ''}` : ''}
          {order.pickupAt ? ` · Nhận ${dayTime(order.pickupAt)}` : ''}
          {order.takeawayStage ? ` · ${TAKEAWAY_STAGE_LABEL[order.takeawayStage] ?? order.takeawayStage}` : ''}
        </span>
      </header>
      <table className="ap-table ad-num"><tbody>
        {items.map((i) => <tr key={i.id}><td>{i.quantity} × {i.itemName}
          {i.status && <small style={{ marginLeft: 8, color: '#64748B' }}>({ITEM_STATUS_LABEL[i.status] ?? i.status})</small>}
          {i.notes ? <small>{i.notes}</small> : null}</td><td>{vnd(i.amount)}</td></tr>)}
      </tbody><tfoot>
        <tr><td>Tạm tính</td><td>{vnd(order.subtotal)}</td></tr>
        {(order.discountAmount ?? 0) > 0 && <tr><td>Mã giảm giá{order.promotionCode ? ` (${order.promotionCode})` : ''}</td><td>−{vnd(order.discountAmount)}</td></tr>}
        {(order.pointsDiscount ?? 0) > 0 && <tr><td>Điểm thưởng</td><td>−{vnd(order.pointsDiscount)}</td></tr>}
        {(order.manualDiscountAmount ?? 0) > 0 && <tr><td>Giảm {order.manualDiscountPercent}% ({order.manualDiscountReason})</td><td>−{vnd(order.manualDiscountAmount)}</td></tr>}
        {(orderExt.serviceChargeAmount ?? 0) > 0 && <tr><td>Phí dịch vụ ({orderExt.serviceChargePercent}%)</td><td>{vnd(orderExt.serviceChargeAmount)}</td></tr>}
        <tr><td>VAT</td><td>{vnd(order.vatAmount)}</td></tr>
        <tr className="ad-grand"><td>Tổng cộng</td><td>{vnd(order.totalAmount)}</td></tr>
      </tfoot></table>
      {!paid && vietQr?.configured && resolvedQrUrl && (
        <div className="ad-print-qr">
          <img src={resolvedQrUrl} alt={`VietQR ${vietQr.orderCode}`} />
          <div>
            <strong>Quét mã VietQR để thanh toán</strong>
            {vietQr.bank && <span>{bankDisplayName(vietQr.bank)} · STK {vietQr.accountNumber}</span>}
            {vietQr.accountName && <span>Chủ TK: {vietQr.accountName}</span>}
            <span>Số tiền: <b>{vnd(vietQr.amount)}</b> · Nội dung: <b>{vietQr.transferContent}</b></span>
          </div>
        </div>
      )}
    </div>

    {!paid && <>
      {order.status === 'OPEN' && (
        <div
          style={{
            display: 'grid',
            gap: 8,
            padding: '10px 12px',
            marginBottom: 12,
            borderRadius: 8,
            background: '#F8FAFC',
            border: '1px solid #E2E8F0',
            fontSize: 13,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Award size={15} aria-hidden="true" /> Hội viên &amp; Đổi điểm
            </strong>
            {member && (
              <span style={{ color: '#475569' }}>
                <strong>{member.fullName ?? member.phone}</strong> · khả dụng <b>{memberAvailableTotal}</b> điểm (tối đa cho hóa đơn: <b>{maxLoyaltyPoints}</b> điểm)
              </span>
            )}
          </div>
          {!member ? (
            <div className="ad-row" style={{ gap: 8, padding: 0 }}>
              <input
                aria-label="SĐT hội viên đổi điểm"
                inputMode="tel"
                placeholder="Nhập SĐT hội viên để tích / đổi điểm…"
                value={memberPhone}
                onChange={(e) => setMemberPhone(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void lookupMember()}
                style={{ flex: 1, minWidth: 180 }}
              />
              <button type="button" className="ap-secondary" disabled={loyaltyBusy || !memberPhone.trim()} onClick={() => void lookupMember()}>
                <Search size={14} /> Tra hội viên
              </button>
            </div>
          ) : (
            <div className="ad-row" style={{ gap: 8, padding: 0, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                aria-label="Số điểm muốn đổi"
                type="number"
                min={0}
                max={maxLoyaltyPoints}
                placeholder="Số điểm đổi"
                value={pointsInput}
                onChange={(e) => setPointsInput(readIntInput(e, { max: maxLoyaltyPoints }))}
                style={{ width: 120 }}
              />
              <button
                type="button"
                className="ap-secondary"
                disabled={loyaltyBusy || maxLoyaltyPoints <= 0}
                onClick={() => setPointsInput(String(maxLoyaltyPoints))}
              >
                Dùng tối đa ({maxLoyaltyPoints})
              </button>
              <button
                type="button"
                disabled={loyaltyBusy}
                onClick={() => void applyMemberLoyalty()}
              >
                Áp dụng điểm
              </button>
              {currentPointsUsed > 0 && (
                <button
                  type="button"
                  className="ap-secondary"
                  disabled={loyaltyBusy}
                  onClick={() => void applyMemberLoyalty(0)}
                >
                  Bỏ dùng điểm
                </button>
              )}
              {!order.customerId && (
                <button type="button" className="ap-text-button" onClick={() => { setMember(null); setPointsInput('') }}>
                  Đổi khách
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {(order.status === 'OPEN' || order.status === 'AWAITING_PAYMENT') && (
        <div
          style={{
            display: 'grid',
            gap: 8,
            padding: '10px 12px',
            marginBottom: 12,
            borderRadius: 8,
            background: '#F8FAFC',
            border: '1px solid #E2E8F0',
            fontSize: 13,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Ticket size={15} aria-hidden="true" /> Mã giảm giá
            </strong>
            {(order.promotionId != null || (order.discountAmount ?? 0) > 0) && (
              <span style={{ color: '#15803D', fontWeight: 500 }}>
                Đang áp dụng{order.promotionCode ? `: ${order.promotionCode}` : ''} (−{vnd(order.discountAmount)})
              </span>
            )}
          </div>
          <div className="ad-row" style={{ gap: 8, padding: 0, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              aria-label="Mã giảm giá"
              placeholder="Nhập mã giảm giá"
              value={promoCode}
              disabled={promoBusy || discountPending}
              onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
              onKeyDown={(e) => e.key === 'Enter' && void applyPromo()}
              style={{ flex: 1, minWidth: 160, textTransform: 'uppercase' }}
            />
            <button
              type="button"
              disabled={promoBusy || !promoCode.trim() || discountPending}
              onClick={() => void applyPromo()}
            >
              Áp dụng
            </button>
            {(order.promotionId != null || (order.discountAmount ?? 0) > 0) && (
              <button
                type="button"
                className="ap-secondary"
                disabled={promoBusy || discountPending}
                onClick={() => void removePromo()}
              >
                Bỏ mã
              </button>
            )}
          </div>
        </div>
      )}
      {isTakeaway && (order.status === 'AWAITING_PAYMENT' || order.takeawayStage === 'PENDING') && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            padding: '10px 12px',
            marginBottom: 12,
            borderRadius: 8,
            background: '#fffbeb',
            border: '1px solid #fcd34d',
            fontSize: 13,
          }}
        >
          <span>
            {order.status === 'AWAITING_PAYMENT' && !paid ? (
              <>
                <strong>Đơn mang về chờ xác nhận chuyển khoản (VietQR).</strong>{' '}
                {order.transferClaimedAt
                  ? 'Khách đã báo chuyển khoản — kiểm tra tiền về tài khoản rồi bấm xác nhận bên dưới để đẩy xuống bếp.'
                  : 'Khách chưa bấm "Tôi đã chuyển khoản" — nếu bạn đã thấy tiền về tài khoản, vẫn có thể bấm xác nhận bên dưới để chuyển trạng thái và đẩy xuống bếp ngay.'}
              </>
            ) : (
              <>
                <strong>Đơn mang về chờ tiếp nhận.</strong> Bấm <strong>Xác nhận &amp; gửi bếp</strong> để bếp chế biến ngay.
              </>
            )}
          </span>
          <div className="ad-row" style={{ gap: 8 }}>
            {(order.status !== 'AWAITING_PAYMENT' || paid) && (
              <button
                type="button"
                onClick={() => void run(`Đã xác nhận đơn ${order.code} và chuyển xuống bếp`, () => put(`/orders/${order.id}/takeaway/confirm`))}
              >
                <Check size={15} /> Xác nhận &amp; gửi bếp
              </button>
            )}
            <button
              type="button"
              className="ap-secondary"
              onClick={async () => {
                const reason = await promptDialog({
                  title: `Từ chối đơn mang về ${order.code}`,
                  label: 'Lý do từ chối (gửi hiển thị cho khách)',
                  confirmLabel: 'Xác nhận từ chối',
                  minLength: 3,
                })
                if (reason) void run(`Đã từ chối đơn ${order.code}`, () => put(`/orders/${order.id}/takeaway/reject`, { reason }))
              }}
            >
              <Ban size={15} /> Từ chối đơn
            </button>
          </div>
        </div>
      )}
      <div className="ad-row">
        <label className="ad-field">Giảm thủ công (%)<span><input type="number" min={0} max={100} value={percent} onChange={(e) => setPercent(readDecimalInput(e, { max: 100 }))} placeholder="0–10% tự áp" />
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Lý do" />
          <button className="ap-secondary" disabled={!percent || !reason || discountPending} onClick={() => void discount()}>Giảm</button></span></label>
      </div>
      {discountPending && <p className="ad-pending">Giảm giá vượt ngưỡng đang chờ quản lý duyệt: chưa thu tiền được.</p>}
      {voidPending && <p className="ad-pending">Đơn đang có món chờ Bếp xác nhận hủy — vui lòng đợi Bếp phản hồi trước khi thu tiền.</p>}
      <div className="ad-row" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <div className="ad-seg" role="radiogroup" aria-label="Phương thức thanh toán">{(['CASH', 'CARD', 'BANK_TRANSFER'] as const).map((m) =>
          <button key={m} role="radio" aria-checked={method === m} className={method === m ? 'is-on' : ''} onClick={() => setMethod(m)}>{PAYMENT_METHOD_LABEL[m]}</button>)}</div>
        <label className="ad-check"><input type="checkbox" checked={splitMode} onChange={(e) => { setSplitMode(e.target.checked); if (e.target.checked && !splitAmount1) setSplitAmount1(String(Math.floor(total / 2))) }} /> Chia nhiều phương thức</label>
      </div>
      {splitMode && <div className="ad-row">
        <label className="ad-field">Phần 1 ({PAYMENT_METHOD_LABEL[method]})<input type="number" min={1} max={Math.max(1, total - 1)} value={splitAmount1} onChange={(e) => setSplitAmount1(readIntInput(e, { max: Math.max(1, total - 1) }))} /></label>
        <label className="ad-field">Phần 2 · {vnd(part2)}<select value={effectiveSplitMethod2} onChange={(e) => setSplitMethod2(e.target.value as 'CASH' | 'CARD' | 'BANK_TRANSFER')}>
          {altSplitMethods.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABEL[m]}</option>)}
        </select></label>
      </div>}
      {order.transferClaimedAt && (
        <div className="ad-transfer-claimed" role="status">
          <Landmark size={16} />
          <span>
            <strong>Khách đã báo chuyển khoản lúc {clock(order.transferClaimedAt)}.</strong> Kiểm tra biến động số dư tài khoản chi nhánh trước khi xác nhận thu tiền.
          </span>
        </div>
      )}
      {transferTarget > 0 && (
        <div className="ad-vietqr-panel" aria-label="Thông tin chuyển khoản VietQR">
          {vietQrLoading ? (
            <div className="ad-vietqr-empty">
              <QrCode size={22} />
              <span>Đang tạo mã VietQR cho số tiền {vnd(transferTarget)}…</span>
            </div>
          ) : vietQrError ? (
            <div className="ad-vietqr-warn">
              <AlertTriangle size={18} />
              <span>{vietQrError}</span>
              <button type="button" className="ap-secondary" onClick={() => setQrReloadSeq((n) => n + 1)}>
                <RefreshCw size={14} /> Thử lại
              </button>
            </div>
          ) : vietQr && !vietQr.configured ? (
            <div className="ad-vietqr-warn">
              <AlertTriangle size={18} />
              <span>
                Chi nhánh chưa cấu hình tài khoản ngân hàng VietQR. Chủ chuỗi vui lòng thiết lập tại <b>Hệ thống → Cài đặt hệ thống</b> (thu ngân vẫn có thể xác nhận chuyển khoản thủ công bên dưới).
              </span>
            </div>
          ) : vietQr && vietQr.configured ? (
            <div className="ad-vietqr-card">
              <div className="ad-vietqr-img-wrap">
                {resolvedQrUrl && !qrImgError ? (
                  <img
                    src={resolvedQrUrl}
                    alt={`Mã VietQR hóa đơn ${vietQr.orderCode}`}
                    onError={() => setQrImgError(true)}
                  />
                ) : (
                  <div className="ad-vietqr-img-fallback">
                    <QrCode size={28} />
                    <span>Không tải được ảnh QR</span>
                  </div>
                )}
              </div>
              <div className="ad-vietqr-info">
                <div className="ad-vietqr-head">
                  <strong><Landmark size={15} /> Chuyển khoản VietQR</strong>
                  <span className={`ad-vietqr-pill ${vietQr.autoConfirm ? 'is-auto' : vietQr.partial ? 'is-split' : 'is-manual'}`}>
                    {vietQr.autoConfirm
                      ? 'SePay tự động xác nhận'
                      : vietQr.partial
                        ? 'Chia phương thức · Xác nhận tay'
                        : 'Xác nhận thủ công'}
                  </span>
                </div>
                <dl className="ad-vietqr-facts">
                  {vietQr.bank && <div><dt>Ngân hàng</dt><dd>{bankDisplayName(vietQr.bank)}</dd></div>}
                  {vietQr.accountNumber && (
                    <div>
                      <dt>Số tài khoản</dt>
                      <dd>
                        <code>{vietQr.accountNumber}</code>
                        <button type="button" className="ap-text-button" onClick={() => void copyText(vietQr.accountNumber!, 'số tài khoản')}>
                          <Copy size={12} /> Chép
                        </button>
                      </dd>
                    </div>
                  )}
                  {vietQr.accountName && <div><dt>Chủ tài khoản</dt><dd>{vietQr.accountName}</dd></div>}
                  <div>
                    <dt>Số tiền chuyển</dt>
                    <dd>
                      <b>{vnd(vietQr.amount)}</b>
                      <button type="button" className="ap-text-button" onClick={() => void copyText(String(Math.round(vietQr.amount)), 'số tiền')}>
                        <Copy size={12} /> Chép
                      </button>
                    </dd>
                  </div>
                  <div>
                    <dt>Nội dung CK</dt>
                    <dd>
                      <code>{vietQr.transferContent}</code>
                      <button type="button" className="ap-text-button" onClick={() => void copyText(vietQr.transferContent, 'nội dung chuyển khoản')}>
                        <Copy size={12} /> Chép
                      </button>
                    </dd>
                  </div>
                </dl>
                <p className="ad-vietqr-note">
                  {vietQr.autoConfirm
                    ? 'Đang chờ tiền về qua SePay: màn hình sẽ tự chuyển sang Đã thu tiền ngay khi ngân hàng báo nhận đủ.'
                    : vietQr.partial
                      ? 'Chia nhiều phương thức: cho khách quét đúng số tiền phần chuyển khoản, kiểm tra tiền về rồi bấm Thu để chốt toàn bộ hóa đơn.'
                      : 'Chưa bật SePay tự động: cho khách quét mã QR, kiểm tra tiền đã vào tài khoản chi nhánh rồi bấm Thu bên dưới.'}
                </p>
                <div className="ad-row" style={{ gap: 8, padding: 0 }}>
                  {resolvedQrUrl && (
                    <button type="button" className="ap-secondary" onClick={() => setQrModalOpen(true)}>
                      <Maximize2 size={14} /> Phóng to QR cho khách
                    </button>
                  )}
                  <button type="button" className="ap-secondary" onClick={() => setQrReloadSeq((n) => n + 1)}>
                    <RefreshCw size={14} /> Tải lại QR
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}
      <div className="ad-row">
        {cashTarget > 0 && <label className="ad-field">Khách đưa tiền mặt (cần {vnd(cashTarget)})<input type="number" min={0} value={cash} onChange={(e) => setCash(readIntInput(e))} />
          <div className="ad-row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
            {cashQuickOptions.map((amt, i) => (
              <button key={amt} type="button" className="ap-secondary" onClick={() => setCash(String(amt))}>
                {i === 0 ? 'Vừa đủ' : vnd(amt)}
              </button>
            ))}
          </div>
          {change != null && <small className={change < 0 ? 'ad-down' : ''}>{change < 0 ? `Còn thiếu ${vnd(-change)}` : `Trả lại ${vnd(change)}`}</small>}</label>}
        {(method !== 'CASH' || (splitMode && effectiveSplitMethod2 !== 'CASH')) && <label className="ad-field">Mã giao dịch thẻ / VietQR (không bắt buộc)<input value={reference} onChange={(e) => setReference(e.target.value)} /></label>}
      </div>
      {splitBillOpen && canSplitBill && (
        <fieldset className="ad-field" style={{ marginBottom: 10 }}>
          <legend>Chọn món tách sang hóa đơn mới</legend>
          {splittableItems.map((i) => (
            <label key={i.id} className="ad-check">
              <input type="checkbox" checked={splitItemIds.includes(i.id!)}
                onChange={(e) => setSplitItemIds((prev) => e.target.checked ? [...prev, i.id!] : prev.filter((x) => x !== i.id))} />
              {i.quantity} × {i.itemName} ({vnd(i.amount)})
            </label>
          ))}
          <div className="ad-row" style={{ marginTop: 6 }}>
            <button type="button" disabled={splitItemIds.length === 0 || splitItemIds.length >= splittableItems.length}
              onClick={() => void run('Đã tách hóa đơn mới', async () => {
                await post(`/orders/${order.id}/split`, { itemIds: splitItemIds })
                setSplitItemIds([]); setSplitBillOpen(false)
              })}>Xác nhận tách</button>
            <button type="button" className="ap-secondary" onClick={() => { setSplitBillOpen(false); setSplitItemIds([]) }}>Đóng</button>
          </div>
        </fieldset>
      )}
      {!hasOpenSession && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            padding: '10px 12px',
            marginBottom: 10,
            borderRadius: 8,
            background: '#fffbeb',
            border: '1px solid #fcd34d',
            fontSize: 13,
          }}
        >
          <span><strong>Chưa mở ca thu ngân.</strong> Hãy mở ca trước khi thu tiền hóa đơn này.</span>
          <button type="button" onClick={() => void onOpenSession()}>Mở ca</button>
        </div>
      )}
      <div className="ad-actions">
        <button disabled={!hasOpenSession || payBusy || discountPending || voidPending || !splitValid || (cashTarget > 0 && (change == null || change < 0))} onClick={() => void pay()}>
          {order.status === 'AWAITING_PAYMENT' && method === 'BANK_TRANSFER' && !splitMode
            ? `Xác nhận đã chuyển khoản · ${vnd(order.totalAmount)}`
            : `Thu ${vnd(order.totalAmount)}`}
        </button>
        {canSplitBill && <button type="button" className="ap-secondary" onClick={() => setSplitBillOpen((v) => !v)}><Scissors size={15} /> Tách hóa đơn</button>}
        <button type="button" className="ap-secondary" onClick={() => window.print()}><Printer size={15} /> In hóa đơn</button>
        {canCancelUnpaid && <button type="button" className="ap-secondary" onClick={async () => {
          const ok = await confirmDialog({ title: `Hủy đơn ${order.code}?`, message: 'Đơn chưa thanh toán sẽ bị hủy và gỡ khỏi hàng đợi.', confirmLabel: 'Hủy đơn' })
          if (ok) void run('Đã hủy đơn', () => put(`/orders/${order.id}/cancel`))
        }}><Ban size={15} /> Hủy đơn</button>}
      </div>
    </>}
    {paid && <div className="ad-actions" style={{ flexWrap: 'wrap' }}>
      <p>Đã thu tiền.{isHandedOver
        ? ` Đã bàn giao${order.handedOverAt ? ` lúc ${new Intl.DateTimeFormat('vi-VN', { timeStyle: 'short' }).format(new Date(order.handedOverAt))}` : ''} — đang chờ khách xác nhận đã nhận hàng (tự hoàn tất sau 2 giờ).`
        : canCompleteTakeawayHandover
          ? (isWebTakeaway
            ? ' Món mang về đã xong — bấm Bàn giao để chuyển trạng thái chờ khách xác nhận nhận hàng.'
            : ' Món mang về đã xong — bấm Bàn giao & Hoàn tất đơn khi giao khách.')
          : unfinished
            ? (canHandover ? ' Đã có món xong — có thể giao trước phần đã ra.' : ' Còn món chưa ra: hoàn tất khi bếp làm xong và bàn giao đủ món.')
            : ' Tất cả món đã giao, sẵn sàng hoàn tất.'}</p>
      {canHandover && !canCompleteTakeawayHandover && (
        <button disabled={handoverBusy} onClick={() => void handoverReadyItems()}>Đã giao món cho khách ({readyItems.length})</button>
      )}
      {canCompleteTakeawayHandover && isWebTakeaway && !isHandedOver && (
        <button onClick={() => void run('Đã bàn giao đơn mang về · chờ khách xác nhận', () => put(`/orders/${order.id}/takeaway/dispatch`))}>
          <Check size={15} /> Bàn giao · Chờ khách xác nhận
        </button>
      )}
      {canCompleteTakeawayHandover && !isWebTakeaway && !isHandedOver && (
        <button onClick={() => void run('Đã bàn giao & hoàn tất đơn mang về', () => put(`/orders/${order.id}/takeaway/handover`))}>
          <Check size={15} /> Bàn giao &amp; Hoàn tất đơn
        </button>
      )}
      {!unfinished && !canCompleteTakeawayHandover && (
        <button onClick={() => void run('Đã hoàn tất hóa đơn', () => put(`/orders/${order.id}/complete`))}>Hoàn tất đơn</button>
      )}
      {unfinished && !canHandover && !allPrepared && <button className="ap-secondary" disabled title="Chờ bếp nấu xong và giao hết món">Chờ ra đủ món</button>}
      <button className="ap-secondary" onClick={() => window.print()}><Printer size={15} /> In hóa đơn</button>
    </div>}
    {qrModalOpen && (
      <div className="ad-modal-backdrop" role="presentation" onClick={() => setQrModalOpen(false)}>
        <div
          className="ad-modal ad-vietqr-modal"
          role="dialog"
          aria-modal="true"
          aria-label={`Mã VietQR hóa đơn ${order.code}`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="ad-vietqr-modal-head">
            <h2>{paid ? 'Đã nhận chuyển khoản' : `Quét VietQR · ${order.code}`}</h2>
            <button type="button" className="ap-secondary" aria-label="Đóng mã QR" onClick={() => setQrModalOpen(false)}>
              <X size={16} />
            </button>
          </div>
          {paid ? (
            <div className="ad-vietqr-paid-state">
              <CheckCircle2 size={46} />
              <strong>Thanh toán thành công!</strong>
              <span>Hóa đơn {order.code} ({vnd(order.totalAmount)}) đã được ghi nhận đã thu tiền.</span>
              <button type="button" className="ap-primary" onClick={() => setQrModalOpen(false)}>Đóng</button>
            </div>
          ) : (
            <div className="ad-vietqr-modal-body">
              {resolvedQrUrl && !qrImgError && (
                <img src={resolvedQrUrl} alt={`Mã VietQR lớn hóa đơn ${order.code}`} className="ad-vietqr-modal-img" />
              )}
              <div className="ad-vietqr-modal-amount">{vnd(vietQr?.amount ?? transferTarget)}</div>
              <div className="ad-vietqr-modal-meta">
                {vietQr?.bank && <span>{bankDisplayName(vietQr.bank)} · <b>{vietQr.accountNumber}</b></span>}
                {vietQr?.accountName && <span>{vietQr.accountName}</span>}
                <span>Nội dung chuyển khoản: <code>{vietQr?.transferContent ?? order.code}</code></span>
              </div>
              <span className={`ad-vietqr-pill ${vietQr?.autoConfirm ? 'is-auto' : 'is-manual'}`}>
                {vietQr?.autoConfirm ? 'Đang chờ SePay xác nhận tự động…' : 'Vui lòng đưa biên lai cho thu ngân sau khi chuyển'}
              </span>
            </div>
          )}
        </div>
      </div>
    )}
  </section>
}

// ── Approvals ─────────────────────────────────────────────────────────────────────────────────────────

function ApprovalQueue({ branchId, decide }: { branchId?: number; decide: boolean }) {
  const { branches } = useAuth()
  const toast = useToast()
  const [rows, setRows] = useState<ApprovalResponse[]>([])
  const [history, setHistory] = useState(false)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<number | null>(null)
  const branchMap = useMemo(() => new Map(branches.map((b) => [b.id, b])), [branches])
  const load = useCallback(async () => {
    try {
      const q = new URLSearchParams({ status: history ? 'ALL' : 'PENDING', days: '7' })
      if (branchId) q.set('branchId', String(branchId))
      setRows(await get<ApprovalResponse[]>(`/approvals?${q}`)); setError('')
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Không tải được hàng chờ duyệt') }
  }, [branchId, history])
  useEffect(() => { void load() }, [load])
  useLiveBranch(branchId, () => { void load() })
  useEffect(() => {
    if (branchId || typeof subscribeEvents !== 'function') return
    return subscribeEvents('/approvals/events', () => { void load() }, () => {})
  }, [branchId, load])

  async function approve(r: ApprovalResponse) {
    if (busyId != null) return
    setBusyId(r.id)
    try {
      const res = await put<ApprovalResponse>(`/approvals/${r.id}/approve`, {})
      if (res?.status === 'FAILED') {
        toast(`Đã duyệt nhưng không thực hiện được: ${res.executionResult ?? ''}`, true)
      } else {
        toast(res?.executionResult || 'Đã duyệt')
      }
      await load()
    }
    catch (e) { toast(e instanceof ApiError ? e.message : 'Không duyệt được', true) }
    finally { setBusyId(null) }
  }
  async function reject(r: ApprovalResponse) {
    if (busyId != null) return
    const note = await promptDialog({ title: 'Từ chối yêu cầu', label: 'Lý do từ chối', confirmLabel: 'Từ chối', minLength: 2 })
    if (!note) return
    setBusyId(r.id)
    try { await put(`/approvals/${r.id}/reject`, { note }); toast('Đã từ chối'); await load() }
    catch (e) { toast(e instanceof ApiError ? e.message : 'Không từ chối được', true) }
    finally { setBusyId(null) }
  }

  return <section className="ad-panel">
    <div className="ad-panel-head"><h2>{history ? 'Yêu cầu 7 ngày qua' : 'Đang chờ duyệt'}</h2>
      <label className="ad-check"><input type="checkbox" checked={history} onChange={(e) => setHistory(e.target.checked)} /> Xem cả đã xử lý</label></div>
    {error && <ErrorNotice message={error} onRetry={() => void load()} />}
    <ul className="ad-approvals">{rows.map((r) => {
      const b = branchMap.get(r.branchId)
      return <li key={r.id} className={`is-${r.status.toLowerCase()}`}>
      <div className="ad-approval-main">
        <strong>
          {!branchId && <span className="ad-branch-pill" style={{ marginRight: 6 }}>{b ? `${b.code} · ${b.name}` : `CN #${r.branchId}`}</span>}
          {APPROVAL_TYPE_LABEL[r.type]}{r.type === 'DISCOUNT' ? ` ${r.discountPercent}%` : ''}
        </strong>
        <span>{r.tableName ? `Bàn ${r.tableName} · ` : ''}{r.orderCode}{r.itemName ? ` · ${r.quantity} × ${r.itemName}` : ''}{r.amount != null ? ` · ${vnd(r.amount)}` : ''}</span>
        <span>Lý do: {r.reason}</span>
        <small>{r.requestedByName} ({ROLE_NAME[r.requestedByRole ?? ''] ?? r.requestedByRole}) · {dayTime(r.requestedAt)}
          {r.executionResult && <small className={r.status === 'FAILED' ? 'ad-down' : 'ad-muted'}> · {r.executionResult}</small>}
          {r.status !== 'PENDING' && ` · ${APPROVAL_STATUS_LABEL[r.status]} bởi ${r.decidedByName ?? ''} ${dayTime(r.decidedAt)}${r.decisionNote ? ` · ${r.decisionNote}` : ''}`}</small>
      </div>
      {r.status === 'PENDING' && decide
        ? <div className="ad-approval-actions"><button disabled={busyId === r.id} onClick={() => void approve(r)}><Check size={16} /> Duyệt</button><button className="ap-secondary" disabled={busyId === r.id} onClick={() => void reject(r)}><X size={16} /> Từ chối</button></div>
        : <span className={`ap-status ${approvalDone(r.status) ? 'active' : r.status === 'PENDING' ? 'pending' : ''}`}>{APPROVAL_STATUS_LABEL[r.status]}</span>}
    </li>})}
      {rows.length === 0 && <li className="ad-muted">{history ? 'Chưa có yêu cầu nào.' : 'Không có yêu cầu chờ duyệt.'}</li>}</ul>
  </section>
}

function MyRequests() {
  const [rows, setRows] = useState<ApprovalResponse[]>([])
  const load = useCallback(async () => { try { setRows(await get<ApprovalResponse[]>('/approvals/mine?days=7')) } catch { setRows([]) } }, [])
  const { branchId } = useAuth()
  useEffect(() => { void load() }, [load])
  useLiveBranch(branchId, () => { void load() })
  return <section className="ad-panel"><h2>Yêu cầu của tôi (7 ngày)</h2>
    <ul className="ad-approvals">{rows.map((r) => <li key={r.id} className={`is-${r.status.toLowerCase()}`}>
      <div className="ad-approval-main"><strong>{APPROVAL_TYPE_LABEL[r.type]}{r.type === 'DISCOUNT' ? ` ${r.discountPercent}%` : ''} · {r.orderCode}</strong>
        <span>{r.reason}</span><small>{dayTime(r.requestedAt)}{r.decisionNote ? ` · ${r.decisionNote}` : ''}</small></div>
      <span className={`ap-status ${approvalDone(r.status) ? 'active' : r.status === 'PENDING' ? 'pending' : ''}`}>{APPROVAL_STATUS_LABEL[r.status]}</span>
    </li>)}{rows.length === 0 && <li className="ad-muted">Chưa có yêu cầu.</li>}</ul></section>
}

// ── Invoices and till sessions ────────────────────────────────────────────────────────────────────────

/** What is still refundable on a bill: paid amount minus refunds done or on their way */
export const refundableOf = (r: InvoiceResponse) => r.status === 'PAID' ? Math.max(0, r.amount - (r.refundedAmount ?? 0) - (r.refundPendingAmount ?? 0)) : 0

function Invoices({ branchId, canRefund, canSettle }: { branchId?: number; canRefund: boolean; canSettle: boolean }) {
  const [open, setOpen] = useState<number | null>(null)
  const [refunds, setRefunds] = useState<RefundResponse[]>([])
  const toast = useToast()
  const [from, setFrom] = useState(todayIso)
  const [to, setTo] = useState(todayIso)
  const [invoiceType, setInvoiceType] = useState<'ALL' | 'DINE_IN' | 'TAKEAWAY'>('ALL')
  const [rows, setRows] = useState<InvoiceResponse[]>([])
  const [refundDraft, setRefundDraft] = useState<{ invoice: InvoiceResponse; method: string; amount: string; reason: string; busy: boolean } | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    try {
      const q = new URLSearchParams({ from, to })
      if (branchId) q.set('branchId', String(branchId))
      setRows(await get<InvoiceResponse[]>(`/payments?${q}`)); setError('')
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Không tải được hóa đơn') }
  }, [branchId, from, to])
  useEffect(() => { void load() }, [load])
  const visibleRows = useMemo(
    () => (invoiceType === 'ALL' ? rows : rows.filter((r) => r.orderType === invoiceType)),
    [rows, invoiceType],
  )

  async function refund(r: InvoiceResponse) {
    if (r.tenders && r.tenders.length > 1) {
      const defaultMethod = r.tenders[0].method ?? r.method
      setRefundDraft({ invoice: r, method: defaultMethod, amount: String(r.tenders[0].amount ?? refundableOf(r)), reason: '', busy: false })
      return
    }
    const left = refundableOf(r)
    const value = await promptDialog({ title: `Hoàn tiền ${r.orderCode}`, message: `Còn có thể hoàn tối đa ${vnd(left)} (đã thu ${vnd(r.amount)})`, label: 'Số tiền hoàn (đ)', type: 'number', minLength: 1, confirmLabel: 'Tiếp tục' })
    if (!value) return
    const amount = Number(value)
    if (!Number.isFinite(amount) || amount <= 0 || amount > left) { toast(`Số tiền hoàn phải từ 1 đến ${vnd(left)}`, true); return }
    const reason = await promptDialog({ title: `Lý do hoàn ${vnd(amount)} · ${r.orderCode}`, message: 'Cần quản lý chi nhánh duyệt', label: 'Lý do', minLength: 3, confirmLabel: 'Gửi yêu cầu' })
    if (!reason) return
    try { await put(`/payments/${r.paymentId}/refund`, { reason, amount }); toast('Đã gửi yêu cầu hoàn tiền'); await load() }
    catch (e) { toast(e instanceof ApiError ? e.message : 'Không gửi được yêu cầu', true) }
  }

  async function submitMultiTenderRefund() {
    if (!refundDraft || refundDraft.busy) return
    const { invoice, method: rfMethod, amount: amtStr, reason } = refundDraft
    const amount = Number(amtStr)
    const left = refundableOf(invoice)
    if (!Number.isFinite(amount) || amount <= 0 || amount > left) {
      toast(`Số tiền hoàn phải từ 1 đến ${vnd(left)}`, true); return
    }
    if (reason.trim().length < 3) { toast('Nhập lý do tối thiểu 3 ký tự', true); return }
    setRefundDraft((d) => (d ? { ...d, busy: true } : d))
    try {
      await put(`/payments/${invoice.paymentId}/refund`, { reason: reason.trim(), amount, method: rfMethod })
      toast('Đã gửi yêu cầu hoàn tiền')
      setRefundDraft(null)
      await load()
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không gửi được yêu cầu', true)
      setRefundDraft((d) => (d ? { ...d, busy: false } : d))
    }
  }

  async function showRefunds(r: InvoiceResponse) {
    if (open === r.paymentId) { setOpen(null); return }
    try { setRefunds(await get<RefundResponse[]>(`/payments/${r.paymentId}/refunds`)); setOpen(r.paymentId) }
    catch (e) { toast(e instanceof ApiError ? e.message : 'Không tải được các lần hoàn tiền', true) }
  }

  async function settle(x: RefundResponse, ok: boolean) {
    const text = await promptDialog(ok
      ? { title: `Đã chuyển hoàn ${vnd(x.amount)}`, label: 'Mã giao dịch ngân hàng / máy POS', minLength: 3, confirmLabel: 'Xác nhận đã hoàn' }
      : { title: `Chuyển hoàn ${vnd(x.amount)} không thành công`, label: 'Lý do', minLength: 3, confirmLabel: 'Báo không thành công' })
    if (!text) return
    try {
      await put(`/payments/refunds/${x.id}/${ok ? 'complete' : 'fail'}`, ok ? { externalReference: text } : { reason: text })
      toast(ok ? 'Đã xác nhận hoàn tiền' : 'Đã ghi nhận không thành công')
      setRefunds(await get<RefundResponse[]>(`/payments/${x.paymentId}/refunds`)); await load()
    } catch (e) { toast(e instanceof ApiError ? e.message : 'Không cập nhật được', true) }
  }

  const byMethod = useMemo(() => {
    const map = new Map<string, { amount: number; count: number }>()
    visibleRows.forEach((r) => {
      if (r.tenders && r.tenders.length > 0) {
        const seen = new Set<string>()
        r.tenders.forEach((t) => {
          const method = t.method || r.method
          const m = map.get(method) ?? { amount: 0, count: 0 }
          m.amount += t.amount ?? 0
          if (!seen.has(method)) { m.count++; seen.add(method) }
          map.set(method, m)
        })
      } else {
        const m = map.get(r.method) ?? { amount: 0, count: 0 }
        m.amount += r.amount; m.count++
        map.set(r.method, m)
      }
    })
    return [...map.entries()]
  }, [visibleRows])
  const total = visibleRows.reduce((s, r) => s + r.amount, 0)
  const refunded = visibleRows.reduce((s, r) => s + (r.refundedAmount ?? (r.status === 'REFUNDED' ? r.amount : 0)), 0)
  const header = ['Hóa đơn', 'Chi nhánh', 'Loại', 'Bàn', 'Tạm tính', 'Giảm giá', 'VAT', 'Thanh toán', 'Đã hoàn', 'Phương thức', 'Trạng thái', 'Thu ngân', 'Thời gian']
  const exportRows = visibleRows.map((r) => [r.orderCode, r.branchCode ?? '', ORDER_TYPE_LABEL[r.orderType] ?? r.orderType, r.tableName ?? '', r.subtotal, r.discount, r.vatAmount, r.amount,
    r.refundedAmount ?? (r.status === 'REFUNDED' ? r.amount : 0),
    PAYMENT_METHOD_LABEL[r.method] ?? r.method, r.status === 'REFUNDED' ? 'Đã hoàn' : 'Đã thanh toán', r.cashierName ?? '', dayTime(r.paidAt)])

  return <section className="ad-panel">
    <div className="ad-panel-head">
      <div className="ad-row" style={{ flexWrap: 'wrap' }}>
        <label className="ap-filter-label">Từ ngày<input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="ap-filter-label">Đến ngày<input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
        <select aria-label="Lọc loại đơn hóa đơn" value={invoiceType} onChange={(e) => setInvoiceType(e.target.value as 'ALL' | 'DINE_IN' | 'TAKEAWAY')}>
          <option value="ALL">Tất cả loại đơn</option>
          <option value="DINE_IN">Tại nhà hàng</option>
          <option value="TAKEAWAY">Mang về</option>
        </select>
      </div>
      <div className="ad-row">
        <button className="ap-secondary" disabled={!visibleRows.length} onClick={() => downloadCsv(`hoa-don_${from}_${to}`, header, exportRows)}><Download size={15} /> CSV</button>
        <button className="ap-secondary" disabled={!visibleRows.length} onClick={() => downloadExcel(`hoa-don_${from}_${to}`, 'Hóa đơn', header, exportRows)}><FileSpreadsheet size={15} /> Excel</button>
      </div>
    </div>
    {error && <ErrorNotice message={error} onRetry={() => void load()} />}
    <div className="ad-reconcile">
      <span>Tổng thu <b>{vnd(total)}</b> · {visibleRows.length} hóa đơn{refunded ? ` · đã hoàn ${vnd(refunded)}` : ''}</span>
      {byMethod.map(([m, v]) => <span key={m}>{PAYMENT_METHOD_LABEL[m] ?? m}: <b>{vnd(v.amount)}</b> ({v.count})</span>)}
    </div>
    <div className="ap-table-wrap"><table className="ap-table ad-num">
      <thead><tr><th>Hóa đơn</th>{!branchId && <th className="is-left">CN</th>}<th className="is-left">Bàn / loại</th><th>Giảm giá</th><th>Thanh toán</th><th className="is-left">Phương thức</th><th className="is-left">Thu ngân</th><th className="is-left">Lúc</th><th /></tr></thead>
      <tbody>{visibleRows.map((r) => <Fragment key={r.paymentId}><tr>
        <td><strong>{r.orderCode}</strong>{r.status === 'REFUNDED' && <small className="ad-down">Đã hoàn {dayTime(r.refundedAt)}</small>}
          {r.status === 'PAID' && (r.refundedAmount ?? 0) > 0 && <small className="ad-down">Đã hoàn {vnd(r.refundedAmount)}</small>}
          {(r.refundPendingAmount ?? 0) > 0 && <small className="ad-hint">Đang hoàn {vnd(r.refundPendingAmount)}</small>}</td>
        {!branchId && <td className="is-left">{r.branchCode}</td>}
        <td className="is-left">{r.tableName ? `Bàn ${r.tableName}` : ORDER_TYPE_LABEL[r.orderType]}</td>
        <td>{r.discount ? vnd(r.discount) : '—'}</td>
        <td><b>{vnd(r.amount)}</b></td>
        <td className="is-left">
          {r.tenders && r.tenders.length > 1
            ? r.tenders.map((t) => `${PAYMENT_METHOD_LABEL[t.method ?? ''] ?? t.method} ${vnd(t.amount)}`).join(' + ')
            : (PAYMENT_METHOD_LABEL[r.method] ?? r.method)}
        </td>
        <td className="is-left">{r.cashierName ?? (r.referenceCode?.startsWith('SEPAY-') ? 'SePay (Tự động)' : '—')}</td>
        <td className="is-left">{dayTime(r.paidAt)}</td>
        <td>{canRefund && refundableOf(r) > 0 && <button className="ap-text-button" onClick={() => void refund(r)}><Undo2 size={14} /> Hoàn tiền</button>}
          {((r.refundedAmount ?? 0) > 0 || (r.refundPendingAmount ?? 0) > 0) && <button className="ap-text-button" onClick={() => void showRefunds(r)}>{open === r.paymentId ? 'Ẩn' : 'Các lần hoàn'}</button>}</td>
      </tr>
        {open === r.paymentId && <tr><td colSpan={branchId ? 8 : 9}><ul className="ad-list">{refunds.map((x) => <li key={x.id}>
          <span><b>{vnd(x.amount)}</b> · {REFUND_STATUS_LABEL[x.status] ?? x.status} · {x.reason}{x.externalReference ? ` · mã ${x.externalReference}` : ''}{x.failureReason ? ` · ${x.failureReason}` : ''}</span>
          {canSettle && x.status === 'PROCESSING' && <span><button className="ap-text-button" onClick={() => void settle(x, true)}>Đã chuyển hoàn</button><button className="ap-text-button" onClick={() => void settle(x, false)}>Không thành công</button></span>}
        </li>)}</ul></td></tr>}
      </Fragment>)}
        {visibleRows.length === 0 && <tr><td colSpan={branchId ? 8 : 9} className="ad-muted">Không có hóa đơn phù hợp trong khoảng ngày này.</td></tr>}</tbody>
    </table></div>
    {refundDraft && (
      <div className="ad-modal-backdrop" role="presentation" onClick={() => setRefundDraft(null)}>
        <div className="ad-modal" role="dialog" aria-modal="true" aria-label={`Hoàn tiền hóa đơn ${refundDraft.invoice.orderCode}`} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440, padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ margin: 0 }}>Hoàn tiền · {refundDraft.invoice.orderCode}</h3>
            <button type="button" className="ap-secondary" aria-label="Đóng" onClick={() => setRefundDraft(null)}><X size={16} /></button>
          </div>
          <p className="ad-muted" style={{ fontSize: 13 }}>Hóa đơn thanh toán kết hợp. Còn có thể hoàn: <b>{vnd(refundableOf(refundDraft.invoice))}</b>.</p>
          <div style={{ display: 'grid', gap: 10 }}>
            <label className="ad-field">Phương thức hoàn
              <select value={refundDraft.method} onChange={(e) => setRefundDraft((d) => (d ? { ...d, method: e.target.value } : d))}>
                {(refundDraft.invoice.tenders ?? []).map((t) => (
                  <option key={t.method} value={t.method}>{PAYMENT_METHOD_LABEL[t.method ?? ''] ?? t.method} (đã thu {vnd(t.amount)})</option>
                ))}
              </select>
            </label>
            <label className="ad-field">Số tiền hoàn (VND)
              <input type="number" min={1} max={refundableOf(refundDraft.invoice)} value={refundDraft.amount}
                onChange={(e) => setRefundDraft((d) => (d ? { ...d, amount: readIntInput(e, { max: refundableOf(refundDraft.invoice) }) } : d))} />
            </label>
            <label className="ad-field">Lý do hoàn tiền (cần quản lý duyệt)
              <input value={refundDraft.reason} placeholder="Nhập lý do tối thiểu 3 ký tự…"
                onChange={(e) => setRefundDraft((d) => (d ? { ...d, reason: e.target.value } : d))} />
            </label>
          </div>
          <div className="ad-row" style={{ justifyContent: 'flex-end', marginTop: 14, gap: 8 }}>
            <button type="button" className="ap-secondary" onClick={() => setRefundDraft(null)}>Hủy</button>
            <button type="button" disabled={refundDraft.busy} onClick={() => void submitMultiTenderRefund()}>
              {refundDraft.busy ? 'Đang gửi…' : 'Gửi yêu cầu hoàn'}
            </button>
          </div>
        </div>
      </div>
    )}
  </section>
}

function CashSessions({ branchId, canManageSession }: { branchId?: number; canManageSession?: boolean }) {
  const toast = useToast()
  const [from, setFrom] = useState(() => shiftIso(todayIso(), -6))
  const [rows, setRows] = useState<CashSessionResponse[]>([])
  const [current, setCurrent] = useState<CashSessionResponse | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    try {
      const q = new URLSearchParams({ from })
      if (branchId) q.set('branchId', String(branchId))
      const [list, mine] = await Promise.all([
        get<CashSessionResponse[]>(`/payments/cash-sessions?${q}`),
        canManageSession ? get<CashSessionResponse | null>('/payments/cash-session').catch(() => null) : Promise.resolve(null),
      ])
      setRows(list); setCurrent(mine || null)
      setError('')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không tải được ca thu ngân')
    }
  }, [branchId, canManageSession, from])
  useEffect(() => { void load() }, [load])

  async function openSession() {
    const cash = await promptDialog({ title: 'Mở ca thu ngân', label: 'Tiền đầu ca (VND)', confirmLabel: 'Mở ca', type: 'number' })
    if (cash == null) return
    try { await post('/payments/cash-session', { openingCash: Number(cash) || 0 }); toast('Đã mở ca'); await load() }
    catch (e) { toast(e instanceof ApiError ? e.message : 'Không mở được ca', true) }
  }
  async function closeSession() {
    const counted = await promptDialog({ title: 'Chốt ca', label: `Tiền mặt đếm được (dự kiến ${vnd(current?.expectedCash)})`, confirmLabel: 'Chốt ca', type: 'number' })
    if (counted == null) return
    try {
      const closed = await put<CashSessionResponse>('/payments/cash-session/close', { countedCash: Number(counted) || 0 })
      toast(`Đã chốt ca: ${closed.invoiceCount} hóa đơn, chênh lệch ${vnd(closed.difference)}`)
      await load()
    } catch (e) { toast(e instanceof ApiError ? e.message : 'Không chốt được ca', true) }
  }

  const colSpan = branchId ? 12 : 13
  return <section className="ad-panel">
    <div className="ad-panel-head">
      <h2>Ca thu ngân</h2>
      <div className="ad-row">
        {canManageSession && (current
          ? <button type="button" className="ap-secondary" onClick={() => void closeSession()}>Chốt ca hiện tại</button>
          : <button type="button" className="ap-secondary" onClick={() => void openSession()}>Mở ca</button>)}
        <label className="ap-filter-label">Từ ngày<input type="date" value={from} max={todayIso()} onChange={(e) => e.target.value && setFrom(e.target.value)} /></label>
      </div>
    </div>
    {error && <ErrorNotice message={error} onRetry={() => void load()} />}
    <div className="ap-table-wrap"><table className="ap-table ad-num">
      <thead><tr>{!branchId && <th className="is-left">Chi nhánh</th>}<th>Thu ngân</th><th className="is-left">Mở</th><th className="is-left">Chốt</th><th>Tiền đầu ca</th><th>Hóa đơn</th><th>Tiền mặt</th><th>Thẻ</th><th>Chuyển khoản</th><th>Hoàn TM</th><th>Tiền mặt dự kiến</th><th>Đếm được</th><th>Chênh lệch</th></tr></thead>
      <tbody>{rows.map((s) => <tr key={s.id}>
        {!branchId && <td className="is-left">{s.branchCode ? `${s.branchCode} · ${s.branchName ?? ''}` : `CN #${s.branchId}`}</td>}
        <td>{s.cashierName}</td><td className="is-left">{dayTime(s.openedAt)}</td><td className="is-left">{s.closedAt ? dayTime(s.closedAt) : <span className="ap-status pending">Đang mở</span>}</td>
        <td>{vnd(s.openingCash)}</td><td>{s.invoiceCount}</td><td>{vnd(s.totalCash)}</td><td>{vnd(s.totalCard)}</td><td>{vnd(s.totalTransfer)}</td><td>{vnd(s.totalRefundedCash)}</td><td>{vnd(s.expectedCash)}</td>
        <td>{s.countedCash != null ? vnd(s.countedCash) : '—'}</td><td className={(s.difference ?? 0) < 0 ? 'ad-down' : ''}>{s.difference != null ? vnd(s.difference) : '—'}</td></tr>)}
        {rows.length === 0 && <tr><td colSpan={colSpan} className="ad-muted">Chưa có ca nào từ {from}.</td></tr>}</tbody>
    </table></div></section>
}
