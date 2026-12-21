import { AlertTriangle, Ban, Bell, Check, CupSoda, Globe, Minus, Plus, Search, Send, ShoppingBag, Ticket, Trash2, UtensilsCrossed, UserRound, Wallet, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ApiError, get, post, put } from '../api/client'
import { mediaUrl } from '../api/site'
import type { CashSessionResponse } from '../api/admin-types'
import type {
  AreaResponse, BranchLoadResponse, BranchMenuItemResponse, CustomerResponse, MenuCategoryResponse, OrderItemResponse,
  OrderResponse, PaymentResponse, PromotionCheckResponse, TableResponse,
} from '../api/types'
import { useLiveBranch } from '../admin/shared'
import { can, useAuth } from '../auth'
import { TAKEAWAY_STAGE_LABEL, portalPath, type Permission } from '../lib/access'
import { Strikable } from '../components/ChalkStrike'
import { DishThumb } from '../components/DishThumb'
import { TakeawayAlerts, useTakeawayReminders } from '../components/TakeawayAlerts'
import { chime, unlockSound } from '../lib/chime'
import { Empty, ErrorNotice, Loading } from '../components/Feedback'
import { Chip, LoadState } from '../components/State'
import { useToast } from '../components/Toast'
import { ITEM_STATUS_LABEL, ORDER_TYPE_LABEL, money, time } from '../lib/format'
import { useData } from '../lib/useData'
import { Counter } from '../components/Counter'
import { confirmDialog, promptDialog } from '../components/ui/Dialog'
import { readIntInput } from '../lib/number-input'
import { countPosTableStates, filterPosMenu, filterPosTables, getPosTableState, type PosTableFilter } from '../lib/pos-logic'
import './pos.css'

type Selection =
  | { kind: 'table'; tableId: number }
  | { kind: 'order'; orderId: number }
  | { kind: 'new'; type: 'TAKEAWAY' }
  | null

interface DraftLine { menuItemId: number; quantity: number; notes: string; allergyNote?: string }
/** Fields the kitchen adds to a dish line (allergies, a reported problem) */
type KitchenLine = { allergyNote?: string; issueType?: 'OUT_OF_STOCK' | 'DELAYED' | 'CANNOT_PREPARE' | 'OTHER'; issueNote?: string }
const ISSUE_TEXT: Record<string, string> = { OUT_OF_STOCK: 'Bếp báo thiếu nguyên liệu', DELAYED: 'Bếp báo sẽ chậm', CANNOT_PREPARE: 'Bếp báo không làm được', OTHER: 'Bếp báo có vấn đề' }

function isOpenCashSession(s: CashSessionResponse | null | undefined): s is CashSessionResponse {
  return Boolean(s && typeof s === 'object' && !Array.isArray(s) && s.id != null && !s.closedAt)
}

