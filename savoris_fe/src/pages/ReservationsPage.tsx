import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { BellRing, CalendarDays, Check, History, Plus, X } from 'lucide-react'
import { ApiError, get, patch, post, put, subscribeEvents } from '../api/client'
import type { ReservationHistoryLine, ReservationView, TableView, WaitlistEntryResponse } from '../api/admin-types'
import { useAuth } from '../auth'
import { ErrorNotice } from '../components/Feedback'
import { RESERVATION_STATUS_LABEL, isOwner } from '../lib/access'
import { PageHeading } from '../admin/shared'
import { VN_PHONE_ERROR, isValidVnPhone, normalizeVnPhone } from '../lib/phone'
import { readIntInput } from '../lib/number-input'

const day = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
const nowLocalMinute = () => {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
const STATUS_FILTERS = ['', 'PENDING', 'CONFIRMED', 'CHECKED_IN', 'SEATED', 'COMPLETED', 'CANCELLED', 'REJECTED', 'NO_SHOW', 'EXPIRED']
const label = (value?: string) => (value ? RESERVATION_STATUS_LABEL[value] ?? value : 'Tất cả trạng thái')
const statusTone = (value?: string) => value === 'CONFIRMED' || value === 'SEATED' || value === 'CHECKED_IN' ? ' active' : value === 'PENDING' ? ' pending' : ''
const time = (value?: string) => value?.slice(11, 16) ?? '—'
// How long a booking that just came in stays highlighted
const NEW_ROW_MS = 8000
// While the live stream is down, the list is still refreshed this often
const FALLBACK_POLL_MS = 20000

type Dialog =
  | { kind: 'reject' | 'cancel'; row: ReservationView }
  | { kind: 'seat' | 'table'; row: ReservationView }
  | { kind: 'history'; row: ReservationView; lines?: ReservationHistoryLine[] }
  | { kind: 'create' }

/** What the host may do with a booking now (the server checks the same rules) */
export function actionsFor(row: ReservationView, today: string, now = Date.now()) {
  const s = row.status
  const onDay = row.reservationDate?.slice(0, 10) === today
  const started = row.reservationDate ? Date.parse(row.reservationDate) <= now : false
  return {
    confirm: s === 'PENDING',
    reject: s === 'PENDING',
    checkIn: (s === 'PENDING' || s === 'CONFIRMED') && onDay,
    seat: (s === 'PENDING' || s === 'CONFIRMED' || s === 'CHECKED_IN') && onDay,
    table: s === 'PENDING' || s === 'CONFIRMED' || s === 'CHECKED_IN',
    noShow: (s === 'PENDING' || s === 'CONFIRMED') && started,
    cancel: s === 'PENDING' || s === 'CONFIRMED' || s === 'CHECKED_IN',
  }
}

export function ReservationsPage() {
  const { session, branches, chainWide, can, branchId: headerBranchId } = useAuth()
  const viewOnly = isOwner(can)
  const manage = !viewOnly && can('RESERVATION_MANAGE')
  const scopedBranch = session?.staff.branchId ?? undefined
  const branchId = chainWide ? headerBranchId : scopedBranch
  const [date, setDate] = useState(day)
  const [status, setStatus] = useState('')
  const [rows, setRows] = useState<ReservationView[]>([])
  const [pendingAll, setPendingAll] = useState<ReservationView[]>([])
  const [tables, setTables] = useState<TableView[]>([])
  const [waitlist, setWaitlist] = useState<WaitlistEntryResponse[]>([])
  const [wlName, setWlName] = useState('')
  const [wlPhone, setWlPhone] = useState('')
  const [wlGuests, setWlGuests] = useState('2')
  const [wlNote, setWlNote] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [wlBusy, setWlBusy] = useState(false)
  const [live, setLive] = useState(false)
  const [fresh, setFresh] = useState<Set<number>>(() => new Set())
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const known = useRef<Set<number> | null>(null)
  const branchesRef = useRef(branches)
  branchesRef.current = branches
  const branchIdsKey = branches.map((b) => b.id).join(',')
  const today = day()

  // The owner starts on the whole chain; a branch account only ever sees its own branch
  const wholeChain = chainWide && !branchId
  const branchLabel = (id?: number) => { const b = branches.find((x) => x.id === id); return b ? `${b.code} · ${b.name}` : id ? `CN #${id}` : '—' }
  const tableName = (id?: number) => tables.find((t) => t.id === id)?.name

  // silent: a live update swaps the rows in place, without the loading state
  const reload = useCallback(async (silent = false) => {
    if (!branchId && !chainWide) { setRows([]); return }
    if (!silent) setLoading(true)
    setError('')
    try {
      const query = new URLSearchParams({ date })
      if (status) query.set('status', status)
      const pendingPromise: Promise<ReservationView[]> = branchId
        ? get<ReservationView[]>(`/reservations/branch/${branchId}?status=PENDING`).catch(() => [])
        : chainWide && branchesRef.current.length > 0
          ? Promise.all(branchesRef.current.map((b) => get<ReservationView[]>(`/reservations/branch/${b.id}?status=PENDING`).catch(() => [] as ReservationView[])))
              .then((lists) => lists.flat())
          : Promise.resolve([])
      const [next, allPending] = await Promise.all([
        get<ReservationView[]>(branchId ? `/reservations/branch/${branchId}?${query}` : `/reservations?${query}`),
        pendingPromise,
      ])
      const ids = next.map((r) => r.id).filter((id): id is number => id != null)
      if (silent && known.current) {
        const added = ids.filter((id) => !known.current!.has(id))
        if (added.length) {
          setFresh((current) => new Set([...current, ...added]))
          setTimeout(() => setFresh((current) => { const left = new Set(current); added.forEach((id) => left.delete(id)); return left }), NEW_ROW_MS)
        }
      }
      known.current = new Set(ids)
      setRows(next)
      setPendingAll(
        allPending
          .filter((r) => r.status === 'PENDING')
          .sort((a, b) => (a.reservationDate ?? '').localeCompare(b.reservationDate ?? '')),
      )
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Không tải được danh sách đặt bàn') }
    finally { if (!silent) setLoading(false) }
  }, [branchId, chainWide, branchIdsKey, date, status])

  useEffect(() => { known.current = null; setFresh(new Set()); void reload() }, [reload])
  useEffect(() => {
    if (!branchId) { setTables([]); setWaitlist([]); return }
    get<TableView[]>(`/branches/${branchId}/tables`).then(setTables).catch(() => setTables([]))
    get<WaitlistEntryResponse[]>(`/branches/${branchId}/waitlist`).then(setWaitlist).catch(() => setWaitlist([]))
  }, [branchId, rows])

  async function addWaitlist(e: FormEvent) {
    e.preventDefault()
    if (wlBusy || !branchId || !wlName.trim() || !wlPhone.trim()) return
    if (!isValidVnPhone(wlPhone)) {
      setError(VN_PHONE_ERROR)
      return
    }
    setWlBusy(true); setError('')
    try {
      await post(`/branches/${branchId}/waitlist`, { guestName: wlName.trim(), guestPhone: normalizeVnPhone(wlPhone), guestCount: Number(wlGuests) || 2, note: wlNote.trim() || undefined })
      setWlName(''); setWlPhone(''); setWlGuests('2'); setWlNote('')
      setWaitlist(await get<WaitlistEntryResponse[]>(`/branches/${branchId}/waitlist`))
    } catch (err) { setError(err instanceof ApiError ? err.message : 'Không thêm được vào danh sách chờ') }
    finally { setWlBusy(false) }
  }

  async function setWaitlistStatus(id: number, next: 'NOTIFIED' | 'SEATED' | 'CANCELLED') {
    if (!branchId || wlBusy) return
    setWlBusy(true); setError('')
    try {
      await patch(`/waitlist/${id}/status`, { status: next })
      setWaitlist(await get<WaitlistEntryResponse[]>(`/branches/${branchId}/waitlist`))
    } catch (err) { setError(err instanceof ApiError ? err.message : 'Không cập nhật được hàng chờ') }
    finally { setWlBusy(false) }
  }

  // Pushed by the server the moment a guest books or a booking changes (reuse unified branch stream when scoped to a branch)
  const eventsPath = branchId ? `/live/branches/${branchId}/events` : chainWide ? '/reservations/events' : null
  useEffect(() => {
    if (!eventsPath) return
    return subscribeEvents(eventsPath, () => { void reload(true) }, setLive)
  }, [eventsPath, reload])
  useEffect(() => {
    if (live || !eventsPath) return
    const timer = setInterval(() => { void reload(true) }, FALLBACK_POLL_MS)
    return () => clearInterval(timer)
  }, [live, eventsPath, reload])

  async function run(call: () => Promise<unknown>) {
    if (busy) return
    setBusy(true); setError('')
    try { await call(); setDialog(null); await reload(true) }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Không cập nhật được đặt bàn') }
    finally { setBusy(false) }
  }

  async function openHistory(row: ReservationView) {
    setDialog({ kind: 'history', row })
    try { setDialog({ kind: 'history', row, lines: await get<ReservationHistoryLine[]>(`/reservations/${row.id}/history`) }) }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Không tải được lịch sử') }
  }

  const holding = rows.filter((r) => ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'SEATED'].includes(r.status ?? ''))
  const totalGuests = holding.reduce((sum, r) => sum + (r.numberOfGuests ?? 0), 0)
  const pending = rows.filter((r) => r.status === 'PENDING').length
  const visibleIds = new Set(rows.map((r) => r.id))
  const pendingOutsideView = pendingAll.filter((r) => !visibleIds.has(r.id))

  return <div className="ap-page">
    <PageHeading
      kicker="SAVORIS · TIẾP ĐÓN"
      title="Đặt bàn"
      viewOnly={viewOnly}
      subtitle="Xác nhận, xếp bàn và theo dõi lịch hẹn theo ngày."
      actions={<>
        <label className="ap-filter-label">Ngày<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="ap-filter-label">Trạng thái<select aria-label="Trạng thái" value={status} onChange={(e) => setStatus(e.target.value)}>{STATUS_FILTERS.map((value) => <option key={value} value={value}>{label(value)}</option>)}</select></label>
        {manage && branchId && <button className="ap-primary" onClick={() => setDialog({ kind: 'create' })}><Plus size={15} /> Đặt bàn mới</button>}
      </>}
    />
    {error && <ErrorNotice message={error} />}
    {!branchId && !chainWide && <div className="ap-empty">Tài khoản chưa được gán chi nhánh.</div>}
    {wholeChain && (
      <div className="ad-muted" style={{ marginBottom: 10, fontSize: 13 }}>
        Đang xem đặt bàn toàn chuỗi · chọn một chi nhánh ở thanh <strong>Phạm vi</strong> phía trên để xem danh sách chờ bàn (Waitlist).
      </div>
    )}
    {(branchId || chainWide) && <>
      <div className="ap-res-summary">
        <span className={`ap-live${live ? ' on' : ''}`} role="status">{live ? 'Trực tiếp · tự cập nhật khi khách đặt' : 'Đang kết nối lại… danh sách vẫn tự làm mới'}</span>
        <span>{wholeChain ? 'Toàn chuỗi' : branchLabel(branchId)} · {rows.length} lượt · {totalGuests} khách dự kiến{pending ? ` · ${pending} chờ xác nhận` : ''}</span>
      </div>
      {pendingOutsideView.length > 0 && (
        <section
          aria-label="Yêu cầu đặt bàn chờ xác nhận ở ngày khác"
          style={{
            marginBottom: 14,
            padding: '12px 14px',
            borderRadius: 10,
            border: '1px solid #FCD34D',
            background: '#FFFBEB',
            display: 'grid',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: '#92400E' }}>
            <BellRing size={15} aria-hidden="true" />
            <span>Có {pendingOutsideView.length} yêu cầu đặt bàn chờ xác nhận ở ngày khác / ngoài bộ lọc hiện tại</span>
          </div>
          <div style={{ display: 'grid', gap: 6 }}>
            {pendingOutsideView.map((r) => {
              const resDay = r.reservationDate?.slice(0, 10) ?? ''
              const dayLabel = resDay.length === 10 ? `${resDay.slice(8, 10)}/${resDay.slice(5, 7)}` : '—'
              return (
                <div
                  key={`pending-${r.id}`}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: '#FFFFFF',
                    border: '1px solid #FDE68A',
                    fontSize: 13,
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                    <strong>{time(r.reservationDate)} · {dayLabel}</strong>
                    {wholeChain && <span className="ad-muted">{branchLabel(r.branchId)}</span>}
                    <span>{r.customerName ?? `Đặt bàn #${r.id}`}</span>
                    <span className="ad-muted">{r.customerPhone} · {r.numberOfGuests} khách</span>
                    {r.holdExpiresAt && (
                      <span style={{ fontSize: 12, color: '#B45309' }}>
                        Giữ chỗ tới {r.holdExpiresAt.slice(11, 16)} {r.holdExpiresAt.slice(8, 10)}/{r.holdExpiresAt.slice(5, 7)}
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {resDay && (
                      <button
                        type="button"
                        className="ap-text-button"
                        onClick={() => { setDate(resDay); setStatus('') }}
                      >
                        Xem ngày {dayLabel}
                      </button>
                    )}
                    {manage && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          className="ap-text-button"
                          onClick={() => void run(() => put(`/reservations/${r.id}/confirm`, {}))}
                        >
                          <Check size={14} /> Xác nhận
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          className="ap-text-button"
                          onClick={() => setDialog({ kind: 'reject', row: r })}
                        >
                          Từ chối
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}
      <div className="ap-table-wrap"><table className="ap-table"><thead><tr><th>Giờ</th>{wholeChain && <th>Chi nhánh</th>}<th>Khách</th><th>Số khách</th><th>Bàn</th><th>Ghi chú</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
        <tbody>{rows.map((r) => {
          const act = actionsFor(r, today)
          return <tr key={r.id} className={r.id != null && fresh.has(r.id) ? 'ap-row-new' : undefined}>
            <td>{time(r.reservationDate)}–{time(r.endsAt)}{r.id != null && fresh.has(r.id) && <span className="ap-new-tag">Mới</span>}</td>
            {wholeChain && <td>{branchLabel(r.branchId)}</td>}
            <td><strong>{r.customerName ?? `Đặt bàn #${r.id}`}</strong><small>{r.customerPhone}{r.source === 'ONLINE' ? ' · web' : ''}</small></td>
            <td>{r.numberOfGuests}</td>
            <td>{r.tableId ? tableName(r.tableId) ?? `#${r.tableId}` : '—'}</td>
            <td>{r.notes || '—'}{r.statusReason && <small>Lý do: {r.statusReason}</small>}
              {r.status === 'PENDING' && r.holdExpiresAt && <span className="ad-hint">Giữ chỗ tới {r.holdExpiresAt.slice(11, 16)} {r.holdExpiresAt.slice(8, 10)}/{r.holdExpiresAt.slice(5, 7)}</span>}</td>
            <td><span className={`ap-status${statusTone(r.status)}`}>{label(r.status)}</span></td>
            <td className="ap-row-actions">
              {manage && act.confirm && <button disabled={busy} className="ap-text-button" onClick={() => void run(() => put(`/reservations/${r.id}/confirm`, {}))}><Check size={14} /> Xác nhận</button>}
              {manage && act.reject && <button disabled={busy} className="ap-text-button" onClick={() => setDialog({ kind: 'reject', row: r })}>Từ chối</button>}
              {manage && act.checkIn && <button disabled={busy} className="ap-text-button" onClick={() => void run(() => put(`/reservations/${r.id}/check-in`, {}))}>Khách đã đến</button>}
              {manage && act.seat && branchId && <button disabled={busy} className="ap-text-button" onClick={() => setDialog({ kind: 'seat', row: r })}>Xếp bàn</button>}
              {manage && act.table && branchId && <button disabled={busy} className="ap-text-button" onClick={() => setDialog({ kind: 'table', row: r })}>Gán bàn</button>}
              {manage && act.noShow && <button disabled={busy} className="ap-text-button" onClick={() => void run(() => put(`/reservations/${r.id}/no-show`, {}))}>Không đến</button>}
              {manage && act.cancel && <button disabled={busy} className="ap-text-button" onClick={() => setDialog({ kind: 'cancel', row: r })}><X size={14} /> Hủy</button>}
              <button className="ap-text-button" aria-label={`Lịch sử đặt bàn ${r.customerName ?? r.id}`} onClick={() => void openHistory(r)}><History size={14} /></button>
            </td>
          </tr>
        })}</tbody>
        </table>{loading ? <div className="ap-empty">Đang tải lịch đặt…</div> : rows.length === 0 ? <div className="ap-empty"><CalendarDays size={22} /> Chưa có lịch đặt bàn trong ngày này.</div> : null}</div>

      {branchId && <section className="ad-panel" style={{ marginTop: 20 }}>
        <div className="ad-panel-head">
          <h2>Danh sách chờ bàn (Waitlist · {waitlist.length})</h2>
          {waitlist.length > 0 && <span className="ap-status pending">{waitlist.length} nhóm đang chờ</span>}
        </div>
        {manage && <form onSubmit={addWaitlist} className="ad-waitlist-form">
          <input required maxLength={120} placeholder="Tên khách" value={wlName} onChange={(e) => setWlName(e.target.value)} />
          <input required type="tel" maxLength={15} placeholder="0912345678" value={wlPhone} onChange={(e) => setWlPhone(e.target.value)} />
          <input type="number" min={1} max={30} aria-label="Số khách chờ" title="Số khách" value={wlGuests} onChange={(e) => setWlGuests(readIntInput(e, { max: 30 }))} />
          <input maxLength={500} placeholder="Ghi chú" value={wlNote} onChange={(e) => setWlNote(e.target.value)} />
          <button type="submit" className="ap-primary" disabled={wlBusy}><Plus size={15} /> {wlBusy ? 'Đang thêm…' : 'Thêm vào hàng chờ'}</button>
        </form>}
        {waitlist.length > 0 ? <div className="ap-table-wrap"><table className="ap-table">
          <thead><tr><th>#</th><th>Khách</th><th>Số khách</th><th>Ghi chú</th><th>Trạng thái</th>{manage && <th>Thao tác</th>}</tr></thead>
          <tbody>{waitlist.map((w) => <tr key={w.id}>
            <td><strong>#{w.queuePosition}</strong></td>
            <td><strong>{w.guestName}</strong><small>{w.guestPhone}</small></td>
            <td>{w.guestCount} khách</td>
            <td>{w.note || '—'}</td>
            <td><span className={`ap-status ${w.status === 'NOTIFIED' ? 'active' : 'pending'}`}>{w.status === 'NOTIFIED' ? 'Đã gọi khách' : 'Đang chờ'}</span></td>
            {manage && <td className="ap-row-actions">
              {w.status === 'WAITING' && <button disabled={wlBusy} className="ap-text-button" onClick={() => void setWaitlistStatus(w.id, 'NOTIFIED')}>Gọi khách</button>}
              <button disabled={wlBusy} className="ap-text-button" onClick={() => void setWaitlistStatus(w.id, 'SEATED')}>Đã xếp bàn</button>
              <button disabled={wlBusy} className="ap-text-button" onClick={() => void setWaitlistStatus(w.id, 'CANCELLED')}>Hủy</button>
            </td>}
          </tr>)}</tbody>
        </table></div> : <p className="ad-muted" style={{ margin: '4px 0 0' }}>Chưa có khách trong danh sách chờ.</p>}
      </section>}
    </>}

    {dialog && <div className="ap-dialog" role="dialog" aria-modal="true" onClick={() => setDialog(null)}>
      <div onClick={(e) => e.stopPropagation()}>
        {(dialog.kind === 'reject' || dialog.kind === 'cancel') && <ReasonForm
          title={dialog.kind === 'reject' ? `Từ chối đặt bàn của ${dialog.row.customerName}` : `Hủy đặt bàn của ${dialog.row.customerName}`}
          required={dialog.kind === 'reject'} submitLabel={dialog.kind === 'reject' ? 'Từ chối đặt bàn' : 'Hủy đặt bàn'} onClose={() => setDialog(null)}
          onSubmit={(reason) => void run(() => put(`/reservations/${dialog.row.id}/${dialog.kind}`, { reason }))} />}
        {(dialog.kind === 'seat' || dialog.kind === 'table') && <TableForm row={dialog.row} tables={tables} seat={dialog.kind === 'seat'}
          onClose={() => setDialog(null)}
          onSubmit={(tableId) => void run(() => dialog.kind === 'seat'
            ? put(`/reservations/${dialog.row.id}/seat`, { tableId })
            : put(`/reservations/${dialog.row.id}/table`, { tableId }))} />}
        {dialog.kind === 'history' && <>
          <h2>Lịch sử · {dialog.row.customerName}</h2>
          {!dialog.lines ? <p>Đang tải…</p> : <ol className="ad-list">{dialog.lines.map((l, i) => <li key={i}>
            <span>{l.changedAt.slice(11, 16)} {l.changedAt.slice(8, 10)}/{l.changedAt.slice(5, 7)} · {l.fromStatus ? `${label(l.fromStatus)} → ` : ''}<b>{label(l.toStatus)}</b></span>
            <small>{l.changedByName ?? (l.changedBy ? `NV #${l.changedBy}` : 'Hệ thống')}{l.reason ? ` · ${l.reason}` : ''}</small>
          </li>)}</ol>}
          <footer><button className="ap-secondary" onClick={() => setDialog(null)}>Đóng</button></footer>
        </>}
        {dialog.kind === 'create' && branchId && <CreateForm branchId={branchId} date={date} busy={busy} onClose={() => setDialog(null)}
          onSubmit={(body) => void run(() => post('/reservations', body))} />}
      </div>
    </div>}
  </div>
}

function ReasonForm({ title, required, submitLabel, onSubmit, onClose }: { title: string; required: boolean; submitLabel: string; onSubmit: (reason: string) => void; onClose: () => void }) {
  const [reason, setReason] = useState('')
  return <form className="ap-form" onSubmit={(e) => { e.preventDefault(); onSubmit(reason.trim()) }}>
    <h2>{title}</h2>
    <label>Lý do{required ? ' (bắt buộc, sẽ báo lại khách)' : ''}<input autoFocus required={required} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
    <footer><button type="button" className="ap-secondary" onClick={onClose}>Đóng</button><button>{submitLabel}</button></footer>
  </form>
}

function TableForm({ row, tables, seat, onSubmit, onClose }: { row: ReservationView; tables: TableView[]; seat: boolean; onSubmit: (tableId: number | null) => void; onClose: () => void }) {
  // Tables that can take the party: enough seats, usable, and (to seat now) free and not held for someone else
  const fits = tables.filter((t) => (t.capacity ?? 0) >= (row.numberOfGuests ?? 0) && t.status !== 'MAINTENANCE'
    && (!seat || ((t.status === 'AVAILABLE' || t.status === 'CLEANING') && !t.activeSessionId
      && !(t.reservedNow && t.upcomingReservationId !== row.id))))
  const [tableId, setTableId] = useState<string>(row.tableId && fits.some((t) => t.id === row.tableId) ? String(row.tableId) : '')
  return <form className="ap-form" onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit(tableId ? Number(tableId) : null) }}>
    <h2>{seat ? 'Xếp bàn' : 'Gán bàn'} · {row.customerName} ({row.numberOfGuests} khách)</h2>
    <label>Bàn<select required={seat} value={tableId} onChange={(e) => setTableId(e.target.value)}>
      <option value="">{seat ? 'Chọn bàn trống' : '— Bỏ gán —'}</option>
      {fits.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.capacity} chỗ</option>)}
    </select></label>
    {fits.length === 0 && <p className="ad-muted">Không có bàn phù hợp với {row.numberOfGuests} khách lúc này.</p>}
    <footer><button type="button" className="ap-secondary" onClick={onClose}>Đóng</button><button disabled={seat && !tableId}>{seat ? 'Xếp vào bàn' : 'Lưu'}</button></footer>
  </form>
}

function CreateForm({ branchId, date, busy, onSubmit, onClose }: { branchId: number; date: string; busy: boolean; onSubmit: (body: object) => void; onClose: () => void }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [guests, setGuests] = useState('2')
  const [at, setAt] = useState(`${date}T19:00`)
  const [notes, setNotes] = useState('')
  const [formError, setFormError] = useState('')
  return <form className="ap-form" onSubmit={(e) => {
    e.preventDefault()
    if (busy) return
    if (!isValidVnPhone(phone)) {
      setFormError(VN_PHONE_ERROR)
      return
    }
    setFormError('')
    onSubmit({ branchId, customerName: name.trim(), customerPhone: normalizeVnPhone(phone), numberOfGuests: Number(guests), reservationDate: `${at}:00`, notes: notes.trim() || null })
  }}>
    <h2>Đặt bàn qua điện thoại / tại quầy</h2>
    {formError && <p role="alert" style={{ color: '#dc2626', margin: 0, fontSize: '0.88rem' }}>{formError}</p>}
    <label>Tên khách<input required maxLength={255} value={name} onChange={(e) => setName(e.target.value)} /></label>
    <label>Số điện thoại<input required type="tel" maxLength={15} placeholder="0912345678" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
    <label>Số khách<input type="number" min={1} max={100} required value={guests} onChange={(e) => setGuests(readIntInput(e, { max: 100 }))} /></label>
    <label>Thời gian<input type="datetime-local" min={nowLocalMinute()} required value={at} onChange={(e) => setAt(e.target.value)} /></label>
    <label>Ghi chú<input maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
    <footer><button type="button" className="ap-secondary" onClick={onClose}>Đóng</button><button disabled={busy}>{busy ? 'Đang tạo…' : 'Tạo đặt bàn'}</button></footer>
  </form>
}
