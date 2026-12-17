import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Ban, Bell, BellOff, Check, Flame, Martini, UtensilsCrossed } from 'lucide-react'
import { ApiError, get, put, subscribeEvents } from '../api/client'
import type { BranchLoadResponse, BranchMenuItemResponse, KitchenTicketResponse } from '../api/types'
import { useAuth } from '../auth'
import { useToast } from '../components/Toast'
import { ViewOnlyBadge, clock } from './shared'
import { waitDuration } from '../lib/format'
import { promptDialog } from '../components/ui/Dialog'

type Station = 'KITCHEN' | 'BAR'
type StationFilter = 'ALL' | Station
type IssueType = 'OUT_OF_STOCK' | 'DELAYED' | 'CANNOT_PREPARE' | 'OTHER'
interface Ticket extends KitchenTicketResponse {
  station?: Station; tableName?: string
  allergyNote?: string; issueType?: IssueType; issueNote?: string
  /** NORMAL, LATE (waiting past the branch limit) or ISSUE (a problem is reported) */
  priority?: 'NORMAL' | 'LATE' | 'ISSUE'
}

export const ISSUE_LABEL: Record<IssueType, string> = {
  OUT_OF_STOCK: 'Thiếu nguyên liệu', DELAYED: 'Sẽ chậm', CANNOT_PREPARE: 'Không làm được', OTHER: 'Vấn đề khác',
}

/**
 * Kitchen display. Kitchen & Bar staff see both stations by default and can switch between Tất cả / Bếp / Bar;
 * managers and owners watch any station in view mode.
 */
