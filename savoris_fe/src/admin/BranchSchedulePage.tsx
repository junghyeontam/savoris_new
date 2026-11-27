import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { CalendarX, Clock, Trash2 } from 'lucide-react'
import { ApiError, del, get, post, put } from '../api/client'
import type { BranchClosure, OpeningHours, OpeningWindow, ReservationPolicy } from '../api/admin-types'
import { useAuth } from '../auth'
import { ErrorNotice } from '../components/Feedback'
import { useToast } from '../components/Toast'
import { PageHeading } from './shared'

const DAYS = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật']

/** "11:00-14:00, 17:00-22:00" ⇄ windows of one weekday */
export function formatDay(windows: OpeningWindow[], day: number) {
  return windows.filter((w) => w.dayOfWeek === day).map((w) => `${w.openTime.slice(0, 5)}-${w.closeTime.slice(0, 5)}`).join(', ')
}

export function parseDay(text: string, day: number): OpeningWindow[] {
  const parts = text.split(',').map((p) => p.trim()).filter(Boolean)
  return parts.map((part) => {
    const match = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/.exec(part)
    if (!match) throw new Error(`${DAYS[day - 1]}: "${part}" không đúng dạng HH:MM-HH:MM`)
    const pad = (h: string, m: string) => `${h.padStart(2, '0')}:${m}`
    const openTime = pad(match[1], match[2])
    const closeTime = pad(match[3], match[4])
    if (closeTime <= openTime) throw new Error(`${DAYS[day - 1]}: giờ đóng cửa phải sau giờ mở cửa`)
    return { dayOfWeek: day, openTime, closeTime }
  })
}

/**
 * Opening hours, closure days and reservation policy of the branch in scope. Every booking rule (time, capacity,
 * hold, no-show) reads these on the server; this page only edits them.
 */
