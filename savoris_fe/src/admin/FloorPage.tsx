import { useCallback, useEffect, useMemo, useState } from 'react'
import { LayoutGrid, Pencil, Plus, Trash2, X } from 'lucide-react'
import { ApiError, del, get, post, put } from '../api/client'
import type { AreaResponse, OrderResponse } from '../api/types'
import type { TableView } from '../api/admin-types'
import { useAuth } from '../auth'
import { ErrorNotice } from '../components/Feedback'
import { useToast } from '../components/Toast'
import { confirmDialog, promptDialog } from '../components/ui/Dialog'
import { TABLE_STATUS_LABEL, isOwner } from '../lib/access'
import { readIntInput } from '../lib/number-input'
import { PageHeading, clock, useLiveBranch, vnd } from './shared'

// Physical states; "reserved" is shown from the bookings assigned to a table and their times
const STATUS_ORDER = ['AVAILABLE', 'OCCUPIED', 'AWAITING_PAYMENT', 'CLEANING', 'MAINTENANCE'] as const

/**
 * The floor of one branch: tables by area and coloured by state.
 * Host and manager seat guests, hold, clear, move and merge tables;
 * the owner only looks (through the branch page, in view mode).
 */
export function FloorPage({ branchId: forBranch, viewOnly: forcedView }: { branchId?: number; viewOnly?: boolean }) {
  const auth = useAuth()
  const toast = useToast()
  const branchId = forBranch ?? auth.branchId
  const can = auth.can
  const viewOnly = forcedView || isOwner(can)
  const manage = !viewOnly && can('FLOOR_MANAGE')
  const layout = !viewOnly && can('FLOOR_LAYOUT')
  const seeOrders = can('ORDER_VIEW')
  const [areas, setAreas] = useState<AreaResponse[]>([])
  const [tables, setTables] = useState<TableView[]>([])
  const [orders, setOrders] = useState<OrderResponse[]>([])
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<number | null>(null)
  const [editLayout, setEditLayout] = useState(false)
  const [editingTable, setEditingTable] = useState(false)
  const [editTableName, setEditTableName] = useState('')
  const [editTableCap, setEditTableCap] = useState('4')
  const [editTableAreaId, setEditTableAreaId] = useState<number | ''>('')

  useEffect(() => {
    setSelected(null)
    setEditLayout(false)
  }, [branchId])

  useEffect(() => {
    setEditingTable(false)
  }, [selected])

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
    try { await call(); toast(label); await load(); return true }
    catch (e) { toast(e instanceof ApiError ? e.message : 'Không thực hiện được', true); return false }
  }

  async function renameArea(area: AreaResponse) {
    const next = await promptDialog({
      title: `Đổi tên khu vực "${area.name}"`,
      label: 'Tên khu vực mới',
      confirmLabel: 'Lưu tên',
      minLength: 1,
    })
    const trimmed = next?.trim()
    if (!trimmed || trimmed === area.name) return
    await act(`Đã đổi tên khu vực thành "${trimmed}"`, () => put(`/areas/${area.id}`, { name: trimmed }))
  }

  async function removeArea(area: AreaResponse) {
    const ok = await confirmDialog({
      title: `Xóa khu vực "${area.name}"?`,
      message: 'Chỉ xóa được khi khu vực không còn bàn nào.',
      confirmLabel: 'Xóa khu',
      danger: true,
    })
    if (!ok) return
    await act(`Đã xóa khu vực "${area.name}"`, () => del(`/areas/${area.id}`))
  }

  async function removeTable(t: TableView) {
    const ok = await confirmDialog({
      title: `Xóa bàn "${t.name}"?`,
      message: 'Chỉ xóa được bàn chưa từng có đơn hàng và đang không phục vụ.',
      confirmLabel: 'Xóa bàn',
      danger: true,
    })
    if (!ok) return
    const done = await act(`Đã xóa bàn "${t.name}"`, () => del(`/tables/${t.id}`))
    if (done) setSelected(null)
  }

  if (!branchId) return <div className="ap-page"><div className="ap-empty">Chọn chi nhánh để xem sơ đồ bàn.</div></div>

  return <div className="ap-page ad-floor">
    {!forBranch && <PageHeading kicker="SAVORIS · VẬN HÀNH" title="Sơ đồ bàn" viewOnly={viewOnly}
      subtitle={editLayout && layout
        ? 'Chế độ sửa bố cục: thêm/đổi tên/xóa khu vực, thêm bàn hoặc bấm vào từng bàn để sửa tên, số chỗ, đổi khu vực và xóa bàn.'
        : manage ? 'Bấm một bàn để nhận khách, giữ bàn và chuyển/gộp bàn.' : 'Trạng thái bàn trực tiếp.'}
      actions={layout ? <button type="button" className="ap-secondary" onClick={() => setEditLayout((v) => !v)}><LayoutGrid size={15} /> {editLayout ? 'Xong bố cục' : 'Sửa bố cục'}</button> : undefined} />}
    {error && <ErrorNotice message={error} onRetry={() => void load()} />}
    <div className="ad-legend" aria-label="Chú thích trạng thái">{counts.map(([s, n]) => <span key={s} className={`ad-dot is-${s.toLowerCase()}`}>{TABLE_STATUS_LABEL[s]} <b>{n}</b></span>)}<span className="ad-dot is-reserved">Đang giữ cho lịch đặt <b>{heldNow}</b></span></div>

    {areas.map((area) => {
      const inArea = tables.filter((t) => t.areaId === area.id)
      return <section key={area.id} className="ad-area" aria-label={area.name}>
        <div className="ad-area-head">
          <h2>{area.name}</h2>
          {editLayout && layout && (
            <div className="ad-area-actions">
              <button type="button" className="ap-secondary" onClick={() => void renameArea(area)}>
                <Pencil size={12} /> Đổi tên
              </button>
              <button type="button" className="ap-secondary" onClick={() => void removeArea(area)}>
                <Trash2 size={12} /> Xóa khu
              </button>
            </div>
          )}
        </div>
        <div className="ad-tables">
          {inArea.map((t) => {
            const bills = orderOf.get(t.id!) ?? []
            const total = bills.reduce((s, o) => s + (o.totalAmount ?? 0), 0)
            const pending = bills.some((o) => (o.pendingApprovals?.length ?? 0) > 0)
            const held = t.reservedNow && t.status === 'AVAILABLE'
            return <button key={t.id} type="button" className={`ad-table is-${held ? 'reserved' : (t.status ?? 'AVAILABLE').toLowerCase()}${selected === t.id ? ' is-selected' : ''}`}
              onClick={() => setSelected(t.id!)} aria-label={`Bàn ${t.name}, ${TABLE_STATUS_LABEL[t.status ?? 'AVAILABLE']}`}>
              <strong>{t.name}</strong>
              <span>{held ? 'Đang giữ cho lịch đặt' : TABLE_STATUS_LABEL[t.status ?? 'AVAILABLE']}</span>
              {t.upcomingReservationAt && <small className="ad-table-bill">Đặt {t.upcomingReservationAt.slice(11, 16)} · {t.upcomingReservationName} ({t.upcomingReservationGuests})</small>}
              <small>{t.capacity} chỗ</small>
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
      <header><h2>Bàn {table.name}</h2><button type="button" aria-label="Đóng" onClick={() => setSelected(null)}><X size={18} /></button></header>
      <p>
        <span className={`ad-dot is-${table.reservedNow && table.status === 'AVAILABLE' ? 'reserved' : (table.status ?? 'AVAILABLE').toLowerCase()}`}>
          {table.reservedNow && table.status === 'AVAILABLE' ? 'Đang giữ cho lịch đặt' : TABLE_STATUS_LABEL[table.status ?? 'AVAILABLE']}
        </span> · {table.capacity} chỗ
      </p>
      {table.upcomingReservationAt && <p className="ad-hint">Giữ cho lịch đặt {table.upcomingReservationAt.slice(11, 16)} · {table.upcomingReservationName} · {table.upcomingReservationGuests} khách. Xếp khách của lịch đặt ở trang Đặt bàn.</p>}

      {(orderOf.get(table.id!) ?? []).map((o) => <div key={o.id} className="ad-bill">
        <div><strong>{o.code}</strong><span>mở {clock(o.createdAt)}</span></div>
        <ul>{(o.items ?? []).filter((i) => i.status !== 'CANCELLED').map((i) => <li key={i.id}>{i.quantity} × {i.itemName}</li>)}</ul>
        {can('PRICE_VIEW') && <b>{vnd(o.totalAmount)}</b>}
        {manage && <BillMoves order={o} tables={tables} orders={orders} onMove={(label, call) => act(label, call)} />}
      </div>)}

      {manage && <div className="ad-actions">
        {table.status === 'AVAILABLE' && !table.activeSessionId && !table.reservedNow && (
          <button type="button" onClick={() => void act('Đã nhận khách', () => post(`/tables/${table.id}/dining-session`, { guestCount: null }))}>
            Nhận khách
          </button>
        )}
        {table.status === 'CLEANING' && !table.activeSessionId && (
          <button type="button" onClick={() => void act('Bàn đã trống', () => put(`/tables/${table.id}/status`, { status: 'AVAILABLE' }))}>
            Đã dọn (Trống)
          </button>
        )}
        {table.status === 'OCCUPIED' && !(orderOf.get(table.id!)?.length) && (
          <>
            <button type="button" className="ap-secondary" onClick={() => void act('Bàn cần dọn', () => put(`/tables/${table.id}/status`, { status: 'CLEANING' }))}>
              Khách đã rời · cần dọn
            </button>
            <button type="button" className="ap-secondary" onClick={() => void act('Bàn đã trống', () => put(`/tables/${table.id}/status`, { status: 'AVAILABLE' }))}>
              Đánh dấu trống
            </button>
          </>
        )}
        {(table.status === 'AVAILABLE' || table.status === 'CLEANING') && !table.activeSessionId && !table.reservedNow && (
          <button type="button" className="ap-secondary" onClick={() => void act('Bàn chuyển sang bảo trì', () => put(`/tables/${table.id}/status`, { status: 'MAINTENANCE' }))}>
            Bảo trì
          </button>
        )}
        {table.status === 'MAINTENANCE' && (
          <button type="button" onClick={() => void act('Bàn đã sẵn sàng', () => put(`/tables/${table.id}/status`, { status: 'AVAILABLE' }))}>
            Hết bảo trì
          </button>
        )}
      </div>}

      {layout && (
        <div className="ad-actions" style={{ borderTop: '1px solid #E2E8F0', paddingTop: 12 }}>
          {!editingTable ? (
            <>
              <button
                type="button"
                className="ap-secondary"
                onClick={() => {
                  setEditTableName(table.name ?? '')
                  setEditTableCap(String(table.capacity ?? 4))
                  setEditTableAreaId(table.areaId ?? '')
                  setEditingTable(true)
                }}
              >
                <Pencil size={13} /> Sửa bàn
              </button>
              <button type="button" className="ap-secondary" onClick={() => void removeTable(table)}>
                <Trash2 size={13} /> Xóa bàn
              </button>
            </>
          ) : (
            <form
              style={{ display: 'grid', gap: 8, width: '100%' }}
              onSubmit={async (e) => {
                e.preventDefault()
                const trimmed = editTableName.trim()
                const cap = Number(editTableCap)
                if (!trimmed) { toast('Vui lòng nhập tên bàn', true); return }
                if (!Number.isInteger(cap) || cap < 1 || cap > 100) { toast('Số chỗ phải từ 1 đến 100', true); return }
                const ok = await act(`Đã cập nhật bàn "${trimmed}"`, () =>
                  put(`/tables/${table.id}`, {
                    name: trimmed,
                    capacity: cap,
                    ...(editTableAreaId !== '' && Number(editTableAreaId) !== table.areaId ? { areaId: Number(editTableAreaId) } : {}),
                  }),
                )
                if (ok) setEditingTable(false)
              }}
            >
              <label className="ad-field">Tên bàn
                <input value={editTableName} onChange={(e) => setEditTableName(e.target.value)} required />
              </label>
              <label className="ad-field">Số chỗ
                <input type="number" min={1} max={100} value={editTableCap} onChange={(e) => setEditTableCap(readIntInput(e, { max: 100 }))} required />
              </label>
              {areas.length > 1 && (
                <label className="ad-field">Khu vực
                  <select
                    aria-label="Khu vực"
                    value={editTableAreaId}
                    onChange={(e) => setEditTableAreaId(e.target.value ? Number(e.target.value) : '')}
                  >
                    {areas.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </label>
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="submit">Lưu</button>
                <button type="button" className="ap-secondary" onClick={() => setEditingTable(false)}>Hủy</button>
              </div>
            </form>
          )}
        </div>
      )}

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
  const free = tables.filter((t) => t.id !== order.tableId && (t.status === 'AVAILABLE' || t.status === 'CLEANING') && !t.activeSessionId && !t.reservedNow)
  const others = orders.filter((o) => o.id !== order.id && o.tableId && o.status === 'OPEN' && !o.paid)
  const tableName = (id?: number) => tables.find((t) => t.id === id)?.name ?? '?'
  return <div className="ad-moves">
    <label className="ad-field">Chuyển sang bàn
      <span><select value={target} onChange={(e) => setTarget(e.target.value)}><option value="">Chọn bàn trống</option>{free.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        <button type="button" disabled={!target} onClick={() => { onMove('Đã chuyển bàn', () => put(`/orders/${order.id}/move-table`, { tableId: Number(target) })); setTarget('') }}>Chuyển</button></span>
    </label>
    {!order.paid && splittable.length > 1 && <fieldset className="ad-field"><legend>Tách hóa đơn (khách trả riêng)</legend>
      {splittable.map((i) => <label key={i.id}><input type="checkbox" checked={splitting.includes(i.id!)}
        onChange={(e) => setSplitting((s) => e.target.checked ? [...s, i.id!] : s.filter((x) => x !== i.id))} /> {i.quantity} × {i.itemName}</label>)}
      <button type="button" disabled={splitting.length === 0 || splitting.length >= splittable.length}
        onClick={() => { onMove('Đã tách hóa đơn', () => post(`/orders/${order.id}/split`, { itemIds: splitting })); setSplitting([]) }}>Tách sang hóa đơn mới</button>
    </fieldset>}
    {!order.paid && others.length > 0 && <label className="ad-field">Gộp vào hóa đơn bàn
      <span><select value={into} onChange={(e) => setInto(e.target.value)}><option value="">Chọn bàn</option>{others.map((o) => <option key={o.id} value={o.id}>Bàn {tableName(o.tableId)} · {o.code}</option>)}</select>
        <button type="button" disabled={!into} onClick={() => { onMove('Đã gộp bàn', () => put(`/orders/${order.id}/merge`, { targetOrderId: Number(into) })); setInto('') }}>Gộp</button></span>
    </label>}
  </div>
}

function AddArea({ branchId, onAdded }: { branchId: number; onAdded: () => Promise<void> }) {
  const [name, setName] = useState('')
  const toast = useToast()
  return <form className="ad-inline-form" onSubmit={async (e) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) { toast('Vui lòng nhập tên khu vực', true); return }
    try {
      await post(`/branches/${branchId}/areas`, { name: trimmed })
      setName('')
      toast(`Đã thêm khu vực "${trimmed}"`)
      await onAdded()
    } catch (err) { toast(err instanceof ApiError ? err.message : 'Không thêm được khu vực', true) }
  }}><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên khu vực mới (Tầng 1, Sân vườn…)" required /><button type="submit"><Plus size={14} /> Thêm khu vực</button></form>
}

function AddTable({ areaId, onAdded }: { areaId: number; onAdded: () => Promise<void> }) {
  const [name, setName] = useState('')
  const [capacity, setCapacity] = useState('4')
  const toast = useToast()
  return <form className="ad-table ad-table-new" onSubmit={async (e) => {
    e.preventDefault()
    const trimmed = name.trim()
    const cap = Number(capacity)
    if (!trimmed) { toast('Vui lòng nhập tên bàn', true); return }
    if (!Number.isInteger(cap) || cap < 1 || cap > 100) { toast('Số chỗ phải từ 1 đến 100', true); return }
    try {
      await post(`/areas/${areaId}/tables`, { name: trimmed, capacity: cap })
      setName('')
      setCapacity('4')
      toast(`Đã thêm bàn "${trimmed}"`)
      await onAdded()
    } catch (err) { toast(err instanceof ApiError ? err.message : 'Không thêm được bàn', true) }
  }}><input aria-label="Tên bàn" value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên bàn" required />
    <input aria-label="Số chỗ" type="number" min={1} max={100} value={capacity} onChange={(e) => setCapacity(readIntInput(e, { max: 100 }))} />
    <button type="submit"><Plus size={14} /> Bàn</button></form>
}