export function Pos() {
  const auth = useAuth()
  const navigate = useNavigate()
  const { branchId, role, branches } = auth
  const checkPerm = (p: Permission) => (typeof auth.can === 'function' ? auth.can(p) : true)
  const canViewKitchen = checkPerm('KITCHEN_VIEW') || checkPerm('ORDER_TAKE') || checkPerm('TAKEAWAY_MANAGE') || checkPerm('PAYMENT_TAKE')
  const canViewPayment = checkPerm('PAYMENT_VIEW')
  const canTakePayment = typeof auth.can === 'function' ? auth.can('PAYMENT_TAKE') : can.cash(role)
  const canManageCustomer = checkPerm('CUSTOMER_MANAGE')
  const canApplyDiscount = checkPerm('DISCOUNT_APPLY')
  const canCashSession = checkPerm('CASH_SESSION')
  const canOrderTake = checkPerm('ORDER_TAKE')
  const canVoidRequest = checkPerm('VOID_REQUEST')
  const canToggleAvailability = checkPerm('MENU_AVAILABILITY')
  const toast = useToast()
  const [mode, setMode] = useState<'floor' | 'takeaway'>('floor')
  const [selection, setSelection] = useState<Selection>(null)
  const [draft, setDraft] = useState<DraftLine[]>([])
  const [flashReadyTables, setFlashReadyTables] = useState<Set<number>>(new Set())
  const [tableFilter, setTableFilter] = useState<PosTableFilter>('ALL')
  const [tableSearch, setTableSearch] = useState('')
  const [menuSearch, setMenuSearch] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [selectedFloor, setSelectedFloor] = useState<string | null>(null)
  const [selectedArea, setSelectedArea] = useState<number | 'ALL'>('ALL')
  const [viewBranchId, setViewBranchId] = useState(branchId)

  const tables = useData(() => get<TableResponse[]>(`/branches/${branchId}/tables`), [branchId], 10000)
  const areas = useData(() => get<AreaResponse[]>(`/branches/${branchId}/areas`), [branchId], 30000)
  const orders = useData(() => get<OrderResponse[]>(`/orders/branch/${branchId}`), [branchId], 8000)
  const menu   = useData(() => get<BranchMenuItemResponse[]>(`/branches/${branchId}/menu`), [branchId], 30000)
  const categories = useData(() => get<MenuCategoryResponse[]>('/menu-categories/search?q='), [])
  const load   = useData(() => (canViewKitchen ? get<BranchLoadResponse>(`/kitchen/branches/${branchId}/load`) : Promise.resolve(null)), [branchId, canViewKitchen], 15000)
  const ownCashSession = useData(
    () => (canCashSession ? get<CashSessionResponse | null>('/payments/cash-session').catch(() => null) : Promise.resolve(null)),
    [branchId, canCashSession],
    15000,
  )
  const branchCashSessions = useData(
    () => (branchId && canViewPayment ? get<CashSessionResponse[]>(`/payments/cash-sessions?branchId=${branchId}`).catch(() => [] as CashSessionResponse[]) : Promise.resolve([] as CashSessionResponse[])),
    [branchId, canViewPayment],
    15000,
  )
  const ownSession = isOpenCashSession(ownCashSession.data) ? ownCashSession.data : null
  const branchOpenSession = ownSession ?? (Array.isArray(branchCashSessions.data) ? branchCashSessions.data.find((s) => isOpenCashSession(s)) ?? null : null)
  const hasBranchSession = Boolean(branchOpenSession)
  const branchDataReady = viewBranchId === branchId && !tables.loading && !areas.loading && !orders.loading

  const openOrders = useMemo(() => (orders.data ?? []).filter((order) => order.status !== 'COMPLETED' && order.status !== 'CANCELLED'), [orders.data])
  const servedOrders = useMemo(() => openOrders.filter((order) => {
    const live = (order.items ?? []).filter((item) => item.status !== 'CANCELLED')
    return live.length > 0 && live.every((item) => item.status === 'SERVED')
  }), [openOrders])
  const tablePayments = useData(() => {
    if (!canViewPayment) {
      return Promise.resolve(new Map(servedOrders.filter((o) => o.id != null).map((o) => [o.id!, o.paid ? 'PAID' : 'PENDING'] as const)))
    }
    return Promise.all(servedOrders.filter((order) => order.id != null).map(async (order) => {
      try {
        const payment = await get<PaymentResponse>(`/payments/order/${order.id}`)
        return [order.id!, payment?.status ?? 'PENDING'] as const
      } catch (error) {
        return [order.id!, error instanceof ApiError && error.status === 404 ? 'PENDING' : 'UNKNOWN'] as const
      }
    })).then((entries) => new Map(entries))
  }, [canViewPayment, servedOrders.map((order) => `${order.id}:${order.updatedAt ?? ''}:${order.paid ?? ''}`).join('|')], 15000)

  const refunds = useData(
    () => (canTakePayment ? get<OrderResponse[]>(`/orders/branch/${branchId}/refunds-due`) : Promise.resolve([])),
    [branchId, canTakePayment], 15000)
  const reminders = useTakeawayReminders(orders.data, refunds.data, canTakePayment)
  const [settling, setSettling] = useState<number | null>(null)

  async function refunded(orderId: number) {
    if (!(await confirmDialog({ title: 'Ghi nhận đã hoàn tiền?', message: 'Đã chuyển trả tiền cho khách, hoặc đã kiểm tra là tiền chưa hề về?', confirmLabel: 'Đã hoàn tiền' }))) return
    setSettling(orderId)
    try {
      await put(`/orders/${orderId}/refund-settled`)
      await refunds.reload()
      toast('Đã ghi nhận hoàn tiền')
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không lưu được', true)
    } finally {
      setSettling(null)
    }
  }

  useEffect(() => unlockSound(), [])
  useLiveBranch(branchId ?? undefined, () => {
    void orders.reload()
    void tables.reload()
    void menu.reload()
    void ownCashSession.reload()
    void branchCashSessions.reload()
  })

  useEffect(() => {
    setViewBranchId(branchId)
    setSelection(null)
    setDraft([])
    setMenuOpen(false)
    setSelectedFloor(null)
    setSelectedArea('ALL')
    setTableFilter('ALL')
    setTableSearch('')
  }, [branchId])

  // Immediate bell + toast when kitchen marks dish ready or decides a void request
  const notifiedVoidRef = useRef<Set<string>>(new Set())
  const prevVoidPendingRef = useRef<Map<number, { itemName: string; where: string }>>(new Map())

  useEffect(() => {
    let ch: BroadcastChannel | null = null
    try {
      ch = new BroadcastChannel('savoris-kitchen')
      ch.onmessage = (ev) => {
        if (ev.data?.type === 'VOID_DECISION') {
          const { itemId, approve, reason, itemName: vName, quantity, orderType, tableName: tName, orderCode } = ev.data
          const where = orderType === 'DINE_IN' ? `Bàn ${tName ?? ''}` : `Mang về #${orderCode?.split('-').pop()}`
          const dedupeKey = `${itemId}:${approve ? 'APPROVED' : 'REJECTED'}:${reason ?? ''}`
          notifiedVoidRef.current.add(dedupeKey)
          chime(approve ? 1 : 2)
          if (approve) {
            toast(`✓ Bếp đã xác nhận hủy: ${quantity ?? 1} × ${vName} (${where})`)
          } else {
            toast(`⚠ Bếp từ chối hủy: ${quantity ?? 1} × ${vName} (${where})${reason ? ` — Lý do: ${reason}` : ''}`, true)
          }
          void orders.reload()
          return
        }
        if (ev.data?.type === 'VOID_RESOLVED') {
          const { resolution, itemName: vName } = ev.data
          const label = resolution === 'ACCEPT' ? 'Bếp chấp nhận hủy' : resolution === 'REMAKE' ? 'Bếp làm lại' : 'Bếp giữ, khách vẫn trả'
          toast(`${vName}: ${label}`)
          return
        }
        if (ev.data?.type !== 'DISH_READY') return
        chime(2)
        const { itemName, orderType, tableName: tName, orderCode, tableId } = ev.data
        const where = orderType === 'DINE_IN' ? `Bàn ${tName}` : `Mang về #${orderCode?.split('-').pop()}`
        toast(`Đã ra món: ${itemName} · ${where}`)
        if (tableId) setFlashReadyTables((prev) => new Set([...prev, tableId]))
      }
    } catch { /* BroadcastChannel not supported */ }
    return () => ch?.close()
  }, [toast, orders.reload])

  // Also detect kitchen void decisions via SSE / live reload across separate devices
  useEffect(() => {
    const prev = prevVoidPendingRef.current
    const nextPending = new Map<number, { itemName: string; where: string }>()
    for (const o of openOrders) {
      const tName = tables.data?.find((t) => t.id === o.tableId)?.name
      const where = o.orderType === 'DINE_IN' ? `Bàn ${tName ?? o.tableId ?? ''}` : `Mang về #${o.code?.split('-').pop()}`
      for (const it of o.items ?? []) {
        if (it.id == null) continue
        if (it.status === 'VOID_REQUESTED') {
          nextPending.set(it.id, { itemName: it.itemName ?? 'Món', where })
        } else if (prev.has(it.id) && (it.voidDecision === 'APPROVED' || it.voidDecision === 'REJECTED')) {
          const dedupeKey = `${it.id}:${it.voidDecision}:${it.voidRejectReason ?? ''}`
          if (!notifiedVoidRef.current.has(dedupeKey)) {
            notifiedVoidRef.current.add(dedupeKey)
            chime(it.voidDecision === 'APPROVED' ? 1 : 2)
            if (it.voidDecision === 'APPROVED') {
              toast(`✓ Bếp đã xác nhận hủy: ${it.quantity ?? 1} × ${it.itemName} (${where})`)
            } else {
              toast(`⚠ Bếp từ chối hủy: ${it.quantity ?? 1} × ${it.itemName} (${where})${it.voidRejectReason ? ` — Lý do: ${it.voidRejectReason}` : ''}`, true)
            }
          }
        }
      }
    }
    prevVoidPendingRef.current = nextPending
  }, [openOrders, tables.data, toast])

  // Clear flash state once orders poll confirms no more READY items
  const ordersByTable = useMemo(() => {
    const map = new Map<number, OrderResponse[]>()
    for (const o of openOrders) if (o.tableId) map.set(o.tableId, [...(map.get(o.tableId) ?? []), o])
    return map
  }, [openOrders])

  useEffect(() => {
    setFlashReadyTables((prev) => {
      if (prev.size === 0) return prev
      const still = new Set<number>()
      for (const tid of prev) {
        const os = ordersByTable.get(tid) ?? []
        if (os.some((o) => o.items?.some((it) => it.status === 'READY'))) still.add(tid)
      }
      return still.size === prev.size ? prev : still
    })
  }, [ordersByTable])

  const currentOrder: OrderResponse | undefined =
    selection?.kind === 'order' ? openOrders.find((o) => o.id === selection.orderId)
      : selection?.kind === 'table' ? ordersByTable.get(selection.tableId)?.[0]
        : undefined
  const activeTableId = selection?.kind === 'table' ? selection.tableId : currentOrder?.tableId
  const tableOrders = activeTableId != null ? ordersByTable.get(activeTableId) ?? [] : []
  const selectedTable = activeTableId != null ? tables.data?.find((table) => table.id === activeTableId) : undefined
  const selectedAreaInfo = areas.data?.find((area) => area.id === selectedTable?.areaId)

  function select(next: Selection) { setSelection(next); setDraft(() => []); setMenuOpen(false) }

  function addDish(item: BranchMenuItemResponse) {
    if (!selection) { toast('Chọn bàn hoặc tạo đơn mang đi trước', true); return }
    setDraft((d) => {
      const existing = d.find((line) => line.menuItemId === item.menuItemId)
      return existing
        ? d.map((line) => line.menuItemId === item.menuItemId ? { ...line, quantity: line.quantity + 1 } : line)
        : [...d, { menuItemId: item.menuItemId!, quantity: 1, notes: '' }]
    })
  }

  async function refreshAll() {
    await Promise.all([orders.reload(), tables.reload(), load.reload(), menu.reload(), areas.reload(), ownCashSession.reload(), branchCashSessions.reload()])
  }

  async function openCashSession() {
    const cash = await promptDialog({ title: 'Mở ca thu ngân', label: 'Tiền đầu ca (VND)', confirmLabel: 'Mở ca', type: 'number' })
    if (cash == null) return
    try {
      await post('/payments/cash-session', { openingCash: Number(cash) || 0 })
      toast('Đã mở ca thu ngân')
      await Promise.all([ownCashSession.reload(), branchCashSessions.reload()])
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không mở được ca thu ngân', true)
    }
  }

  const takeawayPaused = load.data && !load.data.acceptingTakeaway
  const [stockPanel, setStockPanel] = useState(false)
  const outOfMenuCount = (menu.data ?? []).filter((m) => m.available === false || m.outOfStock).length
  const activeTakeawayCount = openOrders.filter((o) => o.orderType !== 'DINE_IN').length
  const branchName = branches.find((branch) => branch.id === branchId)?.name ?? `Chi nhánh #${branchId ?? '—'}`

  const draftCounts = useMemo(() => {
    const map = new Map<number, number>()
    for (const line of draft) map.set(line.menuItemId, line.quantity)
    return map
  }, [draft])
  const draftTotalQty = useMemo(() => draft.reduce((s, l) => s + l.quantity, 0), [draft])
  const isComposingSplit = Boolean(menuOpen && selection && branchDataReady)

  return (
    <div className={`pos${isComposingSplit ? ' is-composing' : ''}`}>
      <div className="pos-toolbar">
          <div className="seg" role="group" aria-label="Loại đơn">
            <button aria-pressed={mode === 'floor'} onClick={() => setMode('floor')}>Tại bàn</button>
            <button aria-pressed={mode === 'takeaway'} onClick={() => setMode('takeaway')}>
              Mang về
              {activeTakeawayCount > 0 && <span className="seg-badge" aria-label={`${activeTakeawayCount} đơn mang đi đang mở`}>{activeTakeawayCount}</span>}
            </button>
          </div>
          {canTakePayment && (
            <button className="btn btn-accent" disabled={!hasBranchSession || !!takeawayPaused}
              onClick={() => { setMode('takeaway'); select({ kind: 'new', type: 'TAKEAWAY' }) }}>
              <ShoppingBag size={16} aria-hidden="true" /> Tạo đơn mang đi
            </button>
          )}
          <button className="btn btn-sm" aria-expanded={stockPanel} onClick={() => setStockPanel(!stockPanel)}>
            <CupSoda size={15} aria-hidden="true" /> Hết hàng
            {outOfMenuCount > 0 && <span className="seg-badge" style={{ background: 'var(--red)' }}>{outOfMenuCount}</span>}
          </button>
          {canCashSession && (!ownSession ? (
            <button type="button" className="btn btn-sm" onClick={() => void openCashSession()}>
              <Wallet size={15} aria-hidden="true" /> Mở ca thu ngân
            </button>
          ) : (
            <button type="button" className="btn btn-sm" onClick={() => navigate(portalPath('/billing', role))}>
              <Wallet size={15} aria-hidden="true" /> Chốt ca ({time(ownSession.openedAt)})
            </button>
          ))}
          {load.data && (
            <div className="row" style={{ fontSize: 'var(--fs-14)', color: 'var(--ink-soft)' }}>
              Bếp: <LoadState status={load.data.status} />
              <span className="num">{load.data.loadPercent}%</span>
              {load.data.estimatedWaitMinutes != null && load.data.estimatedWaitMinutes > 0 && (
                <span>· chờ ~{load.data.estimatedWaitMinutes} phút</span>
              )}
            </div>
          )}
      </div>

      <div className="pos-notices">
        <TakeawayAlerts alerts={reminders.alerts} onDismiss={reminders.dismiss} onDismissAll={reminders.dismissAll} onRefunded={refunded} settling={settling}
          onOpen={(orderId) => { setMode('takeaway'); select({ kind: 'order', orderId }) }} />
        {stockPanel && (
          <ReadyMadeStock
            items={(menu.data ?? []).filter((m) => !m.needsKitchen || m.available === false || m.outOfStock)}
            branchId={branchId!}
            canToggle={canToggleAvailability}
            onChanged={menu.reload}
          />
        )}
      </div>

      <section className="pos-left" aria-label={mode === 'floor' ? 'Chọn bàn' : 'Đơn mang đi'}>
        {!branchDataReady ? <Loading label={`Đang tải dữ liệu ${branchName}…`} /> : mode === 'floor' ? (
          <FloorPlan
            branchName={branchName}
            tables={tables.data}
            areas={areas.data}
            areasError={areas.error}
            error={tables.error}
            ordersByTable={ordersByTable}
            flashReadyTables={flashReadyTables}
            paymentStatus={tablePayments.data}
            tableFilter={tableFilter}
            onTableFilter={setTableFilter}
            tableSearch={tableSearch}
            onTableSearch={setTableSearch}
            selectedTable={selection?.kind === 'table' ? selection.tableId ?? undefined : undefined}
            onSelect={(tableId) => select({ kind: 'table', tableId })}
            selectedFloor={selectedFloor}
            onSelectFloor={(floor) => { setSelectedFloor(floor); setSelectedArea('ALL') }}
            selectedArea={selectedArea}
            onSelectArea={setSelectedArea}
          />
        ) : (
          <TakeawayList
            orders={openOrders.filter((o) => o.orderType !== 'DINE_IN')}
            paused={!!takeawayPaused}
            wait={load.data?.estimatedWaitMinutes ?? undefined}
            selected={selection}
            onSelect={(orderId) => select({ kind: 'order', orderId })}
          />
        )}
      </section>

      {isComposingSplit && <div className="pos-split-scrim" aria-hidden="true" onClick={() => setMenuOpen(false)} />}

      {selection && branchDataReady && <OrderColumn
        key={selection ? JSON.stringify(selection) + (currentOrder?.id ?? '') : 'none'}
        role={role}
        branchId={branchId!}
        hasBranchSession={hasBranchSession}
        canCashSession={canCashSession}
        onOpenCashSession={openCashSession}
        onGoBilling={(orderId) => navigate(portalPath(`/billing?order=${orderId}`, role))}
        canViewPayment={canViewPayment}
        canTakePayment={canTakePayment}
        canOrderTake={canOrderTake}
        canVoidRequest={canVoidRequest}
        canManageCustomer={canManageCustomer}
        canApplyDiscount={canApplyDiscount}
        selection={selection}
        order={currentOrder}
        siblingOrders={tableOrders}
        onPickSibling={(orderId) => select({ kind: 'order', orderId })}
        tableId={activeTableId}
        tableStatus={selectedTable?.status}
        canManageFloor={checkPerm('FLOOR_MANAGE')}
        tableName={selectedTable?.name}
        tableCapacity={selectedTable?.capacity}
        tableArea={selectedAreaInfo?.name}
        tableFloor={selectedAreaInfo?.floorName}
        onDismiss={() => select(null)}
        onOpenMenu={() => { setMenuOpen(true); setMenuSearch('') }}
        menu={menu.data ?? []}
        draft={draft}
        setDraft={setDraft}
        onChanged={refreshAll}
        onCreated={(order) => {
          refreshAll()
          if (order.orderType !== 'DINE_IN') setSelection({ kind: 'order', orderId: order.id! })
        }}
        onClosed={() => { refreshAll(); select(null) }}
      />}

      {menuOpen && selection && branchDataReady && (
        <section className="pos-menu-overlay" aria-label="Thực đơn">
          <div className="pos-menu-overlay-head">
            <div className="pos-menu-overlay-title">
              <strong>Thực đơn · {selection.kind === 'table' ? `Bàn ${selectedTable?.name ?? ''}` : currentOrder?.code ?? 'Đơn mới'}</strong>
              {draftTotalQty > 0 && <span className="pos-draft-pill">{draftTotalQty} phần đang chọn</span>}
            </div>
            <button className="btn btn-ghost" onClick={() => setMenuOpen(false)} aria-label="Đóng thực đơn">
              <X size={16} aria-hidden="true" /> Đóng
            </button>
          </div>
          <MenuBoard
            items={menu.data}
            categories={categories.data}
            error={menu.error}
            onAdd={addDish}
            draftCounts={draftCounts}
            disabled={Boolean(currentOrder?.paid) || currentOrder?.status === 'AWAITING_PAYMENT' || selectedTable?.status === 'MAINTENANCE' || (!currentOrder && !hasBranchSession)}
            search={menuSearch}
            onSearch={setMenuSearch}
          />
          {draftTotalQty > 0 && (
            <div className="pos-menu-mobile-bar">
              <button type="button" className="btn btn-primary btn-block" onClick={() => setMenuOpen(false)}>
                Xem đơn &amp; Gửi bếp ({draftTotalQty} phần)
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- floor plan

function FloorPlan({ branchName, tables, areas, areasError, error, ordersByTable, flashReadyTables, paymentStatus, tableFilter, onTableFilter, tableSearch, onTableSearch, selectedTable, onSelect, selectedFloor, onSelectFloor, selectedArea, onSelectArea }: {
  branchName: string
  tables?: TableResponse[]
  areas?: AreaResponse[]
  areasError: string | null
  error: string | null
  ordersByTable: Map<number, OrderResponse[]>
  flashReadyTables: Set<number>
  paymentStatus?: ReadonlyMap<number, string>
  tableFilter: PosTableFilter
  onTableFilter: (filter: PosTableFilter) => void
  tableSearch: string
  onTableSearch: (search: string) => void
  selectedTable?: number
  onSelect: (id: number) => void
  selectedFloor: string | null
  onSelectFloor: (floor: string) => void
  selectedArea: number | 'ALL'
  onSelectArea: (area: number | 'ALL') => void
}) {
  if (error) return <ErrorNotice message={error} />
  if (!tables) return <Loading label="Đang tải sơ đồ bàn…" />
  if (tables.length === 0) return <Empty title="Chi nhánh chưa có bàn">Quản lý cần tạo khu vực và bàn.</Empty>
  if (areasError) return <ErrorNotice message={areasError} />
  if (!areas) return <Loading label="Đang tải tầng và khu vực…" />

  const areaById = new Map(areas.map((area) => [area.id, area]))
  const floors = [...new Map(areas.map((area) => [area.floorName ?? area.name ?? '', {
    name: area.floorName ?? area.name ?? 'Tầng', order: area.floorSortOrder ?? 999,
  }])).values()].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'vi'))
  const activeFloor = floors.find((floor) => floor.name === selectedFloor)?.name ?? floors[0]?.name
  const floorAreas = areas.filter((area) => (area.floorName ?? area.name) === activeFloor)
  const floorAreaIds = new Set(floorAreas.map((area) => area.id))
  const floorTables = tables.filter((table) => floorAreaIds.has(table.areaId))
  const visibleTables = filterPosTables(floorTables, ordersByTable, tableFilter, tableSearch, paymentStatus)
    .filter((table) => selectedArea === 'ALL' || table.areaId === selectedArea)
  const counts = countPosTableStates(tables, ordersByTable, paymentStatus)
  const floorCounts = countPosTableStates(floorTables, ordersByTable, paymentStatus)
  const filterLabels: Record<PosTableFilter, string> = {
    ALL: 'Tất cả', EMPTY: 'Trống', SERVING: 'Đang phục vụ', READY: 'Đã ra món', SERVED: 'Đã lên đủ món', WAITING_PAYMENT: 'Chờ thanh toán', RESERVED: 'Đã đặt', CLEANING: 'Đang dọn', MAINTENANCE: 'Bảo trì',
  }
  const stateLabels = { EMPTY: 'Trống', SERVING: 'Đang phục vụ', READY: 'Đã ra món', SERVED: 'Đã lên đủ món', WAITING_PAYMENT: 'Chờ thanh toán', RESERVED: 'Đã đặt', CLEANING: 'Đang dọn', MAINTENANCE: 'Bảo trì' } as const
  const areaGroups = new Map<number, TableResponse[]>()
  for (const table of visibleTables) areaGroups.set(table.areaId!, [...(areaGroups.get(table.areaId!) ?? []), table])
  const allKitchenPortions = [...ordersByTable.values()].flat().reduce((sum, order) => sum + (order.items ?? [])
    .filter((item) => item.status === 'PENDING' || item.status === 'COOKING').reduce((quantity, item) => quantity + (item.quantity ?? 0), 0), 0)
  const openTableCount = [...ordersByTable.keys()].filter((tableId) => (ordersByTable.get(tableId) ?? []).length > 0).length

  return (
    <div className="floor-areas">
      <header className="pos-floor-header">
        <div><span className="pos-kicker">BÁN HÀNG / SƠ ĐỒ BÀN</span><h1>{branchName}</h1></div>
        <label className="pos-search"><Search size={16} aria-hidden="true" /><span className="sr-only">Tìm bàn</span>
          <input aria-label="Tìm bàn" placeholder="Tìm bàn…" value={tableSearch} onChange={(event) => onTableSearch(event.target.value)} />
        </label>
      </header>
      <div className="pos-table-stats" aria-label="Tổng hợp bàn">
        <div><span>TỔNG BÀN</span><strong>{tables.length}</strong></div>
        <div><span>TRỐNG</span><strong className="is-empty">{counts.EMPTY}</strong></div>
        <div><span>ĐANG PHỤC VỤ</span><strong className="is-serving">{counts.SERVING}</strong></div>
        <div><span>ĐÃ RA MÓN</span><strong className="is-ready">{counts.READY}</strong></div>
        <div><span>CHỜ THANH TOÁN</span><strong className="is-payment">{counts.WAITING_PAYMENT}</strong></div>
        <div><span>PHẦN CẦN LÀM</span><strong>{allKitchenPortions}</strong></div>
        <div><span>ĐƠN ĐANG MỞ</span><strong>{openTableCount}</strong></div>
      </div>
      <div className="pos-table-tools">
        <div className="pos-table-filters" role="group" aria-label="Lọc bàn">
          {(Object.keys(filterLabels) as PosTableFilter[]).map((key) => (
            <button key={key} className={`pos-filter${tableFilter === key ? ' is-active' : ''}`} aria-pressed={tableFilter === key} onClick={() => onTableFilter(key)}>
              {filterLabels[key]} <span>{floorCounts[key]}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="pos-floor-tabs" role="tablist" aria-label="Chọn tầng">
        {floors.map((floor) => <button key={floor.name} role="tab" aria-selected={activeFloor === floor.name}
          className={activeFloor === floor.name ? 'is-active' : ''} onClick={() => onSelectFloor(floor.name)}>
          {floor.name}<span>{tables.filter((table) => areas.some((area) => area.id === table.areaId && (area.floorName ?? area.name) === floor.name)).length}</span>
        </button>)}
      </div>
      <div className="pos-area-tabs" role="group" aria-label="Lọc khu vực">
        <button aria-pressed={selectedArea === 'ALL'} className={selectedArea === 'ALL' ? 'is-active' : ''} onClick={() => onSelectArea('ALL')}>Tất cả khu</button>
        {floorAreas.map((area) => <button key={area.id} aria-pressed={selectedArea === area.id} className={selectedArea === area.id ? 'is-active' : ''}
          onClick={() => onSelectArea(area.id!)}>{area.name}</button>)}
      </div>
      {visibleTables.length === 0 && <Empty title="Không tìm thấy bàn phù hợp">Thử đổi tầng, khu vực, trạng thái hoặc từ khóa.</Empty>}
      {[...areaGroups.entries()].map(([areaId, list]) => (
        <section key={areaId} className="pos-area-section">
          <div className="pos-area-heading"><h2 className="area-title">{areaById.get(areaId)?.name ?? 'Khu vực'}</h2><span>{list.length} bàn</span></div>
          <div className="floor pos-table-grid">
            {[...list].sort((a, b) => (a.positionY ?? 0) - (b.positionY ?? 0) || (a.positionX ?? 0) - (b.positionX ?? 0) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0)).map((t) => {
              const open     = ordersByTable.get(t.id!) ?? []
              const occupied = open.length > 0 || t.status === 'OCCUPIED'
              const total    = open.reduce((s, o) => s + (o.totalAmount ?? 0), 0)
              const state = getPosTableState(t, open, paymentStatus)
              const hasReady = state === 'READY' || flashReadyTables.has(t.id!)
              const tileState = state.toLowerCase()
              const stateLabel = stateLabels[state]
              return (
                <button
                  key={t.id}
                  className={[
                    'table-tile',
                    tileState,
                    hasReady ? 'has-ready' : '',
                    selectedTable === t.id ? 'selected' : '',
                  ].filter(Boolean).join(' ')}
                  onClick={() => onSelect(t.id!)}
                  aria-pressed={selectedTable === t.id}
                  aria-label={`Bàn ${t.name}, ${stateLabel.toLowerCase()}${hasReady ? ', có món sẵn sàng' : ''}`}
                >
                  <span className="tno">{t.name}</span>
                  <span className="tstate">{stateLabel}</span>
                  <span className="tmeta">
                    <span>{t.capacity} chỗ</span>
                    {occupied && <span className="tamt">{money(total)}</span>}
                  </span>
                  {hasReady && (
                    <span className="tile-ready-badge">
                      <Bell size={12} aria-hidden="true" /><span className="tile-ready-text">Đã ra món</span>
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------- takeaway list

function TakeawayList({ orders, paused, wait, selected, onSelect }: {
  orders: OrderResponse[]; paused: boolean; wait?: number; selected: Selection
  onSelect: (id: number) => void
}) {
  return (
    <div>
      {paused && (
        <div className="notice notice-bad" style={{ marginBottom: 14 }} role="alert">
          <Ban size={18} aria-hidden="true" />
          <div>
            <strong>Bếp đang quá tải — tạm ngưng nhận đơn mang về.</strong>{' '}
            Khách tại bàn vẫn được phục vụ{wait ? `; ước tính chờ ~${wait} phút` : ''}. Hệ thống tự mở lại khi bếp bớt tải.
          </div>
        </div>
      )}
      {orders.some((o) => o.status === 'AWAITING_PAYMENT') && (
        <>
          <h3 className="area-title"><Globe size={14} aria-hidden="true" /> Đơn web chờ xác nhận / thanh toán · bếp chưa nhận</h3>
          <div className="takeaway-list" style={{ marginBottom: 18 }}>
            {orders.filter((o) => o.status === 'AWAITING_PAYMENT').map((o) => (
              <button key={o.id} className={`ticket web-waiting${selected?.kind === 'order' && selected.orderId === o.id ? ' selected' : ''}`} onClick={() => onSelect(o.id!)}>
                <span className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="code">{o.code}</span>
                  <Chip tone={o.transferClaimedAt ? 'info' : 'warn'}>{o.transferClaimedAt ? 'Khách báo đã chuyển' : o.payMethod === 'BANK_TRANSFER' ? 'Chuyển khoản' : 'Tiền mặt'}</Chip>
                </span>
                <span style={{ fontWeight: 'var(--fw-semibold)' }}>{o.guestName} · <span className="num">{o.guestPhone}</span></span>
                <span className="muted" style={{ fontSize: 'var(--fs-13)' }}>{o.items?.filter((i) => i.status !== 'CANCELLED').length} món · đặt lúc {time(o.createdAt)}</span>
                <span className="num" style={{ fontWeight: 'var(--fw-semibold)' }}>{money(o.totalAmount)}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {orders.filter((o) => o.status !== 'AWAITING_PAYMENT').length === 0 ? (
        <Empty title="Chưa có đơn mang đi nào đang mở" />
      ) : (
        <div className="takeaway-list">
          {orders.filter((o) => o.status !== 'AWAITING_PAYMENT').map((o) => {
            const liveItems = (o.items ?? []).filter((i) => i.status !== 'CANCELLED')
            const kitchenDone = o.status === 'OPEN' && liveItems.length > 0 && liveItems.every((i) => i.status === 'READY' || i.status === 'SERVED')
            const readyWaitingPack = kitchenDone && o.takeawayStage !== 'PACKING' && o.takeawayStage !== 'READY_FOR_PICKUP'
            return (
              <button key={o.id} className={`ticket${selected?.kind === 'order' && selected.orderId === o.id ? ' selected' : ''}`} onClick={() => onSelect(o.id!)}>
                <span className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="code">{o.code}</span>
                  <Chip tone={o.takeawayStage === 'READY_FOR_PICKUP' ? 'ok' : readyWaitingPack ? 'warn' : 'info'}>
                    {readyWaitingPack
                      ? 'Sẵn sàng nhận / Giao ship'
                      : o.takeawayStage ? (TAKEAWAY_STAGE_LABEL[o.takeawayStage] ?? o.takeawayStage) : ORDER_TYPE_LABEL[o.orderType!]}
                  </Chip>
                </span>
                {o.guestName && <span style={{ fontWeight: 'var(--fw-semibold)' }}>{o.guestName}</span>}
                <span className="muted" style={{ fontSize: 'var(--fs-13)' }}>
                  {liveItems.length} món · {o.pickupAt ? `nhận ${time(o.pickupAt)}` : time(o.createdAt)} · {o.paid ? 'Đã thanh toán' : 'Chưa thanh toán'}
                </span>
                <span className="num" style={{ fontWeight: 'var(--fw-semibold)' }}>{money(o.totalAmount)}</span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- menu board

function PosCardPhoto({ src, name }: { src?: string | null; name?: string }) {
  const resolved = mediaUrl(src ?? undefined)
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  if (resolved && failedSrc !== resolved) {
    return <img className="pos-card-img" src={resolved} alt="" loading="lazy" onError={() => setFailedSrc(resolved)} />
  }
  return <span className="pos-card-placeholder" aria-hidden="true">{(name ?? 'M').trim().charAt(0).toUpperCase()}</span>
}

function MenuBoard({ items, categories, error, onAdd, draftCounts, disabled, search, onSearch }: {
  items?: BranchMenuItemResponse[]; categories?: MenuCategoryResponse[]; error: string | null
  onAdd: (item: BranchMenuItemResponse) => void; draftCounts: Map<number, number>; disabled: boolean
  search: string; onSearch: (value: string) => void
}) {
  const [activeCategory, setActiveCategory] = useState<number | 'ALL'>('ALL')

  if (error) return <ErrorNotice message={error} />
  if (!items) return <Loading label="Đang tải menu…" />

  const countsByCategory = new Map<number, number>()
  for (const it of items) {
    if (it.categoryId != null) countsByCategory.set(it.categoryId, (countsByCategory.get(it.categoryId) ?? 0) + 1)
  }
  const availableCategories = (categories ?? [])
    .filter((c) => c.id != null && (countsByCategory.get(c.id) ?? 0) > 0)

  const filteredItems = filterPosMenu(items, activeCategory, search)
  const groups = new Map<number, BranchMenuItemResponse[]>()
  for (const it of filteredItems) groups.set(it.categoryId!, [...(groups.get(it.categoryId!) ?? []), it])
  const catName = (id: number) => categories?.find((c) => c.id === id)?.name ?? 'Món'

  return (
    <section className="menu-board" id="menu-board" aria-label="Menu chi nhánh">
      <h3>
        <span className="board-title">Thực đơn</span>
        {disabled && <span style={{ fontSize: 'var(--fs-13)', fontWeight: 'var(--fw-medium)' }}>Chọn bàn để gọi món</span>}
      </h3>
      <div className="pos-menu-sticky">
        <label className="pos-search pos-menu-search">
          <Search size={16} aria-hidden="true" />
          <span className="sr-only">Tìm món</span>
          <input aria-label="Tìm món" placeholder="Tìm tên món, mã món…" value={search} onChange={(event) => onSearch(event.target.value)} />
          {search && (
            <button type="button" className="pos-search-clear" aria-label="Xóa tìm món" onClick={() => onSearch('')}>
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </label>
        {availableCategories.length > 0 && (
          <div className="pos-menu-cats" role="tablist" aria-label="Danh mục món ăn">
            <button
              type="button"
              role="tab"
              aria-selected={activeCategory === 'ALL'}
              className={activeCategory === 'ALL' ? 'is-active' : ''}
              onClick={() => setActiveCategory('ALL')}
            >
              {`Tất cả (${items.length})`}
            </button>
            {availableCategories.map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={activeCategory === c.id}
                className={activeCategory === c.id ? 'is-active' : ''}
                onClick={() => setActiveCategory(c.id!)}
              >
                {`${c.name} (${countsByCategory.get(c.id!) ?? 0})`}
              </button>
            ))}
          </div>
        )}
      </div>
      {filteredItems.length === 0 && <Empty title="Không có món phù hợp">Thử đổi từ khóa tìm món hoặc danh mục.</Empty>}
      {[...groups.entries()].map(([catId, list]) => (
        <div key={catId} className="pos-menu-group">
          <div className="menu-cat">{catName(catId)}</div>
          <div className="pos-dish-grid">
            {list.map((it) => {
              const soldOut = it.available === false || it.outOfStock === true
              const unknownAvailability = it.available == null && !it.outOfStock
              const qty = it.menuItemId != null ? (draftCounts.get(it.menuItemId) ?? 0) : 0
              return (
                <button
                  key={it.menuItemId}
                  type="button"
                  className={`pos-dish-card${soldOut ? ' is-soldout' : ''}${qty > 0 ? ' is-picked' : ''}`}
                  onClick={() => onAdd(it)}
                  disabled={soldOut || unknownAvailability || disabled}
                  aria-label={soldOut ? `${it.name}, hết món` : unknownAvailability ? `${it.name}, chưa xác định tình trạng` : `Thêm ${it.name}, ${money(it.price)}`}
                >
                  <div className="pos-card-media">
                    <PosCardPhoto src={it.imageUrl} name={it.name} />
                    {!soldOut && !unknownAvailability && <span className="pos-card-price">{money(it.price)}</span>}
                    {qty > 0 && <span className="pos-card-qty">×{qty}</span>}
                    {soldOut && <span className="pos-card-mask">HẾT MÓN</span>}
                    {unknownAvailability && <span className="pos-card-mask">ĐANG CẬP NHẬT</span>}
                  </div>
                  <div className="pos-card-body">
                    <span className="pos-card-name"><Strikable on={soldOut}>{it.name}</Strikable></span>
                    <span className="pos-card-unit">{it.unit || 'Phần'}</span>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </section>
  )
}

// ---------------------------------------------------------------- order column

function OrderColumn(props: {
  role?: string; branchId: number; hasBranchSession: boolean; canCashSession: boolean; canManageFloor: boolean
  onOpenCashSession: () => Promise<void>; onGoBilling: (orderId: number) => void
  canViewPayment: boolean; canTakePayment: boolean; canOrderTake: boolean; canVoidRequest: boolean; canManageCustomer: boolean; canApplyDiscount: boolean
  selection: Selection; order?: OrderResponse; siblingOrders: OrderResponse[]
  onPickSibling: (id: number) => void; tableId?: number; tableStatus?: string; tableName?: string; tableCapacity?: number; tableArea?: string; tableFloor?: string
  onOpenMenu: () => void; onDismiss: () => void; menu: BranchMenuItemResponse[]
  draft: DraftLine[]; setDraft: (fn: (d: DraftLine[]) => DraftLine[]) => void
  onChanged: () => Promise<void> | void; onCreated: (o: OrderResponse) => void; onClosed: () => void
}) {
  const { selection, order, draft, setDraft, menu, branchId, hasBranchSession, canCashSession, canManageFloor, onOpenCashSession, onGoBilling, canViewPayment, canTakePayment, canOrderTake, canVoidRequest, canManageCustomer, canApplyDiscount, tableId, tableStatus } = props
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [voidItemId, setVoidItemId] = useState<number | null>(null)
  const [voidReasonPreset, setVoidReasonPreset] = useState('Khách đổi ý')
  const [voidReason, setVoidReason] = useState('')

  const VOID_REASONS = [
    'Khách đổi ý',
    'Gọi nhầm món',
    'Món ra chậm / Khách chờ lâu',
    'Hết nguyên liệu',
    'Món lỗi / Không đạt chất lượng',
    'Khách về sớm',
  ]

  const [phone, setPhone] = useState('')
  const [customer, setCustomer] = useState<CustomerResponse | null>(null)
  const [newName, setNewName] = useState('')
  const [notFound, setNotFound] = useState(false)
  const [pointsText, setPointsText] = useState('')
  const [promo, setPromo] = useState('')
  const [promoCheck, setPromoCheck] = useState<PromotionCheckResponse | null>(null)

  const payment = useData(
    () => (order && canViewPayment ? get<PaymentResponse>(`/payments/order/${order.id}`).catch(() => null) : Promise.resolve(null)),
    [order?.id, order?.totalAmount, canViewPayment],
    order?.status === 'AWAITING_PAYMENT' && canViewPayment ? 4000 : undefined,
  )

  if (!selection) return null

  const priceOf = (id: number) => menu.find((m) => m.menuItemId === id)
  const draftSubtotal = draft.reduce((s, l) => s + (priceOf(l.menuItemId)?.price ?? 0) * l.quantity, 0)
  const maxOrderPoints = Math.floor(Math.max(0, draftSubtotal - (promoCheck?.discount ?? 0)) / 1000)
  const maxUsablePoints = Math.min(customer?.points ?? 0, maxOrderPoints)
  const points = Math.max(0, Math.min(maxUsablePoints, Number(pointsText) || 0))
  const paid    = Boolean(order?.paid) || payment.data?.status === 'PAID'
  const awaiting = order?.status === 'AWAITING_PAYMENT'
  const isMaintenance = tableStatus === 'MAINTENANCE'
  const canAddDishes = !paid && !awaiting && !isMaintenance && (Boolean(order) || hasBranchSession)
  const items   = order?.items ?? []
  const unfinished = items.filter((i) => i.status === 'PENDING' || i.status === 'COOKING' || i.status === 'VOID_REQUESTED')

  async function run(action: () => Promise<unknown>, success?: string) {
    setBusy(true); setError(null)
    try { await action(); if (success) toast(success) }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Có lỗi xảy ra') }
    finally { setBusy(false) }
  }

  const sendDraft = () => {
    if (draft.length === 0) return
    const itemsToSend = draft.map(({ menuItemId, quantity, notes, allergyNote }) => ({
      menuItemId,
      quantity,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      ...(allergyNote?.trim() ? { allergyNote: allergyNote.trim() } : {}),
    }))

    if (order) {
      run(async () => {
        await post(`/orders/${order.id}/items`, { items: itemsToSend })
        setDraft(() => [])
        await props.onChanged()
      }, 'Đã gửi món xuống bếp')
    } else {
      run(async () => {
        const created = await post<OrderResponse>('/orders', {
          branchId,
          orderType: selection.kind === 'table' ? 'DINE_IN' : selection.kind === 'new' ? selection.type : 'TAKEAWAY',
          tableId: selection.kind === 'table' ? selection.tableId : undefined,
          customerId: customer?.id,
          promotionCode: promoCheck ? promo.trim() : undefined,
          pointsToUse: points > 0 ? points : undefined,
          items: itemsToSend,
        })
        props.onCreated(created)
        setDraft(() => [])
      }, 'Đã tạo đơn & gửi món xuống bếp')
    }
  }

  const cancelItem = (item: OrderItemResponse) => run(async () => {
    await put(`/orders/${order!.id}/items/${item.id}/cancel`, { reason: 'Huỷ tại quầy' })
    await props.onChanged()
  }, `Đã huỷ ${item.itemName}`)

  const cancelKitchenItem = (item: OrderItemResponse) => {
    const needsKitchenConfirm = item.needsKitchen !== false && (item.status === 'PENDING' || item.status === 'COOKING')
    return run(async () => {
      const reason = voidReasonPreset === 'OTHER'
        ? (voidReason.trim() || 'Khác')
        : voidReasonPreset
      await put(`/orders/${order!.id}/items/${item.id}/cancel`, { reason })
      setVoidItemId(null); setVoidReasonPreset('Khách đổi ý'); setVoidReason('')
      await props.onChanged()
    }, needsKitchenConfirm
      ? `Đã gửi yêu cầu hủy ${item.itemName} sang Bếp — chờ Bếp xác nhận`
      : `Đã huỷ ${item.itemName}`)
  }

  const complete = () => run(async () => {
    await put(`/orders/${order!.id}/complete`)
    props.onClosed()
  }, 'Đã hoàn tất đơn')

  const cancelOrder = async () => {
    if (!(await confirmDialog({ title: `Huỷ cả đơn ${order!.code}?`, message: 'Các món chưa phục vụ sẽ bị gỡ khỏi bếp.', confirmLabel: 'Huỷ đơn', cancelLabel: 'Giữ đơn', danger: true }))) return
    run(async () => {
      await put(`/orders/${order!.id}/cancel`)
      props.onClosed()
    }, 'Đã huỷ đơn')
  }

  async function lookupCustomer() {
    setNotFound(false); setCustomer(null)
    try {
      setCustomer(await get<CustomerResponse>(`/customers/by-phone?phone=${encodeURIComponent(phone.trim())}`))
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setNotFound(true)
      else setError(e instanceof ApiError ? e.message : 'Không tra được khách')
    }
  }

  async function createCustomer() {
    await run(async () => {
      setCustomer(await post<CustomerResponse>('/customers', { fullName: newName.trim(), phone: phone.trim() }))
      setNotFound(false)
    }, 'Đã tạo khách')
  }

  async function checkPromo() {
    setPromoCheck(null)
    await run(async () => {
      setPromoCheck(await get<PromotionCheckResponse>(
        `/promotions/check?code=${encodeURIComponent(promo.trim())}&branchId=${branchId}&orderAmount=${draftSubtotal}`))
    })
  }

  const title = tableId != null ? props.tableName ?? order?.tableName ?? ''
    : order?.code ?? (selection.kind === 'new' ? ORDER_TYPE_LABEL[selection.type] : '')

  return (
    <aside className="pos-order" aria-label="Đơn hàng">
      <div className="order-head">
        <div>
          {tableId != null
            ? <div className="big"><UtensilsCrossed size={16} style={{ verticalAlign: '-2px', marginRight: 6 }} />Bàn {title}</div>
            : <div style={{ fontWeight: 'var(--fw-semibold)', fontSize: 'var(--fs-20)' }}>{title}</div>}
          <div className="code">{order ? `${order.code} · ${ORDER_TYPE_LABEL[order.orderType!]} · mở lúc ${time(order.createdAt)}` : 'Đơn mới'}</div>
          {tableId != null && <div className="pos-table-context">{props.tableFloor ?? 'Chưa gán tầng'} · {props.tableArea ?? 'Chưa gán khu'} · {props.tableCapacity ?? 0} chỗ</div>}
        </div>
        <div className="pos-order-head-actions">
          {paid && <Chip tone="ok"><Check size={14} aria-hidden="true" /> Đã thu tiền</Chip>}
          <button className="btn btn-accent pos-add-dish" onClick={props.onOpenMenu} disabled={!canAddDishes}>
            <Plus size={18} aria-hidden="true" /> Gọi thêm món
          </button>
          <button className="pos-drawer-close" aria-label="Đóng chi tiết bàn" onClick={props.onDismiss}><X size={20} /></button>
        </div>
      </div>

      {order?.orderSource === 'WEB_TAKEAWAY' && order?.guestName && (
        <div className={`web-guest${awaiting ? ' waiting' : ''}`}>
          <Globe size={16} aria-hidden="true" />
          <div>
            <strong>Đơn web · {order.guestName}</strong> · <span className="num">{order.guestPhone}</span>
            {order.pickupAt && <span> · Hẹn nhận {time(order.pickupAt)}</span>}
            <div>
              {order.takeawayStage && <strong>{TAKEAWAY_STAGE_LABEL[order.takeawayStage] ?? order.takeawayStage} · </strong>}
              {order.paid
                ? `Đã thanh toán (${order.payMethod === 'BANK_TRANSFER' ? 'chuyển khoản' : 'tiền mặt/thẻ'}).`
                : `Chưa thanh toán (${order.payMethod === 'BANK_TRANSFER' ? 'chuyển khoản' : 'trả tại quầy'}).`}
            </div>
          </div>
        </div>
      )}

      {order?.orderType === 'TAKEAWAY' && order.status === 'OPEN' && (() => {
        const active = items.filter((i) => i.status !== 'CANCELLED')
        const allReady = active.length > 0 && active.every((i) => i.status === 'READY' || i.status === 'SERVED')
        if (!allReady) return null
        return (
          <div className="row" style={{ padding: '8px 20px', gap: 8, flexWrap: 'wrap', borderBottom: '1px solid var(--rule)', background: 'var(--surface-2, #f8fafc)', fontSize: 'var(--fs-13)' }}>
            <strong>Tất cả món mang về đã chế biến xong.</strong>
            <span className="muted">
              {paid ? 'Đơn đã thanh toán — sẵn sàng đóng gói & bàn giao ở thanh thao tác bên dưới.' : 'Chờ thu ngân thu tiền trước khi bàn giao hoàn tất.'}
            </span>
          </div>
        )
      })()}

      {props.siblingOrders.length > 1 && (
        <div className="row" style={{ padding: '8px 20px', borderBottom: '1px solid var(--rule)', fontSize: 'var(--fs-13)' }}>
          Bàn có {props.siblingOrders.length} đơn:
          {props.siblingOrders.map((o) => (
            <button key={o.id} className="btn btn-sm" onClick={() => props.onPickSibling(o.id!)} aria-pressed={o.id === order?.id}>{o.code?.split('-').pop()}</button>
          ))}
        </div>
      )}

      <div className="order-lines">
        {error && <div style={{ margin: '10px 0' }}><ErrorNotice message={error} /></div>}
        {!order && isMaintenance && (
          <div className="notice notice-warn" role="status" style={{ margin: '8px 0' }}>
            Bàn đang bảo trì — không thể tạo đơn gọi món.
          </div>
        )}
        {!order && tableId != null && tableStatus === 'CLEANING' && canManageFloor && (
          <div className="notice" role="status" style={{ margin: '8px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <span>Bàn vừa trả khách và đang chờ dọn.</span>
            <button
              type="button"
              className="btn btn-sm btn-accent"
              disabled={busy}
              onClick={() => run(async () => {
                await put(`/tables/${tableId}/status`, { status: 'AVAILABLE' })
                await props.onChanged()
              }, 'Bàn đã sẵn sàng đón khách')}
            >
              Đánh dấu đã dọn (Trống)
            </button>
          </div>
        )}
        {items.length === 0 && draft.length === 0 && !isMaintenance && (
          <Empty title={order ? 'Đơn chưa có món' : 'Chưa gọi món'}>Chạm vào món trên bảng để thêm.</Empty>
        )}

        {/* ── Submitted items ── */}
        {items.map((it) => {
          const cancelled = it.status === 'CANCELLED'
          const voidPending = it.status === 'VOID_REQUESTED'
          const isEditingVoid = voidItemId === it.id
          return (
            <div key={it.id} className={`line${cancelled ? ' cancelled' : ''}${voidPending ? ' void-pending' : ''}`}>
              <span className="lname with-thumb">
                <DishThumb src={menu.find((m) => m.menuItemId === it.menuItemId)?.imageUrl} name={it.itemName} size="sm" />
                <Strikable on={cancelled}>{it.quantity} × {it.itemName}</Strikable>
              </span>
              <span className="lamt">{money(it.amount)}</span>
              <span className="lsub">
                <ItemStatus status={it.status} />
                {it.notes && <span className="order-item-notes">Ghi chú: {it.notes}</span>}
                {(it as KitchenLine).allergyNote && <span className="void-reason-tag">Dị ứng: {(it as KitchenLine).allergyNote}</span>}
                {(it as KitchenLine).issueType && <span className="void-reason-tag" role="status">{ISSUE_TEXT[(it as KitchenLine).issueType!]}{(it as KitchenLine).issueNote ? `: ${(it as KitchenLine).issueNote}` : ''}
                  <button className="btn btn-sm" disabled={busy} onClick={() => run(async () => { await put(`/kitchen/items/${it.id}/issue/resolve`); await props.onChanged() }, 'Đã ghi nhận: đã báo khách')}>Đã báo khách</button></span>}
                {it.cancelReason && <span>· {it.cancelReason}</span>}
                {voidPending && it.voidReason && <span className="void-reason-tag">Chờ bếp: "{it.voidReason}"</span>}
                {!cancelled && !voidPending && it.voidDecision === 'REJECTED' && (
                  <span className="void-reason-tag" role="status" style={{ background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca' }}>
                    ⚠ Bếp từ chối hủy{it.voidRejectReason ? `: ${it.voidRejectReason}` : ''}
                  </span>
                )}
                <span style={{ marginLeft: 'auto' }} className="row">
                  {!paid && !awaiting && canOrderTake && (it.status === 'PENDING' || it.status === 'READY') && it.needsKitchen === false && (
                    <button className="icon-btn" title="Huỷ món" aria-label={`Huỷ ${it.itemName}`} onClick={() => cancelItem(it)} disabled={busy}>
                      <X size={16} aria-hidden="true" />
                    </button>
                  )}
                  {!paid && !awaiting && (canOrderTake || canVoidRequest) && it.needsKitchen !== false && (it.status === 'PENDING' || it.status === 'COOKING' || it.status === 'READY' || voidPending) && (
                    <button className="btn btn-sm btn-ghost void-req-btn" title={voidPending ? 'Đang chờ bếp xác nhận hủy' : 'Gửi yêu cầu hủy món sang bếp'}
                      onClick={() => { setVoidItemId(it.id ?? null); setVoidReasonPreset('Khách đổi ý'); setVoidReason('') }} disabled={busy || voidPending}>
                      {voidPending ? 'Chờ bếp xác nhận hủy' : <><AlertTriangle size={14} aria-hidden="true" /> Huỷ món</>}
                    </button>
                  )}
                </span>
              </span>
              {isEditingVoid && (
                <div className="void-dialog">
                  <select
                    className="input"
                    aria-label="Chọn lý do hủy món"
                    value={voidReasonPreset}
                    onChange={(e) => setVoidReasonPreset(e.target.value)}
                  >
                    {VOID_REASONS.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                    <option value="OTHER">Khác</option>
                  </select>
                  {voidReasonPreset === 'OTHER' && (
                    <input
                      className="input"
                      placeholder="Nhập lý do hủy món…"
                      autoFocus
                      value={voidReason}
                      onChange={(e) => setVoidReason(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && cancelKitchenItem(it)}
                    />
                  )}
                  <div className="row">
                    <button
                      className="btn btn-sm btn-danger"
                      onClick={() => cancelKitchenItem(it)}
                      disabled={busy || (voidReasonPreset === 'OTHER' && !voidReason.trim())}
                    >
                      Xác nhận hủy
                    </button>
                    <button className="btn btn-sm btn-ghost" onClick={() => setVoidItemId(null)}>Thôi</button>
                  </div>
                </div>
              )}
            </div>
          )
        })}

        {draft.map((line) => {
          const m = priceOf(line.menuItemId)
          return (
            <div key={line.menuItemId} className="line">
              <span className="lname with-thumb">
                <DishThumb src={m?.imageUrl} name={m?.name} size="sm" />
                {m?.name}
              </span>
              <span className="lamt">{money((m?.price ?? 0) * line.quantity)}</span>
              <span className="lsub">
                <Chip tone="warn">Chưa gửi bếp</Chip>
                <span className="qty-btns" style={{ marginLeft: 'auto' }}>
                  <button className="icon-btn" aria-label="Bớt"
                    onClick={() => setDraft((d) => d.map((x) => x.menuItemId === line.menuItemId ? { ...x, quantity: Math.max(1, x.quantity - 1) } : x))}>
                    <Minus size={16} />
                  </button>
                  <span className="num" style={{ minWidth: 24, textAlign: 'center', fontWeight: 'var(--fw-semibold)', color: 'var(--ink)' }}>{line.quantity}</span>
                  <button className="icon-btn" aria-label="Thêm"
                    onClick={() => setDraft((d) => d.map((x) => x.menuItemId === line.menuItemId ? { ...x, quantity: x.quantity + 1 } : x))}>
                    <Plus size={16} />
                  </button>
                  <button className="icon-btn" aria-label="Bỏ món"
                    onClick={() => setDraft((d) => d.filter((x) => x.menuItemId !== line.menuItemId))}>
                    <Trash2 size={16} />
                  </button>
                </span>
              </span>
              <div className="draft-notes">
                <label htmlFor={`draft-note-${line.menuItemId}`}>Ghi chú món</label>
                <div className="draft-note-presets">
                  {['Không hành', 'Ít cay', 'Không đá', 'Medium', 'Well done'].map((preset) => (
                    <button key={preset} type="button" className="pos-note-preset" aria-pressed={line.notes === preset}
                      onClick={() => setDraft((d) => d.map((x) => x.menuItemId === line.menuItemId ? { ...x, notes: x.notes === preset ? '' : preset } : x))}>
                      {preset}
                    </button>
                  ))}
                </div>
                <input id={`draft-note-${line.menuItemId}`} className="input" aria-label={`Ghi chú ${m?.name ?? 'món'}`} maxLength={240} placeholder="Ghi chú riêng cho món này…"
                  value={line.notes} onChange={(event) => setDraft((d) => d.map((x) => x.menuItemId === line.menuItemId ? { ...x, notes: event.target.value } : x))} />
                <input className="input" aria-label={`Dị ứng ${m?.name ?? 'món'}`} maxLength={255} placeholder="Dị ứng của khách (bếp thấy riêng)…"
                  value={line.allergyNote ?? ''} onChange={(event) => setDraft((d) => d.map((x) => x.menuItemId === line.menuItemId ? { ...x, allergyNote: event.target.value } : x))} />
              </div>
            </div>
          )
        })}
        {draft.length > 0 && (
          <button className="btn btn-accent btn-block" disabled={busy || !canAddDishes} onClick={sendDraft}>
            <Send size={15} aria-hidden="true" /> {order ? 'Gửi món xuống bếp' : 'Tạo đơn & gửi bếp'}
          </button>
        )}
      </div>

      {/* Customer / promo extras for new orders */}
      {!order && draft.length > 0 && (canManageCustomer || canApplyDiscount) && (
        <div className="extras">
          {canManageCustomer && <div className="row">
            <UserRound size={18} aria-hidden="true" className="muted" />
            {customer ? (
              <span style={{ flex: 1 }}><strong>{customer.fullName ?? customer.phone}</strong> · <span className="num">{customer.points}</span> điểm</span>
            ) : (
              <>
                <input className="input" inputMode="tel" placeholder="SĐT khách (tích điểm)" value={phone} onChange={(e) => setPhone(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && lookupCustomer()} />
                <button className="btn btn-sm" onClick={lookupCustomer} disabled={!phone.trim()}><Search size={15} aria-hidden="true" /> Tra</button>
              </>
            )}
            {customer && <button className="btn btn-sm btn-ghost" onClick={() => { setCustomer(null); setPointsText('') }}>Đổi</button>}
          </div>}
          {canManageCustomer && notFound && (
            <div className="row">
              <input className="input" placeholder="Tên khách mới" value={newName} onChange={(e) => setNewName(e.target.value)} />
              <button className="btn btn-sm" onClick={createCustomer} disabled={!newName.trim() || busy}>Tạo khách</button>
            </div>
          )}
          {canManageCustomer && customer && (customer.points ?? 0) > 0 && (
            <div className="row" style={{ fontSize: 'var(--fs-14)', flexWrap: 'wrap' }}>
              <label className="row" style={{ gap: 6 }}>
                Dùng điểm
                <input className="input num" type="number" min={0} max={maxUsablePoints} placeholder="0" value={pointsText}
                  onChange={(e) => setPointsText(readIntInput(e, { max: maxUsablePoints }))}
                  style={{ width: 90, flex: 'none' }} />
              </label>
              <button type="button" className="btn btn-sm" disabled={maxUsablePoints <= 0}
                onClick={() => setPointsText(String(maxUsablePoints))}>
                Dùng tối đa ({maxUsablePoints})
              </button>
              <span className="muted">= {money(points * 1000)}</span>
            </div>
          )}
          {canApplyDiscount && <div className="row">
            <Ticket size={18} aria-hidden="true" className="muted" />
            <input className="input" placeholder="Mã khuyến mãi" value={promo}
              onChange={(e) => { setPromo(e.target.value.toUpperCase()); setPromoCheck(null) }} />
            <button className="btn btn-sm" onClick={checkPromo} disabled={!promo.trim() || busy}>Áp mã</button>
          </div>}
          {promoCheck && <div className="notice notice-ok" style={{ padding: '8px 12px' }}><Check size={16} aria-hidden="true" /> {promoCheck.name}: giảm {money(promoCheck.discount)}</div>}
        </div>
      )}

      <div className="pos-paybar">
      <MoneyProof order={order} draftSubtotal={draftSubtotal} draftDiscount={promoCheck?.discount ?? 0} draftPoints={points} />

      <div className="order-actions">
        {!order && !hasBranchSession && canCashSession && (
          <button type="button" className="btn btn-accent btn-block" onClick={() => void onOpenCashSession()}>
            <Wallet size={16} aria-hidden="true" /> Mở ca thu ngân để gọi món
          </button>
        )}
        {order && awaiting && order.orderType !== 'DINE_IN' && (
          <>
            <div className="notice notice-warn" role="status">
              Đơn mang về trực tuyến đang chờ xác nhận thanh toán chuyển khoản. Thu ngân cần xác nhận tiền về (hoặc SePay tự động báo tiền về) trước khi gửi bếp.
            </div>
            {canTakePayment && (
              <button className="btn btn-primary btn-lg btn-block" disabled={busy} onClick={() => onGoBilling(order.id!)}>
                <Wallet size={16} aria-hidden="true" /> Xác nhận đã nhận chuyển khoản
              </button>
            )}
          </>
        )}
        {order && !paid && !awaiting && canTakePayment && draft.length === 0 && (
          <button className="btn btn-primary btn-lg btn-block" onClick={() => onGoBilling(order.id!)} disabled={busy || (order.totalAmount ?? 0) < 0}>
            <Wallet size={18} aria-hidden="true" /> Thanh toán / Giảm giá / Tách bill · <span className="num">{money(order.totalAmount)}</span>
          </button>
        )}
        {order && !awaiting && order.orderType === 'TAKEAWAY' && order.takeawayStage === 'HANDED_OVER' && (
          <div className="notice notice-ok" role="status">
            Đã bàn giao — đang chờ khách xác nhận nhận hàng (tự hoàn tất sau 2 giờ).
          </div>
        )}
        {order && !awaiting && order.orderType === 'TAKEAWAY' && order.takeawayStage !== 'HANDED_OVER' && items.filter((i) => i.status !== 'CANCELLED').length > 0 && items.filter((i) => i.status !== 'CANCELLED').every((i) => i.status === 'READY' || i.status === 'SERVED') && paid && (
          order.orderSource === 'WEB_TAKEAWAY' ? (
            <button className="btn btn-primary btn-lg btn-block" disabled={busy} onClick={() => run(async () => { await put(`/orders/${order.id}/takeaway/dispatch`); props.onClosed() }, `Đã bàn giao đơn ${order.code} · chờ khách xác nhận`)}>
              <Check size={18} aria-hidden="true" /> Bàn giao · Chờ khách xác nhận
            </button>
          ) : (
            <button className="btn btn-primary btn-lg btn-block" disabled={busy} onClick={() => run(async () => { await put(`/orders/${order.id}/takeaway/handover`); props.onClosed() }, `Đã bàn giao & hoàn tất đơn ${order.code}`)}>
              <Check size={18} aria-hidden="true" /> Bàn giao &amp; Hoàn tất đơn
            </button>
          )
        )}
        {order && paid && canTakePayment && order.orderType !== 'TAKEAWAY' && (
          <button className="btn btn-primary btn-lg btn-block" onClick={complete} disabled={busy || unfinished.length > 0}>
            <Check size={18} aria-hidden="true" /> {unfinished.length > 0 ? `Còn ${unfinished.length} món bếp đang làm` : 'Hoàn tất đơn, trả bàn'}
          </button>
        )}
        {order && !paid && canTakePayment && (
          <button className="btn btn-danger btn-block" onClick={cancelOrder} disabled={busy}>Huỷ đơn</button>
        )}
        {payment.data && paid && (
          <div className="muted num" style={{ fontSize: 'var(--fs-13)', textAlign: 'center' }}>
            {payment.data.method === 'BANK_TRANSFER'
              ? `Đã nhận chuyển khoản ${money(payment.data.amount)}`
              : `Khách đưa ${money(payment.data.cashReceived)} · thối ${money(payment.data.changeAmount)}`}
          </div>
        )}
      </div>
      </div>
    </aside>
  )
}

function ItemStatus({ status }: { status?: string }) {
  const tone = status === 'READY' || status === 'SERVED' ? 'ok' : status === 'COOKING' ? 'info' : 'neutral'
  return <Chip tone={tone}>{ITEM_STATUS_LABEL[status ?? ''] ?? status}</Chip>
}

function MoneyProof({ order, draftSubtotal, draftDiscount, draftPoints }: {
  order?: OrderResponse; draftSubtotal: number; draftDiscount: number; draftPoints: number
}) {
  if (!order && draftSubtotal === 0) return null
  if (!order) {
    const draftAfter = Math.max(0, draftSubtotal - draftDiscount - draftPoints * 1000)
    return (
      <div className="money-proof">
        <div className="mrow"><span>Tạm tính</span><span>{money(draftSubtotal)}</span></div>
        {draftDiscount > 0 && <div className="mrow minus"><span>Khuyến mãi</span><span>−{money(draftDiscount)}</span></div>}
        {draftPoints > 0 && <div className="mrow minus"><span>Điểm ({draftPoints})</span><span>−{money(draftPoints * 1000)}</span></div>}
        <div className="mrow"><span>VAT</span><span>tính khi gửi bếp</span></div>
        <div className="total"><span>Dự kiến (chưa VAT)</span><strong className="num">{money(draftAfter)}</strong></div>
      </div>
    )
  }
  return (
    <div className="money-proof">
      <div className="mrow"><span>Tạm tính</span><span>{money(order.subtotal)}</span></div>
      {(order.discountAmount ?? 0) > 0 && <div className="mrow minus"><span>Khuyến mãi</span><span>−{money(order.discountAmount)}</span></div>}
      {(order.pointsUsed ?? 0) > 0 && <div className="mrow minus"><span>Điểm ({order.pointsUsed})</span><span>−{money(order.pointsDiscount)}</span></div>}
      <div className="mrow"><span>VAT</span><span>+{money(order.vatAmount)}</span></div>
      <div className="total"><span>Tổng</span><strong className="num"><Counter value={money(order.totalAmount)} size="sm" /></strong></div>
    </div>
  )
}

function ReadyMadeStock({ items, branchId, canToggle, onChanged }: { items: BranchMenuItemResponse[]; branchId: number; canToggle: boolean; onChanged: () => Promise<void> }) {
  const toast = useToast()
  const [busy, setBusy] = useState<number | null>(null)
  async function toggle(m: BranchMenuItemResponse) {
    setBusy(m.menuItemId!)
    try {
      await put(`/branches/${branchId}/menu/${m.menuItemId}/availability`, { available: !m.available })
      await onChanged()
      toast(m.available ? `Đã báo hết ${m.name}` : `${m.name} bán lại`)
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không cập nhật được', true)
    } finally {
      setBusy(null)
    }
  }
  return (
    <section className="ready-made panel panel-pad" aria-label="Món hết hàng & có sẵn">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <strong>Món đang hết &amp; đồ lấy sẵn</strong>
        <span className="muted" style={{ fontSize: 'var(--fs-13)' }}>{canToggle ? 'Bấm để báo hết / bán lại. Món gắn kho tự hết khi kho hết.' : 'Tình trạng do Bếp/Bar và Quản lý cập nhật trực tiếp.'}</span>
      </div>
      {items.length === 0 ? <span className="muted">Tất cả món và đồ uống tại chi nhánh hiện đều đang phục vụ.</span> : (
        <div className="row">
          {items.map((m) => {
            const stationTag = m.needsKitchen === false || m.station === 'BAR' ? 'Có sẵn' : 'Bếp'
            return canToggle ? (
              <button key={m.menuItemId} className="chip-toggle on-light" aria-pressed={!m.available} disabled={busy === m.menuItemId || m.outOfStock}
                title={m.outOfStock ? 'Hết trong kho: nhập thêm hàng ở Kho' : m.available ? 'Bấm để báo hết' : 'Bấm để bán lại'} onClick={() => toggle(m)}>
                <DishThumb src={m.imageUrl} name={m.name} size="sm" />
                <Strikable on={!m.available}>{m.name}</Strikable>
                <span className="state">{stationTag}</span>
                {m.outOfStock && <span className="state state-bad">hết kho</span>}
              </button>
            ) : (
              <span key={m.menuItemId} className="chip-toggle on-light" aria-label={`${m.name}: ${m.available ? 'đang bán' : 'hết món'}`}>
                <DishThumb src={m.imageUrl} name={m.name} size="sm" />
                <Strikable on={!m.available}>{m.name}</Strikable>
                <span className="state">{stationTag}</span>
                <span className={`state ${m.available ? 'state-ok' : 'state-bad'}`}>{m.outOfStock ? 'hết kho' : m.available ? 'đang bán' : 'hết món'}</span>
              </span>
            )
          })}
        </div>
      )}
    </section>
  )
}