export function BranchSchedulePage() {
  const { branchId, branches } = useAuth()
  const toast = useToast()
  const [hours, setHours] = useState<OpeningHours | null>(null)
  const [days, setDays] = useState<string[]>(Array(7).fill(''))
  const [closures, setClosures] = useState<BranchClosure[]>([])
  const [policy, setPolicy] = useState<ReservationPolicy | null>(null)
  const [closureDate, setClosureDate] = useState('')
  const [closureReason, setClosureReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const branch = branches.find((b) => b.id === branchId)

  const load = useCallback(async () => {
    if (!branchId) return
    try {
      const [h, c, p] = await Promise.all([
        get<OpeningHours>(`/branches/${branchId}/opening-hours`),
        get<BranchClosure[]>(`/branches/${branchId}/closures`),
        get<ReservationPolicy>(`/branches/${branchId}/reservation-policy`),
      ])
      setHours(h); setDays(DAYS.map((_, i) => formatDay(h.windows, i + 1))); setClosures(c); setPolicy(p); setError('')
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Không tải được lịch của chi nhánh') }
  }, [branchId])
  useEffect(() => { void load() }, [load])

  async function run(label: string, call: () => Promise<unknown>) {
    setBusy(true)
    try { await call(); toast(label); await load() }
    catch (e) { toast(e instanceof ApiError || e instanceof Error ? e.message : 'Không lưu được', true) }
    finally { setBusy(false) }
  }

  if (!branchId) return <div className="ap-page"><div className="ap-empty">Chọn một chi nhánh ở phần Phạm vi để xem giờ mở cửa.</div></div>

  const saveHours = (e: FormEvent) => {
    e.preventDefault()
    void run('Đã lưu giờ mở cửa', () => {
      const windows = days.flatMap((text, i) => parseDay(text, i + 1))
      return put(`/branches/${branchId}/opening-hours`, { windows })
    })
  }

  const savePolicy = (e: FormEvent) => {
    e.preventDefault()
    if (!policy) return
    void run('Đã lưu chính sách đặt bàn', () => put(`/branches/${branchId}/reservation-policy`, {
      slotMinutes: policy.slotMinutes, durationMinutes: policy.durationMinutes,
      capacity: null,
      pendingHoldMinutes: policy.pendingHoldMinutes, noShowGraceMinutes: policy.noShowGraceMinutes,
    }))
  }

  return <div className="ap-page">
    <PageHeading kicker="SAVORIS · CHI NHÁNH" title="Giờ mở cửa & đặt bàn"
      subtitle={`${branch ? `${branch.code} · ${branch.name}` : `Chi nhánh #${branchId}`} — khách chỉ đặt được trong giờ mở cửa và ngoài ngày nghỉ.`} />
    {error && <ErrorNotice message={error} onRetry={() => void load()} />}

    <section className="ap-panel" aria-labelledby="hours-title">
      <h2 id="hours-title"><Clock size={16} /> Giờ mở cửa</h2>
      {hours?.usingDefault && <p className="ad-muted">Đang dùng giờ mặc định của chuỗi. Lưu để chi nhánh có giờ riêng.</p>}
      <form className="ap-form" onSubmit={saveHours}>
        {DAYS.map((label, i) => <label key={label}>{label}
          <input value={days[i]} placeholder="Nghỉ cả ngày (để trống) · vd 11:00-14:00, 17:00-22:00"
            onChange={(e) => setDays((current) => current.map((v, j) => (j === i ? e.target.value : v)))} />
        </label>)}
        <button disabled={busy}>Lưu giờ mở cửa</button>
      </form>
    </section>

    <section className="ap-panel" aria-labelledby="closures-title">
      <h2 id="closures-title"><CalendarX size={16} /> Ngày nghỉ</h2>
      <form className="ap-form" onSubmit={(e) => {
        e.preventDefault()
        void run('Đã thêm ngày nghỉ', () => post(`/branches/${branchId}/closures`, { date: closureDate, reason: closureReason || null }))
          .then(() => { setClosureDate(''); setClosureReason('') })
      }}>
        <label>Ngày<input type="date" required value={closureDate} onChange={(e) => setClosureDate(e.target.value)} /></label>
        <label>Lý do<input maxLength={200} value={closureReason} onChange={(e) => setClosureReason(e.target.value)} placeholder="Nghỉ lễ, sửa chữa…" /></label>
        <button disabled={busy}>Thêm ngày nghỉ</button>
      </form>
      {closures.length === 0 ? <p className="ad-muted">Chưa có ngày nghỉ sắp tới.</p> : <ul className="ad-list">
        {closures.map((c) => <li key={c.id}>
          <span><b>{c.date}</b>{c.reason ? ` · ${c.reason}` : ''}</span>
          {c.activeReservations > 0 && <span className="ap-status pending">{c.activeReservations} lịch đặt cần liên hệ khách</span>}
          <button className="ap-text-button" aria-label={`Bỏ ngày nghỉ ${c.date}`} disabled={busy}
            onClick={() => void run('Đã bỏ ngày nghỉ', () => del(`/branches/${branchId}/closures/${c.id}`))}><Trash2 size={14} /> Bỏ</button>
        </li>)}
      </ul>}
    </section>

    {policy && <section className="ap-panel" aria-labelledby="policy-title">
      <h2 id="policy-title">Chính sách đặt bàn</h2>
      <form className="ap-form" onSubmit={savePolicy}>
        <label>Bước khung giờ (phút)<input type="number" min={5} max={240} required value={policy.slotMinutes}
          onChange={(e) => setPolicy({ ...policy, slotMinutes: Number(e.target.value) })} /></label>
        <label>Thời lượng giữ bàn cho một lượt (phút)<input type="number" min={15} max={720} required value={policy.durationMinutes}
          onChange={(e) => setPolicy({ ...policy, durationMinutes: Number(e.target.value) })} /></label>
        <label>Giữ yêu cầu chưa xác nhận tối đa (phút)<input type="number" min={5} max={10080} required value={policy.pendingHoldMinutes}
          onChange={(e) => setPolicy({ ...policy, pendingHoldMinutes: Number(e.target.value) })} /></label>
        <label>Chờ khách đến trễ trước khi tính không đến (phút)<input type="number" min={0} max={240} required value={policy.noShowGraceMinutes}
          onChange={(e) => setPolicy({ ...policy, noShowGraceMinutes: Number(e.target.value) })} /></label>
        <button disabled={busy}>Lưu chính sách</button>
      </form>
    </section>}
  </div>
}
