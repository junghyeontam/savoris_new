import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { CalendarPlus, Plus, Trash2 } from 'lucide-react'
import { ApiError, del, get, post } from '../api/client'
import type { ShiftResponse, StaffDetailResponse, StaffShiftResponse, TimesheetResponse } from '../api/types'
import { useAuth } from '../auth'
import { ErrorNotice } from '../components/Feedback'
import { useToast } from '../components/Toast'
import { ROLE_NAME } from '../lib/access'
import { PageHeading, todayIso, vnd } from './shared'

function addDaysIso(baseIso: string, days: number): string {
  const d = new Date(`${baseIso}T00:00:00`)
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function ShiftsAdminPage() {
  const { branchId } = useAuth()
  const toast = useToast()
  const today = todayIso()
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(() => addDaysIso(today, 6))
  const [shifts, setShifts] = useState<ShiftResponse[]>([])
  const [staff, setStaff] = useState<StaffDetailResponse[]>([])
  const [schedule, setSchedule] = useState<StaffShiftResponse[]>([])
  const [sheet, setSheet] = useState<TimesheetResponse[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const [newShift, setNewShift] = useState({ name: '', startTime: '08:00', endTime: '16:00' })
  const [assign, setAssign] = useState({ shiftId: '', staffId: '', workDate: today })

  const load = useCallback(async () => {
    if (!branchId) return
    try {
      const [sh, st, sc, ts] = await Promise.all([
        get<ShiftResponse[]>(`/branches/${branchId}/shifts`),
        get<StaffDetailResponse[]>(`/staff/branch/${branchId}`),
        get<StaffShiftResponse[]>(`/branches/${branchId}/schedule?from=${from}&to=${to}`),
        get<TimesheetResponse[]>(`/branches/${branchId}/timesheet?from=${from}&to=${to}`),
      ])
      setShifts(sh); setStaff(st); setSchedule(sc); setSheet(ts); setError('')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không tải được dữ liệu ca làm việc')
    }
  }, [branchId, from, to])

  useEffect(() => { void load() }, [load])

  async function createShift(e: FormEvent) {
    e.preventDefault()
    if (!branchId || !newShift.name.trim()) return
    setBusy(true)
    try {
      await post(`/branches/${branchId}/shifts`, {
        name: newShift.name.trim(),
        startTime: newShift.startTime,
        endTime: newShift.endTime,
      })
      toast('Đã tạo ca làm việc')
      setNewShift({ ...newShift, name: '' })
      await load()
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Không tạo được ca', true)
    } finally {
      setBusy(false)
    }
  }

  async function assignShift(e: FormEvent) {
    e.preventDefault()
    if (!assign.shiftId || !assign.staffId || !assign.workDate) return
    setBusy(true)
    try {
      await post(`/shifts/${assign.shiftId}/assignments`, {
        staffId: Number(assign.staffId),
        workDate: assign.workDate,
      })
      toast('Đã xếp nhân viên vào ca')
      await load()
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Không xếp được ca', true)
    } finally {
      setBusy(false)
    }
  }

  async function removeAssignment(id?: number) {
    if (!id) return
    setBusy(true)
    try {
      await del(`/shift-assignments/${id}`)
      toast('Đã bỏ xếp ca')
      await load()
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Không bỏ được ca đã chấm công', true)
    } finally {
      setBusy(false)
    }
  }

  if (!branchId) {
    return <div className="ap-page"><div className="ap-empty">Chọn một chi nhánh để quản lý ca làm việc & bảng công.</div></div>
  }

  return <div className="ap-page">
    <PageHeading kicker="SAVORIS · VẬN HÀNH" title="Ca làm & Bảng công" subtitle="Tạo khung ca, xếp lịch nhân viên trong chi nhánh và tổng hợp giờ công." />
    {error && <ErrorNotice message={error} onRetry={() => void load()} />}

    <section className="ad-panel">
      <div className="ad-panel-head">
        <h2>Khoảng thời gian theo dõi</h2>
        <div className="ad-row">
          <label className="ap-filter-label">Từ ngày<input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="ap-filter-label">Đến ngày<input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
      </div>
    </section>

    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
      <section className="ad-panel">
        <h2>Các ca của chi nhánh</h2>
        <ul className="ad-list">
          {shifts.map((s) => <li key={s.id}><strong>{s.name}</strong><span>{s.startTime?.slice(0, 5)} – {s.endTime?.slice(0, 5)}</span></li>)}
          {shifts.length === 0 && <li className="ad-muted">Chưa có ca nào.</li>}
        </ul>
        <form onSubmit={(e) => void createShift(e)} className="ad-row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
          <input required placeholder="Tên ca (vd: Ca sáng)" value={newShift.name} onChange={(e) => setNewShift({ ...newShift, name: e.target.value })} />
          <input type="time" required aria-label="Giờ vào" value={newShift.startTime} onChange={(e) => setNewShift({ ...newShift, startTime: e.target.value })} />
          <input type="time" required aria-label="Giờ ra" value={newShift.endTime} onChange={(e) => setNewShift({ ...newShift, endTime: e.target.value })} />
          <button disabled={busy}><Plus size={15} /> Tạo ca</button>
        </form>
      </section>

      <section className="ad-panel">
        <h2>Xếp nhân viên vào ca</h2>
        <form onSubmit={(e) => void assignShift(e)} style={{ display: 'grid', gap: 10 }}>
          <label className="ad-field">Nhân viên
            <select required value={assign.staffId} onChange={(e) => setAssign({ ...assign, staffId: e.target.value })}>
              <option value="">Chọn nhân viên</option>
              {staff.filter((s) => s.status === 'ACTIVE').map((s) => (
                <option key={s.id} value={s.id}>{s.fullName} · {ROLE_NAME[s.role ?? ''] ?? s.role}</option>
              ))}
            </select>
          </label>
          <label className="ad-field">Ca làm
            <select required value={assign.shiftId} onChange={(e) => setAssign({ ...assign, shiftId: e.target.value })}>
              <option value="">Chọn ca</option>
              {shifts.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.startTime?.slice(0, 5)}–{s.endTime?.slice(0, 5)})</option>)}
            </select>
          </label>
          <label className="ad-field">Ngày làm việc
            <input type="date" required min={today} value={assign.workDate} onChange={(e) => setAssign({ ...assign, workDate: e.target.value })} />
          </label>
          <button disabled={busy}><CalendarPlus size={15} /> Xếp ca</button>
        </form>
      </section>
    </div>

    <section className="ad-panel">
      <h2>Lịch làm việc ({from} → {to})</h2>
      <div className="ap-table-wrap"><table className="ap-table">
        <thead><tr><th>Ngày</th><th>Nhân viên</th><th>Ca</th><th>Vào</th><th>Ra</th><th>Trạng thái</th><th /></tr></thead>
        <tbody>
          {schedule.map((a) => <tr key={a.id}>
            <td>{a.workDate}</td>
            <td><strong>{a.staffName}</strong></td>
            <td>{a.shiftName} ({a.startTime?.slice(0, 5)}–{a.endTime?.slice(0, 5)})</td>
            <td>{a.checkInAt ? a.checkInAt.slice(11, 16) : '—'}</td>
            <td>{a.checkOutAt ? a.checkOutAt.slice(11, 16) : '—'}</td>
            <td>{a.checkOutAt ? 'Đã ra ca' : a.checkInAt ? 'Đang làm việc' : 'Chưa chấm công'}</td>
            <td>{!a.checkInAt && <button className="ap-text-button" disabled={busy} onClick={() => void removeAssignment(a.id)}><Trash2 size={14} /> Bỏ xếp</button>}</td>
          </tr>)}
          {schedule.length === 0 && <tr><td colSpan={7} className="ad-muted">Chưa có lịch phân ca trong khoảng ngày này.</td></tr>}
        </tbody>
      </table></div>
    </section>

    <section className="ad-panel">
      <h2>Bảng công chi nhánh</h2>
      <div className="ap-table-wrap"><table className="ap-table ad-num">
        <thead><tr><th>Nhân viên</th><th className="is-left">Vai trò</th><th>Ca đã làm</th><th>Ca vắng</th><th>Giờ làm</th><th>Lương/giờ</th><th>Tiền công</th></tr></thead>
        <tbody>
          {sheet.map((r) => <tr key={r.staffId}>
            <td><strong>{r.staffName}</strong></td>
            <td className="is-left">{ROLE_NAME[r.role ?? ''] ?? r.role}</td>
            <td>{r.shiftsWorked}</td>
            <td>{r.shiftsMissed}</td>
            <td>{r.hoursWorked}</td>
            <td>{vnd(r.hourlyRate)}</td>
            <td><b>{vnd(r.wage)}</b></td>
          </tr>)}
          {sheet.length === 0 && <tr><td colSpan={7} className="ad-muted">Chưa có dữ liệu bảng công trong khoảng ngày này.</td></tr>}
        </tbody>
      </table></div>
    </section>
  </div>
}
