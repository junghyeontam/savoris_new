import { useCallback, useEffect, useMemo, useState } from 'react'
import { LayoutGrid, Plus, X } from 'lucide-react'
import { ApiError, get, post, put } from '../api/client'
import type { AreaResponse, OrderResponse } from '../api/types'
import type { TableView } from '../api/admin-types'
import { useAuth } from '../auth'
import { ErrorNotice } from '../components/Feedback'
import { useToast } from '../components/Toast'
import { TABLE_STATUS_LABEL, isOwner } from '../lib/access'
import { PageHeading, clock, useLiveBranch, vnd } from './shared'

interface Waiter { id: number; fullName: string }

// Physical states; "reserved" is shown from the bookings assigned to a table and their times
const STATUS_ORDER = ['AVAILABLE', 'OCCUPIED', 'AWAITING_PAYMENT', 'CLEANING', 'MAINTENANCE'] as const

/**
 * The floor of one branch: tables by area, coloured by state, with who serves them.
 * Host and manager seat guests, hold, clear, move and merge tables and hand tables to waiters;
 * the cashier and the owner only look (the owner through the branch page, in view mode).
 */
export function FloorPage({ branchId: forBranch, viewOnly: forcedView }: { branchId?: number; viewOnly?: boolean }) {
  const auth = useAuth()
  const toast = useToast()
  const branchId = forBranch ?? auth.branchId
  const can = auth.can
  const viewOnly = forcedView || isOwner(can)
  const manage = !viewOnly && can('FLOOR_MANAGE')
  const assign = !viewOnly && can('TABLE_ASSIGN')
  const layout = !viewOnly && can('FLOOR_LAYOUT')
  const seeOrders = can('ORDER_VIEW')
  const [areas, setAreas] = useState<AreaResponse[]>([])
  const [tables, setTables] = useState<TableView[]>([])
  const [walkInGuests, setWalkInGuests] = useState('')
  const [orders, setOrders] = useState<OrderResponse[]>([])
  const [waiters, setWaiters] = useState<Waiter[]>([])
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<number | null>(null)
  const [editLayout, setEditLayout] = useState(false)

  const load = useCallback(async () => {
    if (!branchId) return
    try {
      const [a, t, o] = await Promise.all([
        get<AreaResponse[]>(`/branches/${branchId}/areas`),
        get<TableView[]>(`/branches/${branchId}/tables`),
        seeOrders ? get<OrderResponse[]>(`/orders/branch/${branchId}`) : Promise.resolve([] as OrderResponse[]),
      ])
      setAreas(a); setTables(t); setOrders(o); setError('')
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Không tải được sơ đồ bàn') }
  }, [branchId, seeOrders])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (!branchId || !assign) return
    get<Waiter[]>(`/branches/${branchId}/waiters`).then(setWaiters).catch(() => setWaiters([]))
  }, [branchId, assign])
  useLiveBranch(branchId, () => { void load() })

  const orderOf = useMemo(() => {
    const map = new Map<number, OrderResponse[]>()
    orders.filter((o) => o.tableId).forEach((o) => map.set(o.tableId!, [...(map.get(o.tableId!) ?? []), o]))
    return map
  }, [orders])
  const counts = STATUS_ORDER.map((s) => [s, tables.filter((t) => t.status === s).length] as const)
  const heldNow = tables.filter((t) => t.reservedNow && t.status === 'AVAILABLE').length
  const table = tables.find((t) => t.id === selected)

  async function act(label: string, call: () => Promise<unknown>) {
    try { await call(); toast(label); await load() }
    catch (e) { toast(e instanceof ApiError ? e.message : 'Không thực hiện được', true) }
  }

  if (!branchId) return <div className="ap-page"><div className="ap-empty">Chọn chi nhánh để xem sơ đồ bàn.</div></div>

  return <div className="ap-page ad-floor">
    {!forBranch && <PageHeading kicker="SAVORIS · VẬN HÀNH" title="Sơ đồ bàn" viewOnly={viewOnly}
      subtitle={manage ? 'Bấm một bàn để nhận khách, giữ bàn, chuyển/gộp bàn và phân công phục vụ.' : 'Trạng thái bàn trực tiếp.'}
      actions={layout ? <button className="ap-secondary" onClick={() => setEditLayout((v) => !v)}><LayoutGrid size={15} /> {editLayout ? 'Xong bố cục' : 'Sửa bố cục'}</button> : undefined} />}
    {error && <ErrorNotice message={error} onRetry={() => void load()} />}
    <div className="ad-legend" aria-label="Chú thích trạng thái">{counts.map(([s, n]) => <span key={s} className={`ad-dot is-${s.toLowerCase()}`}>{TABLE_STATUS_LABEL[s]} <b>{n}</b></span>)}<span className="ad-dot is-reserved">Đang giữ cho lịch đặt <b>{heldNow}</b></span></div>

    {areas.map((area) => {
      const inArea = tables.filter((t) => t.areaId === area.id)
      return <section key={area.id} className="ad-area" aria-label={area.name}>
        <h2>{area.name}</h2>
        <div className="ad-tables">
          {inArea.map((t) => {
            const bills = orderOf.get(t.id!) ?? []
            const total = bills.reduce((s, o) => s + (o.totalAmount ?? 0), 0)
            const pending = bills.some((o) => (o.pendingApprovals?.length ?? 0) > 0)
            const held = t.reservedNow && t.status === 'AVAILABLE'
            return <button key={t.id} className={`ad-table is-${held ? 'reserved' : (t.status ?? 'AVAILABLE').toLowerCase()}${selected === t.id ? ' is-selected' : ''}`}
              onClick={() => setSelected(t.id!)} aria-label={`Bàn ${t.name}, ${TABLE_STATUS_LABEL[t.status ?? 'AVAILABLE']}`}>
              <strong>{t.name}</strong>
              <span>{held ? 'Đang giữ cho lịch đặt' : TABLE_STATUS_LABEL[t.status ?? 'AVAILABLE']}</span>
              {t.upcomingReservationAt && <small className="ad-table-bill">Đặt {t.upcomingReservationAt.slice(11, 16)} · {t.upcomingReservationName} ({t.upcomingReservationGuests})</small>}
              <small>{t.assignedWaiterName ?? 'Chưa phân công'} · {t.capacity} chỗ</small>
              {bills.length > 0 && <small className="ad-table-bill">{bills.length} hóa đơn{can('PRICE_VIEW') ? ` · ${vnd(total)}` : ''}</small>}
              {pending && <i className="ad-flag">Chờ duyệt</i>}
            </button>
          })}
          {editLayout && <AddTable areaId={area.id!} onAdded={load} />}
          {inArea.length === 0 && !editLayout && <p className="ad-muted">Chưa có bàn.</p>}
        </div>
      </section>
    })}
    {editLayout && <AddArea branchId={branchId} onAdded={load} />}
    {areas.length === 0 && !editLayout && <div className="ap-empty">Chưa có sơ đồ bàn{layout ? ': bấm "Sửa bố cục" để thêm khu vực và bàn.' : '.'}</div>}

    {table && <aside className="ad-drawer" aria-label={`Bàn ${table.name}`}>
      <header><h2>Bàn {table.name}</h2><button aria-label="Đóng" onClick={() => setSelected(null)}><X size={18} /></button></header>
      <p><span className={`ad-dot is-${(table.status ?? 'AVAILABLE').toLowerCase()}`}>{TABLE_STATUS_LABEL[table.status ?? 'AVAILABLE']}</span> · {table.capacity} chỗ</p>
      <p>Phục vụ: <b>{table.assignedWaiterName ?? 'Chưa phân công'}</b></p>
      {table.upcomingReservationAt && <p className="ad-hint">Giữ cho lịch đặt {table.upcomingReservationAt.slice(11, 16)} · {table.upcomingReservationName} · {table.upcomingReservationGuests} khách. Xếp khách của lịch đặt ở trang Đặt bàn.</p>}
      {assign && <label className="ad-field">Phân công phục vụ
        <select value={table.assignedWaiterId ?? ''} onChange={(e) => void act('Đã phân công bàn', () => put(`/tables/${table.id}/assignee`, { staffId: e.target.value ? Number(e.target.value) : null }))}>
          <option value="">— Không ai —</option>
          {waiters.map((w) => <option key={w.id} value={w.id}>{w.fullName}</option>)}
        </select>
      </label>}

      {(orderOf.get(table.id!) ?? []).map((o) => <div key={o.id} className="ad-bill">
        <div><strong>{o.code}</strong><span>mở {clock(o.createdAt)}{o.billRequestedAt ? ' · đã yêu cầu thanh toán' : ''}</span></div>
        <ul>{(o.items ?? []).filter((i) => i.status !== 'CANCELLED').map((i) => <li key={i.id}>{i.quantity} × {i.itemName}</li>)}</ul>
        {can('PRICE_VIEW') && <b>{vnd(o.totalAmount)}</b>}
        {manage && <BillMoves order={o} tables={tables} orders={orders} onMove={(label, call) => act(label, call)} />}
      </div>)}

      {manage && <div className="ad-actions">
        {(table.status === 'AVAILABLE' || table.status === 'CLEANING') && !table.activeSessionId && !table.reservedNow && <label className="ad-field">Nhận khách vãng lai
          <span><input type="number" min={1} max={table.capacity ?? 100} placeholder="Số khách" aria-label="Số khách vãng lai" value={walkInGuests} onChange={(e) => setWalkInGuests(e.target.value)} />
            <button onClick={() => void act('Đã xếp khách vãng lai', () => post(`/tables/${table.id}/dining-session`, { guestCount: walkInGuests ? Number(walkInGuests) : null })).then(() => setWalkInGuests(''))}>Xếp khách</button></span>
        </label>}
        {(table.status === 'CLEANING' || (table.status === 'OCCUPIED' && !(orderOf.get(table.id!)?.length))) &&
          <button className="ap-secondary" onClick={() => void act('Bàn đã trống', () => put(`/tables/${table.id}/status`, { status: 'AVAILABLE' }))}>Đánh dấu trống</button>}
        {table.status === 'OCCUPIED' && !(orderOf.get(table.id!)?.length) &&
          <button className="ap-secondary" onClick={() => void act('Bàn cần dọn', () => put(`/tables/${table.id}/status`, { status: 'CLEANING' }))}>Khách đã rời · cần dọn</button>}
        {(table.status === 'AVAILABLE' || table.status === 'CLEANING') && !table.activeSessionId &&
          <button className="ap-secondary" onClick={() => void act('Bàn chuyển sang bảo trì', () => put(`/tables/${table.id}/status`, { status: 'MAINTENANCE' }))}>Bảo trì</button>}
        {table.status === 'MAINTENANCE' &&
          <button onClick={() => void act('Bàn đã sẵn sàng', () => put(`/tables/${table.id}/status`, { status: 'AVAILABLE' }))}>Hết bảo trì</button>}
      </div>}
      {viewOnly && <p className="ad-muted">Chế độ xem: không có thao tác.</p>}
    </aside>}
  </div>
}