export function KitchenScreen({ branchId: forBranch, viewOnly: forcedView }: { branchId?: number; viewOnly?: boolean }) {
  const { branchId: own, branches, can } = useAuth()
  const toast = useToast()
  const branchId = forBranch ?? own
  const [station, setStation] = useState<StationFilter>('ALL')
  const works = !forcedView && can('KITCHEN_WORK')
  const soldOut = !forcedView && can('MENU_AVAILABILITY')
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [load, setLoad] = useState<BranchLoadResponse | null>(null)
  const [connected, setConnected] = useState(false)
  const [sound, setSound] = useState(true)
  const [busy, setBusy] = useState<number | null>(null)
  const [busyIssueId, setBusyIssueId] = useState<number | null>(null)
  const [busyMenuId, setBusyMenuId] = useState<number | null>(null)
  const [issueFor, setIssueFor] = useState<number | null>(null)
  const [showMenu, setShowMenu] = useState(false)
  const [menu, setMenu] = useState<BranchMenuItemResponse[]>([])
  const [menuSearch, setMenuSearch] = useState('')
  const [menuFilter, setMenuFilter] = useState<'ALL' | 'KITCHEN' | 'BAR' | 'OUT'>('ALL')
  const [now, setNow] = useState(() => Date.now())
  const known = useRef<Set<number> | null>(null)
  const soundRef = useRef(sound)
  useEffect(() => { soundRef.current = sound }, [sound])

  const refresh = useCallback(async () => {
    if (!branchId) return
    try {
      const [queue, l] = await Promise.all([
        get<Ticket[]>(`/kitchen/branches/${branchId}/queue${station === 'ALL' ? '' : `?station=${station}`}`),
        get<BranchLoadResponse>(`/kitchen/branches/${branchId}/load`),
      ])
      const ids = new Set(queue.map((t) => t.itemId!))
      if (known.current && queue.some((t) => !known.current!.has(t.itemId!) && t.status === 'PENDING') && works && soundRef.current) ring()
      known.current = ids
      setTickets(queue); setLoad(l)
    } catch (e) { toast(e instanceof ApiError ? e.message : 'Không tải được hàng đợi bếp', true) }
  }, [branchId, station, toast])

  const loadMenu = useCallback(async () => {
    if (!branchId) return
    try {
      const rows = await get<BranchMenuItemResponse[]>(`/branches/${branchId}/menu`)
      setMenu(Array.isArray(rows) ? rows : [])
    } catch {
      setMenu([])
    }
  }, [branchId])

  useEffect(() => { known.current = null; void refresh() }, [refresh])
  useEffect(() => {
    if (soldOut || showMenu) void loadMenu()
  }, [soldOut, showMenu, loadMenu])
  useEffect(() => {
    if (!branchId) return
    return subscribeEvents(`/kitchen/branches/${branchId}/events`, () => {
      void refresh()
      if (soldOut || showMenu) void loadMenu()
    }, setConnected)
  }, [branchId, refresh, soldOut, showMenu, loadMenu])
  useEffect(() => {
    if (connected) return
    const t = setInterval(() => {
      void refresh()
      if (soldOut || showMenu) void loadMenu()
    }, 15000)
    return () => clearInterval(t)
  }, [connected, refresh, soldOut, showMenu, loadMenu])
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t) }, [])

  async function step(t: Ticket) {
    if (!t.itemId || busy) return
    const next = t.status === 'PENDING' ? 'start' : 'ready'
    setBusy(t.itemId)
    try {
      await put(`/kitchen/items/${t.itemId}/${next}`)
      if (next === 'ready') {
        try {
          const ch = new BroadcastChannel('savoris-kitchen')
          ch.postMessage({
            type: 'DISH_READY',
            itemName: t.itemName,
            orderType: t.orderType,
            tableName: t.tableName,
            orderCode: t.orderCode,
            tableId: t.tableId,
          })
          ch.close()
        } catch { /* BroadcastChannel unavailable */ }
      }
      await refresh()
    } catch (e) { toast(e instanceof ApiError ? e.message : 'Không cập nhật được món', true); await refresh() }
    finally { setBusy(null) }
  }

  // The waiter sees the problem at once; out of stock also stops the dish being ordered again
  async function report(t: Ticket, type: IssueType) {
    if (!t.itemId || busyIssueId) return
    let note: string | null = null
    if (type === 'CANNOT_PREPARE' || type === 'OTHER') {
      note = await promptDialog({ title: `${ISSUE_LABEL[type]}: ${t.itemName}`, label: 'Ghi rõ để phục vụ báo khách', minLength: 3, confirmLabel: 'Báo phục vụ' })
      if (!note) return
    }
    setIssueFor(null)
    setBusyIssueId(t.itemId)
    try {
      await put(`/kitchen/items/${t.itemId}/issue`, { type, note })
      toast(`Đã báo: ${ISSUE_LABEL[type]}`)
      await refresh()
      if (type === 'OUT_OF_STOCK' && (soldOut || showMenu)) await loadMenu()
    }
    catch (e) { toast(e instanceof ApiError ? e.message : 'Không báo được sự cố', true) }
    finally { setBusyIssueId(null) }
  }

  async function resolve(t: Ticket) {
    if (!t.itemId || busyIssueId) return
    setBusyIssueId(t.itemId)
    try { await put(`/kitchen/items/${t.itemId}/issue/resolve`); await refresh() }
    catch (e) { toast(e instanceof ApiError ? e.message : 'Không cập nhật được', true) }
    finally { setBusyIssueId(null) }
  }

  async function toggle(item: BranchMenuItemResponse) {
    if (!item.menuItemId || busyMenuId || item.outOfStock) return
    setBusyMenuId(item.menuItemId)
    try {
      await put(`/branches/${branchId}/menu/${item.menuItemId}/availability`, { available: !item.available })
      toast(item.available ? `Đã báo hết ${item.name}` : `${item.name} bán lại`)
      await loadMenu()
    } catch (e) { toast(e instanceof ApiError ? e.message : 'Không cập nhật được món', true) }
    finally { setBusyMenuId(null) }
  }

  const groups = useMemo(() => {
    const map = new Map<number, Ticket[]>()
    tickets.filter((t) => t.status === 'PENDING' || t.status === 'COOKING' || t.status === 'VOID_REQUESTED')
      .forEach((t) => map.set(t.orderId!, [...(map.get(t.orderId!) ?? []), t]))
    return [...map.values()]
  }, [tickets])
  const ready = tickets.filter((t) => t.status === 'READY')
  const pendingCount = tickets.filter((t) => t.status === 'PENDING').length
  const cookingCount = tickets.filter((t) => t.status === 'COOKING').length
  const problems = tickets.filter((t) => t.priority === 'ISSUE')
  const outCount = useMemo(
    () => menu.filter((m) => m.available === false || m.outOfStock).length,
    [menu],
  )
  const filteredMenu = useMemo(() => {
    const q = menuSearch.trim().toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')
    return menu.filter((m) => {
      if (menuFilter === 'OUT' && m.available !== false && !m.outOfStock) return false
      if ((menuFilter === 'KITCHEN' || menuFilter === 'BAR') && (m.station ?? 'KITCHEN') !== menuFilter) return false
      if (!q) return true
      const normName = (m.name ?? '').toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')
      return normName.includes(q)
    })
  }, [menu, menuSearch, menuFilter])
  const where = (t: Ticket) => t.orderType === 'DINE_IN' ? `Bàn ${t.tableName ?? t.tableId}` : t.orderType === 'DELIVERY' ? `Giao · ${t.orderCode}` : `Mang về · ${t.orderCode}`
  const minutes = (iso?: string) => iso ? Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000)) : 0
  const branchName = branches.find((b) => b.id === branchId)?.name ?? ''

  if (!branchId) return <div className="ap-page"><div className="ap-empty">Chọn chi nhánh để xem màn hình bếp.</div></div>

  return <div className="ad-kds">
    <header className="ad-kds-head">
      <div>
        <h1>{station === 'BAR' ? <><Martini size={22} /> Bar</> : station === 'KITCHEN' ? <><UtensilsCrossed size={22} /> Bếp</> : <><UtensilsCrossed size={22} /> Bếp &amp; Bar</>} <span>{branchName}</span>{!works && !soldOut && <ViewOnlyBadge />}</h1>
        <p>{connected ? 'Đang đồng bộ trực tiếp' : 'Đang kết nối lại · tự làm mới'} · tải bếp {load?.loadPercent ?? 0}% · chờ nhận {pendingCount} · đang làm {cookingCount} · chờ mang {ready.length}</p>
      </div>
      <div className="ad-kds-tools">
        <div className="ad-seg" role="radiogroup" aria-label="Trạm">{([['ALL', 'Tất cả'], ['KITCHEN', 'Bếp'], ['BAR', 'Bar']] as const).map(([s, label]) =>
          <button key={s} role="radio" aria-checked={station === s} className={station === s ? 'is-on' : ''} onClick={() => setStation(s)}>{label}</button>)}</div>
        {works && <button className="ap-secondary" onClick={() => setSound((v) => !v)} aria-pressed={sound}>{sound ? <Bell size={15} /> : <BellOff size={15} />} Âm báo</button>}
        {soldOut && (
          <button className="ap-secondary" onClick={() => setShowMenu((v) => !v)}>
            <Ban size={15} /> {outCount > 0 ? `Báo hết món (${outCount})` : 'Báo hết món'}
          </button>
        )}
      </div>
    </header>

    {load?.status === 'OVERLOADED' && <div className="ad-kds-rush"><Flame size={16} /> Bếp quá tải: món mang về đang tạm dừng</div>}

    {showMenu && <section className="ad-kds-menu" aria-label="Báo hết món">
      <div className="ad-kds-menu-bar">
        <input
          type="search"
          aria-label="Tìm món báo hết"
          placeholder="Tìm món cần báo hết…"
          value={menuSearch}
          onChange={(e) => setMenuSearch(e.target.value)}
        />
        <div className="ad-seg" role="group" aria-label="Lọc món báo hết">
          {([['ALL', 'Tất cả'], ['KITCHEN', 'Bếp'], ['BAR', 'Bar'], ['OUT', 'Đang hết']] as const).map(([k, lbl]) => (
            <button key={k} type="button" className={menuFilter === k ? 'is-on' : ''} onClick={() => setMenuFilter(k)}>
              {k === 'OUT' && outCount > 0 ? `${lbl} (${outCount})` : lbl}
            </button>
          ))}
        </div>
      </div>
      <div className="ad-kds-menu-grid">
        {filteredMenu.map((m) => (
          <button
            key={m.menuItemId}
            className={!m.available || m.outOfStock ? 'is-out' : ''}
            disabled={busyMenuId === m.menuItemId || m.outOfStock}
            onClick={() => void toggle(m)}
          >
            <span>
              {m.name}
              {m.station && <em style={{ marginLeft: 6, fontSize: 10, fontStyle: 'normal', opacity: 0.75 }}>{m.station === 'BAR' ? 'Bar' : 'Bếp'}</em>}
            </span>
            <small>
              {m.outOfStock
                ? 'Hết tồn kho · cần nhập kho'
                : m.available
                  ? 'Đang bán · chạm để báo hết'
                  : 'Hết món · chạm để bán lại'}
            </small>
          </button>
        ))}
        {filteredMenu.length === 0 && <p className="ad-muted" style={{ margin: '6px 0' }}>Không có món phù hợp bộ lọc.</p>}
      </div>
    </section>}

    {problems.length > 0 && <section className="ad-kds-rush" aria-label="Có vấn đề">
      <AlertTriangle size={16} /> Có vấn đề ({problems.length}): {problems.map((t) => <span key={t.itemId}> {t.quantity} × {t.itemName} · {where(t)} · {ISSUE_LABEL[t.issueType!]}{t.issueNote ? ` (${t.issueNote})` : ''}
        {works && <button className="ap-text-button" disabled={busyIssueId === t.itemId} onClick={() => void resolve(t)}>Đã xử lý</button>}</span>)}
    </section>}

    <div className="ad-kds-board">
      {groups.length === 0 && <p className="ad-kds-empty">Không có phiếu chờ làm</p>}
      {groups.map((items) => {
        const first = items[0]
        const isTakeaway = first.orderType === 'TAKEAWAY'
        return <article key={first.orderId} className={`ad-ticket${isTakeaway ? ' is-takeaway' : ''}`}>
          <header>
            <strong>
              {isTakeaway && <span className="ap-status pending" style={{ marginRight: 6 }}>MANG VỀ</span>}
              {where(first)}
            </strong>
            <time>
              {first.pickupAt ? `Hẹn lấy ${clock(first.pickupAt)} · ` : ''}
              {clock(first.orderedAt)} · {waitDuration(minutes(first.orderedAt))}
            </time>
          </header>
          <ul>{items.map((t) => <li key={t.itemId} className={`is-${t.status?.toLowerCase()}${t.priority === 'LATE' ? ' is-late' : ''}${t.priority === 'ISSUE' ? ' is-issue' : ''}`}>
            <div className="ad-ticket-dish"><b>{t.quantity} ×</b> {t.itemName}
              {station === 'ALL' && t.station && <span className="ap-status" style={{ marginLeft: 6, fontSize: 11 }}>{t.station === 'BAR' ? 'Bar' : 'Bếp'}</span>}
              {t.priority === 'LATE' && <em className="ad-void">Trễ</em>}
              {t.allergyNote && <em className="ad-void" role="note">⚠ Dị ứng: {t.allergyNote}</em>}
              {t.note && <em>{t.note}</em>}
              {t.issueType && <em className="ad-void">{ISSUE_LABEL[t.issueType]}{t.issueNote ? `: ${t.issueNote}` : ''}</em>}
              {works && t.status !== 'VOID_REQUESTED' && !t.issueType && (issueFor === t.itemId
                ? <span className="ad-row">{(Object.keys(ISSUE_LABEL) as IssueType[]).map((k) => <button key={k} className="ap-text-button" onClick={() => void report(t, k)}>{ISSUE_LABEL[k]}</button>)}<button className="ap-text-button" onClick={() => setIssueFor(null)}>Đóng</button></span>
                : <button className="ap-text-button" aria-label={`Báo sự cố ${t.itemName}`} onClick={() => setIssueFor(t.itemId!)}><AlertTriangle size={14} /> Báo sự cố</button>)}
              {t.status === 'VOID_REQUESTED' && <em className="ad-void">Chờ quản lý duyệt hủy: {t.voidReason}</em>}
            </div>
            {works && t.status !== 'VOID_REQUESTED'
              ? <button className={t.status === 'PENDING' ? 'ad-take' : 'ad-done'} disabled={busy === t.itemId} onClick={() => void step(t)}>
                {t.status === 'PENDING' ? 'Nhận' : <><Check size={16} /> Xong</>}
              </button>
              : <span className="ad-ticket-state">{t.status === 'PENDING' ? 'Chờ nhận' : t.status === 'COOKING' ? 'Đang làm' : ''}</span>}
          </li>)}</ul>
        </article>
      })}
    </div>

    {ready.length > 0 && <section className="ad-kds-ready" aria-label="Đã xong, chờ mang ra">
      <h2>Đã xong · chờ phục vụ mang ra ({ready.length})</h2>
      <div>{ready.map((t) => <span key={t.itemId}>{t.quantity} × {t.itemName} · {where(t)}</span>)}</div>
    </section>}
  </div>
}

// A short two-tone chime, generated so no audio file is needed
function ring() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new Ctx()
    ;[880, 1320].forEach((freq, i) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.frequency.value = freq
      o.connect(g); g.connect(ctx.destination)
      const t = ctx.currentTime + i * 0.18
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3)
      o.start(t); o.stop(t + 0.32)
    })
    setTimeout(() => void ctx.close(), 1000)
  } catch { /* no audio on this device */ }
}