function BillMoves({ order, tables, orders, onMove }: { order: OrderResponse; tables: TableView[]; orders: OrderResponse[];
  onMove: (label: string, call: () => Promise<unknown>) => void }) {
  const [target, setTarget] = useState('')
  const [into, setInto] = useState('')
  const [splitting, setSplitting] = useState<number[]>([])
  // Dishes that can leave this bill for a new one (at least one must stay)
  const splittable = (order.items ?? []).filter((i) => i.status !== 'CANCELLED' && i.status !== 'VOID_REQUESTED')
  const free = tables.filter((t) => t.id !== order.tableId && t.status === 'AVAILABLE' && !t.activeSessionId)
  const others = orders.filter((o) => o.id !== order.id && o.tableId && o.status === 'OPEN')
  const tableName = (id?: number) => tables.find((t) => t.id === id)?.name ?? '?'
  return <div className="ad-moves">
    <label className="ad-field">Chuyển sang bàn
      <span><select value={target} onChange={(e) => setTarget(e.target.value)}><option value="">Chọn bàn trống</option>{free.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        <button disabled={!target} onClick={() => { onMove('Đã chuyển bàn', () => put(`/orders/${order.id}/move-table`, { tableId: Number(target) })); setTarget('') }}>Chuyển</button></span>
    </label>
    {splittable.length > 1 && <fieldset className="ad-field"><legend>Tách hóa đơn (khách trả riêng)</legend>
      {splittable.map((i) => <label key={i.id}><input type="checkbox" checked={splitting.includes(i.id!)}
        onChange={(e) => setSplitting((s) => e.target.checked ? [...s, i.id!] : s.filter((x) => x !== i.id))} /> {i.quantity} × {i.itemName}</label>)}
      <button disabled={splitting.length === 0 || splitting.length >= splittable.length}
        onClick={() => { onMove('Đã tách hóa đơn', () => post(`/orders/${order.id}/split`, { itemIds: splitting })); setSplitting([]) }}>Tách sang hóa đơn mới</button>
    </fieldset>}
    {others.length > 0 && <label className="ad-field">Gộp vào hóa đơn bàn
      <span><select value={into} onChange={(e) => setInto(e.target.value)}><option value="">Chọn bàn</option>{others.map((o) => <option key={o.id} value={o.id}>Bàn {tableName(o.tableId)} · {o.code}</option>)}</select>
        <button disabled={!into} onClick={() => { onMove('Đã gộp bàn', () => put(`/orders/${order.id}/merge`, { targetOrderId: Number(into) })); setInto('') }}>Gộp</button></span>
    </label>}
  </div>
}

function AddArea({ branchId, onAdded }: { branchId: number; onAdded: () => Promise<void> }) {
  const [name, setName] = useState('')
  const toast = useToast()
  return <form className="ad-inline-form" onSubmit={async (e) => {
    e.preventDefault()
    try { await post(`/branches/${branchId}/areas`, { name }); setName(''); await onAdded() }
    catch (err) { toast(err instanceof ApiError ? err.message : 'Không thêm được khu vực', true) }
  }}><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên khu vực mới (Tầng 1, Sân vườn…)" required /><button><Plus size={14} /> Thêm khu vực</button></form>
}

function AddTable({ areaId, onAdded }: { areaId: number; onAdded: () => Promise<void> }) {
  const [name, setName] = useState('')
  const [capacity, setCapacity] = useState('4')
  const toast = useToast()
  return <form className="ad-table ad-table-new" onSubmit={async (e) => {
    e.preventDefault()
    try { await post(`/areas/${areaId}/tables`, { name, capacity: Number(capacity) }); setName(''); await onAdded() }
    catch (err) { toast(err instanceof ApiError ? err.message : 'Không thêm được bàn', true) }
  }}><input aria-label="Tên bàn" value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên bàn" required />
    <input aria-label="Số chỗ" type="number" min={1} max={100} value={capacity} onChange={(e) => setCapacity(e.target.value)} />
    <button><Plus size={14} /> Bàn</button></form>
}
