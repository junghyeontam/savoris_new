import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  AlertCircle,
  CalendarCheck2,
  CheckCheck,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Unlock,
  UserCheck,
  Users,
  X,
} from 'lucide-react'
import { ApiError, del, get, post, put } from '../api/client'
import {
  ATTENDANCE_STATUS_LABEL,
  EMPLOYEE_PAY_TYPE_LABEL,
  EMPLOYEE_STATUS_LABEL,
  type AttendanceStatus,
  type EmployeePayType,
  type EmployeeStatus,
  type HrDailyAttendanceBoard,
  type HrEmployeeMonthlyDetail,
  type HrEmployeeView,
  type HrMonthlyTimesheetReport,
  type HrPeriodView,
  type HrTimesheetEmployeeRow,
  type HrWorkShiftView,
} from '../api/hr-types'
import { useAuth } from '../auth'
import { ErrorNotice } from '../components/Feedback'
import { useToast } from '../components/Toast'
import { confirmDialog, promptDialog } from '../components/ui/Dialog'
import { isOwner } from '../lib/access'
import { readDecimalInput, readIntInput } from '../lib/number-input'
import { VN_PHONE_ERROR, isValidVnPhone, normalizeVnPhone } from '../lib/phone'
import { passwordProblem } from '../pages/ChangePassword'
import { ViewOnlyBadge, dayTime, downloadCsv, downloadExcel, todayIso, vnd } from './shared'
import './staff-page.css'

type HrTab = 'attendance' | 'timesheet' | 'directory'

const EMPLOYEE_ROLES = [
  'Nhân viên phục vụ',
  'Nhân viên thu ngân / lễ tân',
  'Đầu bếp / Phụ bếp',
  'Nhân viên pha chế (Bar)',
  'Cửa hàng trưởng / Quản lý ca',
  'Tạp vụ',
  'Bảo vệ',
] as const

const CUSTOM_ROLE_VALUE = '__CUSTOM__'

const AVATAR_COLORS = [
  '#4F46E5',
  '#2563EB',
  '#7C3AED',
  '#0D9488',
  '#D97706',
  '#059669',
  '#DB2777',
  '#475569',
]

function avatarBg(name: string): string {
  let hash = 0
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash)
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]
}

function positionBadgeClass(pos?: string): string {
  const p = (pos ?? '').toLowerCase()
  if (p.includes('quản lý')) return 'role-manager'
  if (p.includes('thu ngân') || p.includes('lễ tân')) return 'role-cashier'
  if (p.includes('bếp') || p.includes('bar') || p.includes('pha chế')) return 'role-kitchen'
  return ''
}

function collectRoleOptions(positions: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const role of [...EMPLOYEE_ROLES, ...positions]) {
    const trimmed = role.trim()
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      out.push(trimmed)
    }
  }
  return out
}

function matchesEmployeeFilter(
  item: { code: string; fullName: string; phone?: string | null; position: string },
  query: string,
  roleFilter: string,
): boolean {
  if (roleFilter && item.position.trim().toLowerCase() !== roleFilter.trim().toLowerCase()) {
    return false
  }
  const q = query.trim().toLowerCase()
  if (!q) return true
  return (
    item.code.toLowerCase().includes(q)
    || item.fullName.toLowerCase().includes(q)
    || (item.phone ?? '').toLowerCase().includes(q)
    || item.position.toLowerCase().includes(q)
  )
}

const currentMonthIso = () => todayIso().slice(0, 7)

function formatDateVi(iso?: string | null) {
  if (!iso) return '—'
  const parts = iso.split('-')
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : iso
}

function num(v?: number | null) {
  if (v == null) return '0'
  return Number.isInteger(v) ? String(v) : Number(v.toFixed(2)).toString()
}

function calcDurationHours(start: string, end: string): string | null {
  const sp = start.split(':').map(Number)
  const ep = end.split(':').map(Number)
  if (sp.length < 2 || ep.length < 2 || Number.isNaN(sp[0]) || Number.isNaN(sp[1]) || Number.isNaN(ep[0]) || Number.isNaN(ep[1])) {
    return null
  }
  const sMin = sp[0] * 60 + sp[1]
  const eMin = ep[0] * 60 + ep[1]
  if (sMin === eMin) return null
  const diff = eMin > sMin ? eMin - sMin : 24 * 60 - sMin + eMin
  return String(Number((diff / 60).toFixed(2)))
}

function estimateShiftPay(
  emp: { payType: EmployeePayType; baseRate: number; overtimeMultiplier: number },
  shift: { standardHours: number; workUnits: number },
  draft: { status: AttendanceStatus; workedHours: string; overtimeHours: string; lateMinutes: string },
): { workUnits: number; regularPay: number; overtimePay: number; totalPay: number } {
  const stdH = shift.standardHours > 0 ? shift.standardHours : 1
  const stdU = shift.workUnits > 0 ? shift.workUnits : 1
  const otH = Math.max(0, Number(draft.overtimeHours) || 0)
  const rawWorked = Number(draft.workedHours)
  if (draft.status === 'ABSENT_EXCUSED' || draft.status === 'ABSENT_UNEXCUSED') {
    return { workUnits: 0, regularPay: 0, overtimePay: 0, totalPay: 0 }
  }
  let hours = stdH
  let units = stdU
  if (draft.status === 'PRESENT') {
    hours = emp.payType === 'HOURLY' && rawWorked > 0 ? Math.min(stdH, rawWorked) : stdH
    units = emp.payType === 'HOURLY' && hours !== stdH ? Number(((stdU * hours) / stdH).toFixed(2)) : stdU
  } else if (draft.status === 'LATE') {
    const lateM = Number(draft.lateMinutes) || 0
    const fallback = Math.max(0.01, Number((stdH - lateM / 60).toFixed(2)))
    hours = rawWorked > 0 ? Math.min(stdH, rawWorked) : fallback
    units = emp.payType === 'HOURLY' && hours < stdH ? Number(((stdU * hours) / stdH).toFixed(2)) : stdU
  } else if (draft.status === 'HALF_DAY') {
    const fallback = Number((stdH * 0.5).toFixed(2))
    hours = rawWorked > 0 && rawWorked < stdH ? rawWorked : fallback
    units = emp.payType === 'HOURLY' ? Number(((stdU * hours) / stdH).toFixed(2)) : Number((stdU * 0.5).toFixed(2))
  }
  const regularPay = Math.round(emp.payType === 'PER_SHIFT' ? units * emp.baseRate : hours * emp.baseRate)
  const hourlyEquiv = emp.payType === 'PER_SHIFT' ? (emp.baseRate * stdU) / stdH : emp.baseRate
  const effectiveOt = draft.status === 'HALF_DAY' ? 0 : otH
  const overtimePay = Math.round(effectiveOt * hourlyEquiv * (emp.overtimeMultiplier || 1.5))
  return { workUnits: units, regularPay, overtimePay, totalPay: regularPay + overtimePay }
}

export function HrPage({ branchId: forBranch, viewOnly: forcedView }: { branchId?: number; viewOnly?: boolean }) {
  const { can, branchId: authBranchId } = useAuth()
  const branchId = forBranch ?? authBranchId
  const ownerScope = isOwner(can)
  const canManageOps = !forcedView && !ownerScope && can('HR_MANAGE')
  const canManageEmployees = !forcedView && (can('HR_MANAGE') || (can('STAFF_MANAGE') && can('HR_VIEW')))
  const viewOnly = Boolean(forcedView || (!canManageOps && !canManageEmployees))
  const canUnlock = can('HR_PERIOD_UNLOCK')

  // Owner viewing Toàn chuỗi (branchId == null) lands on Monthly Timesheet first
  const defaultTab: HrTab = branchId ? 'attendance' : 'timesheet'
  const [tab, setTab] = useState<HrTab>(defaultTab)
  const [createRequestSeq, setCreateRequestSeq] = useState(0)

  function handleAddEmployeeClick() {
    setTab('directory')
    setCreateRequestSeq((s) => s + 1)
  }

  return (
    <div className={forBranch ? 'ad-embedded' : 'account-page'}>
      {!forBranch && (
        <div className="account-header">
          <div className="account-header-left">
            <h1 className="account-title">
              Nhân sự &amp; Chấm công
              {viewOnly && <ViewOnlyBadge />}
            </h1>
            <p className="account-subtitle">
              {canManageOps
                ? 'Quản lý hồ sơ nhân viên độc lập với máy trạm POS, cấu hình ca mẫu, điểm danh hằng ngày và chốt kỳ công tháng.'
                : canManageEmployees
                  ? 'Quản lý hồ sơ nhân viên toàn chuỗi (thêm, sửa, xóa), giám sát bảng công và mở khóa kỳ công khi cần điều chỉnh.'
                  : 'Giám sát bảng công và ước tính quỹ lương nhân viên theo chi nhánh.'}
            </p>
          </div>
          {canManageEmployees && (
            <button type="button" className="account-btn-add" onClick={handleAddEmployeeClick}>
              <Plus size={15} /> Thêm nhân viên
            </button>
          )}
        </div>
      )}

      <div className="account-tabs" role="tablist" aria-label="Nhân sự và chấm công">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'attendance'}
          className={`account-tab-btn ${tab === 'attendance' ? 'is-active' : ''}`}
          onClick={() => setTab('attendance')}
        >
          <CalendarCheck2 size={14} /> Điểm danh ngày
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'timesheet'}
          className={`account-tab-btn ${tab === 'timesheet' ? 'is-active' : ''}`}
          onClick={() => setTab('timesheet')}
        >
          <Clock size={14} /> Bảng công &amp; Lương tháng
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'directory'}
          className={`account-tab-btn ${tab === 'directory' ? 'is-active' : ''}`}
          onClick={() => setTab('directory')}
        >
          <Users size={14} /> Nhân viên &amp; Ca mẫu
        </button>
      </div>

      {tab === 'attendance' && (
        <DailyAttendanceTab branchId={branchId ?? undefined} canManage={canManageOps} />
      )}
      {tab === 'timesheet' && (
        <MonthlyTimesheetTab branchId={branchId ?? undefined} canManage={canManageOps} canUnlock={canUnlock} />
      )}
      {tab === 'directory' && (
        <DirectoryTab
          branchId={branchId ?? undefined}
          canManageEmployees={canManageEmployees}
          canManageShifts={canManageOps}
          createRequestSeq={createRequestSeq}
        />
      )}
    </div>
  )
}

// ── Tab 1: Daily Attendance ───────────────────────────────────────────────────────────────────────────

interface DraftRow {
  status: AttendanceStatus
  workedHours: string
  overtimeHours: string
  lateMinutes: string
  note: string
}

function DailyAttendanceTab({ branchId, canManage }: { branchId?: number; canManage: boolean }) {
  const toast = useToast()
  const [date, setDate] = useState(todayIso)
  const [board, setBoard] = useState<HrDailyAttendanceBoard | null>(null)
  const [selectedShiftId, setSelectedShiftId] = useState<number | null>(null)
  const [drafts, setDrafts] = useState<Record<number, DraftRow>>({})
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [loading, setLoading] = useState(false)
  const [savingEmpId, setSavingEmpId] = useState<number | null>(null)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!branchId) {
      setBoard(null)
      return
    }
    setLoading(true)
    try {
      const q = new URLSearchParams({ date, branchId: String(branchId) })
      const data = await get<HrDailyAttendanceBoard>(`/hr/attendance?${q}`)
      setBoard(data)
      setError('')
      setSelectedShiftId((prev) => {
        if (prev && data.shifts.some((s) => s.id === prev)) return prev
        return data.shifts.find((s) => s.active)?.id ?? data.shifts[0]?.id ?? null
      })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không tải được bảng điểm danh')
    } finally {
      setLoading(false)
    }
  }, [branchId, date])

  useEffect(() => { void load() }, [load])

  const activeShift = useMemo(
    () => board?.shifts.find((s) => s.id === selectedShiftId) ?? null,
    [board, selectedShiftId],
  )

  useEffect(() => {
    if (!board || !activeShift) return
    const next: Record<number, DraftRow> = {}
    for (const emp of board.employees) {
      const rec = board.records.find((r) => r.employeeId === emp.id && r.shiftId === activeShift.id)
      next[emp.id] = rec
        ? {
            status: rec.status,
            workedHours: String(rec.workedHours),
            overtimeHours: String(rec.overtimeHours),
            lateMinutes: String(rec.lateMinutes),
            note: rec.note ?? '',
          }
        : {
            status: 'PRESENT',
            workedHours: String(activeShift.standardHours),
            overtimeHours: '0',
            lateMinutes: '0',
            note: '',
          }
    }
    setDrafts(next)
  }, [board, activeShift])

  const roleOptions = useMemo(
    () => collectRoleOptions((board?.employees ?? []).map((e) => e.position)),
    [board],
  )

  const visibleEmployees = useMemo(
    () => (board?.employees ?? []).filter((e) => matchesEmployeeFilter(e, query, roleFilter)),
    [board, query, roleFilter],
  )

  if (!branchId) {
    return (
      <section className="ap-empty">
        <UserCheck size={28} />
        <p>Chọn một chi nhánh cụ thể ở thanh <strong>Phạm vi</strong> phía trên để xem bảng điểm danh từng ngày.</p>
      </section>
    )
  }

  const isLocked = board?.period?.status === 'LOCKED'
  const editable = canManage && !isLocked && Boolean(activeShift)

  function updateDraft(empId: number, patch: Partial<DraftRow>) {
    setDrafts((prev) => {
      const stdHours = activeShift?.standardHours ?? 8
      const cur = prev[empId] ?? {
        status: 'PRESENT',
        workedHours: String(stdHours),
        overtimeHours: '0',
        lateMinutes: '0',
        note: '',
      }
      const merged = { ...cur, ...patch }
      if (patch.status && activeShift) {
        if (patch.status === 'PRESENT') {
          merged.lateMinutes = '0'
          merged.workedHours = String(stdHours)
        } else if (patch.status === 'LATE') {
          const mins = Number(merged.lateMinutes) || 0
          merged.workedHours = String(Math.max(0.25, Number((stdHours - mins / 60).toFixed(2))))
        } else if (patch.status === 'HALF_DAY') {
          merged.overtimeHours = '0'
          merged.lateMinutes = '0'
          merged.workedHours = String(Number((stdHours / 2).toFixed(2)))
        } else if (patch.status === 'ABSENT_EXCUSED' || patch.status === 'ABSENT_UNEXCUSED') {
          merged.overtimeHours = '0'
          merged.lateMinutes = '0'
          merged.workedHours = '0'
        }
      } else if (patch.lateMinutes !== undefined && merged.status === 'LATE' && activeShift) {
        const mins = Number(patch.lateMinutes) || 0
        merged.workedHours = String(Math.max(0.25, Number((stdHours - mins / 60).toFixed(2))))
      }
      return { ...prev, [empId]: merged }
    })
  }

  async function saveEmployee(emp: HrEmployeeView, refreshRateSnapshot = false) {
    if (!activeShift || !editable) return
    const d = drafts[emp.id]
    if (!d) return
    const existing = board?.records.find((r) => r.employeeId === emp.id && r.shiftId === activeShift.id)
    const effectiveShiftHours = existing && !refreshRateSnapshot ? existing.shiftStandardHours : activeShift.standardHours
    const effectivePayType = existing && !refreshRateSnapshot ? existing.payTypeSnapshot : emp.payType
    const lateMins = Number(d.lateMinutes) || 0
    const shiftTotalMinutes = Math.round(effectiveShiftHours * 60)
    const workedH = Number(d.workedHours) || 0
    const otH = Number(d.overtimeHours) || 0
    if (d.status === 'LATE' && (lateMins <= 0 || lateMins >= shiftTotalMinutes)) {
      toast(
        lateMins <= 0
          ? 'Trạng thái Đi muộn cần nhập số phút đi muộn > 0'
          : `Số phút đi muộn phải nhỏ hơn thời lượng ca (${shiftTotalMinutes} phút)`,
        true,
      )
      return
    }
    if (d.status === 'HALF_DAY' && !(workedH > 0 && workedH < effectiveShiftHours)) {
      toast(`Giờ làm nửa ca phải lớn hơn 0 và nhỏ hơn ${effectiveShiftHours} giờ chuẩn của ca`, true)
      return
    }
    if ((d.status === 'PRESENT' || d.status === 'LATE') && effectivePayType === 'HOURLY' && otH > 0 && workedH < effectiveShiftHours) {
      toast('Chỉ ghi nhận tăng ca (OT) khi nhân viên làm đủ giờ chuẩn của ca', true)
      return
    }
    setSavingEmpId(emp.id)
    try {
      await put('/hr/attendance', {
        employeeId: emp.id,
        shiftId: activeShift.id,
        workDate: date,
        status: d.status,
        workedHours: d.status === 'ABSENT_EXCUSED' || d.status === 'ABSENT_UNEXCUSED' ? 0 : (workedH > 0 ? workedH : undefined),
        overtimeHours: otH,
        lateMinutes: lateMins,
        note: d.note.trim() || undefined,
        refreshRateSnapshot: refreshRateSnapshot || undefined,
      })
      toast(
        refreshRateSnapshot
          ? `Đã cập nhật và tính lại công theo đơn giá mới cho ${emp.fullName}`
          : `Đã lưu điểm danh cho ${emp.fullName}`,
      )
      await load()
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không lưu được điểm danh', true)
    } finally {
      setSavingEmpId(null)
    }
  }

  async function deleteRecord(recordId: number, empName: string) {
    const ok = await confirmDialog({
      title: `Xóa điểm danh của ${empName}?`,
      message: 'Bản ghi chấm công này sẽ bị xóa khỏi kỳ công hiện tại.',
      confirmLabel: 'Xóa',
    })
    if (!ok) return
    try {
      await del(`/hr/attendance/${recordId}`)
      toast('Đã xóa bản ghi điểm danh')
      await load()
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không xóa được', true)
    }
  }

  async function bulkMarkPresent() {
    if (!activeShift || !editable || bulkBusy) return
    setBulkBusy(true)
    try {
      const res = await post<{ createdCount: number; skippedCount: number }>('/hr/attendance/bulk-present', {
        branchId,
        workDate: date,
        shiftId: activeShift.id,
      })
      toast(`Đã điểm danh đủ ca ${activeShift.name}: thêm ${res.createdCount} nhân viên (bỏ qua ${res.skippedCount} đã chấm).`)
      await load()
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không thể điểm danh hàng loạt', true)
    } finally {
      setBulkBusy(false)
    }
  }

  const recordMap = new Map(
    (board?.records ?? [])
      .filter((r) => activeShift && r.shiftId === activeShift.id)
      .map((r) => [r.employeeId, r]),
  )

  return (
    <section className="ad-panel">
      <div className="ad-panel-head" style={{ gap: 12, flexWrap: 'wrap' }}>
        <div className="ad-row" style={{ flexWrap: 'wrap', gap: 10 }}>
          <label className="ap-filter-label">
            Ngày điểm danh
            <input type="date" aria-label="Ngày điểm danh" value={date} max={todayIso()} onChange={(e) => { if (e.target.value) setDate(e.target.value) }} />
          </label>
          <div className="ad-seg" role="radiogroup" aria-label="Chọn ca làm">
            {(board?.shifts ?? []).map((s) => (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={selectedShiftId === s.id}
                className={selectedShiftId === s.id ? 'is-on' : ''}
                onClick={() => setSelectedShiftId(s.id)}
              >
                {s.name} ({s.startTime.slice(0, 5)}–{s.endTime.slice(0, 5)}){!s.active ? ' · Ngưng' : ''}
              </button>
            ))}
          </div>
        </div>
        <div className="ad-row">
          {editable && activeShift?.active && (board?.employees.length ?? 0) > 0 && (
            <button type="button" disabled={bulkBusy} onClick={() => void bulkMarkPresent()}>
              <CheckCheck size={15} /> {bulkBusy ? 'Đang xử lý…' : 'Đánh dấu tất cả có mặt'}
            </button>
          )}
          <button type="button" className="ap-secondary" onClick={() => void load()}>
            <RefreshCw size={15} /> Làm mới
          </button>
        </div>
      </div>

      <div className="account-filter-bar" style={{ marginBottom: 12 }}>
        <div className="account-search-wrap">
          <span className="account-search-icon"><Search size={14} /></span>
          <input
            type="text"
            className="account-search-input"
            aria-label="Tìm nhân viên điểm danh"
            placeholder="Tìm mã NV, họ tên, vai trò..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="account-filter-group">
          <select
            className="account-select"
            aria-label="Lọc vai trò điểm danh"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
          >
            <option value="">Tất cả vai trò</option>
            {roleOptions.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
        </div>
      </div>

      {isLocked && (
        <div
          role="alert"
          style={{
            padding: '10px 12px',
            marginBottom: 12,
            borderRadius: 8,
            background: '#FEF3C7',
            border: '1px solid #FDE68A',
            fontSize: 13,
            color: '#92400E',
          }}
        >
          <strong><Lock size={14} style={{ verticalAlign: '-2px' }} /> Kỳ công tháng {board?.yearMonth} đã chốt.</strong> Mọi chỉnh sửa điểm danh tạm khóa (liên hệ Chủ chuỗi nếu cần mở khóa).
        </div>
      )}

      {error && <ErrorNotice message={error} onRetry={() => void load()} />}

      <div className="ap-table-wrap">
        <table className="ap-table">
          <thead>
            <tr>
              <th>Mã NV</th>
              <th>Nhân viên</th>
              <th>Hình thức &amp; Đơn giá</th>
              <th>Trạng thái</th>
              <th>Muộn (phút)</th>
              <th>Giờ làm</th>
              <th>OT (giờ)</th>
              <th>Ghi chú</th>
              <th>Ước tính ca</th>
              {editable && <th />}
            </tr>
          </thead>
          <tbody>
            {visibleEmployees.map((emp) => {
              const existing = recordMap.get(emp.id)
              const d = drafts[emp.id]
              const isAbsent = d?.status === 'ABSENT_EXCUSED' || d?.status === 'ABSENT_UNEXCUSED'
              const isHalf = d?.status === 'HALF_DAY'
              const canEditWorkedHours =
                d?.status === 'LATE' || d?.status === 'HALF_DAY' || (d?.status === 'PRESENT' && emp.payType === 'HOURLY')
              const snapshotMismatch = Boolean(
                existing
                && (existing.payTypeSnapshot !== emp.payType
                  || Math.round(existing.rateSnapshot) !== Math.round(emp.baseRate)
                  || Math.round(existing.overtimeMultiplierSnapshot * 100) !== Math.round(emp.overtimeMultiplier * 100)
                  || (activeShift != null && Math.round(existing.shiftStandardHours * 100) !== Math.round(activeShift.standardHours * 100))
                  || (activeShift != null && existing.shiftWorkUnits != null && Math.round(existing.shiftWorkUnits * 100) !== Math.round(activeShift.workUnits * 100))),
              )
              const preview = activeShift && d ? estimateShiftPay(emp, activeShift, d) : null
              return (
                <tr key={emp.id}>
                  <td><code>{emp.code}</code></td>
                  <td>
                    <strong>{emp.fullName}</strong>
                    <small>{emp.position} · {EMPLOYEE_STATUS_LABEL[emp.status]}</small>
                  </td>
                  <td>
                    {vnd(emp.baseRate)}/{emp.payType === 'PER_SHIFT' ? 'ca' : 'giờ'}
                    <small>{EMPLOYEE_PAY_TYPE_LABEL[emp.payType]} · OT {num(emp.overtimeMultiplier)}x</small>
                  </td>
                  <td>
                    {editable ? (
                      <select
                        aria-label={`Trạng thái ${emp.fullName}`}
                        value={d?.status ?? 'PRESENT'}
                        onChange={(e) => updateDraft(emp.id, { status: e.target.value as AttendanceStatus })}
                      >
                        {(Object.keys(ATTENDANCE_STATUS_LABEL) as AttendanceStatus[]).map((st) => (
                          <option key={st} value={st}>{ATTENDANCE_STATUS_LABEL[st]}</option>
                        ))}
                      </select>
                    ) : (
                      existing ? (
                        <span className={`ap-status ${existing.status === 'ABSENT_UNEXCUSED' ? 'pending' : 'active'}`}>
                          {ATTENDANCE_STATUS_LABEL[existing.status]}
                        </span>
                      ) : (
                        <span className="ad-muted">Chưa chấm</span>
                      )
                    )}
                  </td>
                  <td>
                    {editable ? (
                      <input
                        type="number"
                        min={0}
                        max={600}
                        style={{ width: 68 }}
                        aria-label={`Phút muộn ${emp.fullName}`}
                        disabled={d?.status !== 'LATE'}
                        value={d?.lateMinutes ?? '0'}
                        onChange={(e) => updateDraft(emp.id, { lateMinutes: readIntInput(e, { max: 600 }) })}
                      />
                    ) : (
                      existing ? `${existing.lateMinutes}p` : '—'
                    )}
                  </td>
                  <td>
                    {editable ? (
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        max={existing ? existing.shiftStandardHours : (activeShift?.standardHours ?? 24)}
                        style={{ width: 72 }}
                        aria-label={`Giờ làm ${emp.fullName}`}
                        disabled={!canEditWorkedHours}
                        value={d?.workedHours ?? ''}
                        onChange={(e) => updateDraft(emp.id, { workedHours: readDecimalInput(e, { max: existing ? existing.shiftStandardHours : (activeShift?.standardHours ?? 24) }) })}
                      />
                    ) : (
                      existing ? `${num(existing.workedHours)}h` : '—'
                    )}
                  </td>
                  <td>
                    {editable ? (
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        max={12}
                        style={{ width: 68 }}
                        aria-label={`OT ${emp.fullName}`}
                        disabled={isHalf || isAbsent}
                        value={d?.overtimeHours ?? '0'}
                        onChange={(e) => updateDraft(emp.id, { overtimeHours: readDecimalInput(e, { max: 12 }) })}
                      />
                    ) : (
                      existing ? `${num(existing.overtimeHours)}h` : '—'
                    )}
                  </td>
                  <td>
                    {editable ? (
                      <input
                        type="text"
                        placeholder="Ghi chú…"
                        style={{ minWidth: 130 }}
                        aria-label={`Ghi chú ${emp.fullName}`}
                        value={d?.note ?? ''}
                        onChange={(e) => updateDraft(emp.id, { note: e.target.value })}
                      />
                    ) : (
                      existing?.note || '—'
                    )}
                  </td>
                  <td>
                    {existing ? (
                      <>
                        <b>{vnd(existing.totalPayAmount)}</b>
                        <small>
                          {num(existing.workUnits)} công
                          {existing.overtimePayAmount > 0
                            ? ` (${vnd(existing.regularPayAmount)} + OT ${vnd(existing.overtimePayAmount)})`
                            : ''}
                        </small>
                        {snapshotMismatch && (
                          <small style={{ color: '#B45309' }}>
                            Lưu theo {vnd(existing.rateSnapshot)}/{existing.payTypeSnapshot === 'PER_SHIFT' ? 'ca' : 'giờ'}
                          </small>
                        )}
                      </>
                    ) : editable && preview ? (
                      <>
                        <span className="ad-muted">~{vnd(preview.totalPay)}</span>
                        <small className="ad-muted">Tạm tính · {num(preview.workUnits)} công</small>
                      </>
                    ) : (
                      <span className="ad-muted">Chưa chấm</span>
                    )}
                  </td>
                  {editable && (
                    <td>
                      <div className="ad-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="ap-secondary"
                          disabled={savingEmpId === emp.id || (!existing && !activeShift?.active)}
                          onClick={() => void saveEmployee(emp, false)}
                        >
                          {savingEmpId === emp.id ? 'Lưu…' : existing ? 'Cập nhật' : 'Lưu'}
                        </button>
                        {snapshotMismatch && (
                          <button
                            type="button"
                            className="ap-text-button"
                            disabled={savingEmpId === emp.id}
                            onClick={() => void saveEmployee(emp, true)}
                          >
                            Tính lại theo giá mới
                          </button>
                        )}
                        {existing && (
                          <button
                            type="button"
                            className="ap-text-button"
                            aria-label={`Xóa điểm danh ${emp.fullName}`}
                            onClick={() => void deleteRecord(existing.id, emp.fullName)}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              )
            })}
            {!loading && visibleEmployees.length === 0 && (
              <tr>
                <td colSpan={editable ? 10 : 9} className="ad-muted">
                  {(board?.employees.length ?? 0) === 0
                    ? (editable
                      ? <>Chưa có nhân viên hợp lệ vào ngày {formatDateVi(date)}. Bấm <b>Thêm nhân viên</b> để tạo hồ sơ.</>
                      : `Chưa có dữ liệu chấm công ngày ${formatDateVi(date)}.`)
                    : 'Không tìm thấy nhân viên phù hợp với bộ lọc hiện tại.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}

// ── Tab 2: Monthly Timesheet & Lock/Unlock ────────────────────────────────────────────────────────────

function MonthlyTimesheetTab({
  branchId,
  canManage,
  canUnlock,
}: {
  branchId?: number
  canManage: boolean
  canUnlock: boolean
}) {
  const toast = useToast()
  const [yearMonth, setYearMonth] = useState(currentMonthIso)
  const [report, setReport] = useState<HrMonthlyTimesheetReport | null>(null)
  const [detail, setDetail] = useState<HrEmployeeMonthlyDetail | null>(null)
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const q = new URLSearchParams({ yearMonth })
      if (branchId) q.set('branchId', String(branchId))
      setReport(await get<HrMonthlyTimesheetReport>(`/hr/timesheet?${q}`))
      setError('')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không tải được bảng công tháng')
    } finally {
      setLoading(false)
    }
  }, [branchId, yearMonth])

  useEffect(() => { void load() }, [load])

  async function lockPeriod(targetBranchId: number) {
    const ok = await confirmDialog({
      title: `Chốt kỳ công tháng ${yearMonth}?`,
      message: 'Sau khi chốt, mọi chỉnh sửa điểm danh trong tháng này sẽ bị khóa (chỉ Chủ chuỗi mới mở khóa được).',
      confirmLabel: 'Chốt kỳ công',
    })
    if (!ok) return
    try {
      await post('/hr/periods/lock', { branchId: targetBranchId, yearMonth })
      toast(`Đã chốt kỳ công tháng ${yearMonth}`)
      await load()
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không chốt được kỳ công', true)
    }
  }

  async function unlockPeriod(p: HrPeriodView) {
    const reason = await promptDialog({
      title: `Mở khóa kỳ công ${p.branchCode ?? ''} · ${yearMonth}`,
      label: 'Lý do mở khóa (ghi vào Nhật ký hoạt động)',
      minLength: 3,
      confirmLabel: 'Xác nhận mở khóa',
    })
    if (!reason) return
    try {
      await post('/hr/periods/unlock', { branchId: p.branchId, yearMonth, reason })
      toast(`Đã mở khóa kỳ công ${p.branchCode ?? ''} · ${yearMonth}`)
      await load()
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không mở khóa được', true)
    }
  }

  async function openEmployeeDetail(row: HrTimesheetEmployeeRow) {
    try {
      const d = await get<HrEmployeeMonthlyDetail>(`/hr/timesheet/employee/${row.employeeId}?yearMonth=${yearMonth}`)
      setDetail(d)
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không tải được chi tiết nhân viên', true)
    }
  }

  const allRows = report?.rows ?? []
  const roleOptions = useMemo(
    () => collectRoleOptions(allRows.map((r) => r.position)),
    [allRows],
  )
  const filteredRows = useMemo(
    () => allRows.filter((r) => matchesEmployeeFilter(r, query, roleFilter)),
    [allRows, query, roleFilter],
  )
  const periods = report?.periods ?? []

  const displaySummary = useMemo(() => {
    if (!report) return null
    return {
      employeeCount: filteredRows.length,
      totalMarks: filteredRows.reduce(
        (s, r) => s + r.presentCount + r.lateCount + r.halfDayCount + r.absentExcusedCount + r.absentUnexcusedCount,
        0,
      ),
      totalWorkUnits: filteredRows.reduce((s, r) => s + r.totalWorkUnits, 0),
      totalWorkedHours: filteredRows.reduce((s, r) => s + r.totalWorkedHours, 0),
      totalOvertimeHours: filteredRows.reduce((s, r) => s + r.totalOvertimeHours, 0),
      totalLateCount: filteredRows.reduce((s, r) => s + r.lateCount, 0),
      totalLateMinutes: filteredRows.reduce((s, r) => s + r.totalLateMinutes, 0),
      totalEstimatedPay: filteredRows.reduce((s, r) => s + r.totalPayAmount, 0),
    }
  }, [report, filteredRows])

  const headers = [
    'Mã NV', 'Họ tên', 'Chi nhánh', 'Vai trò / Vị trí', 'Hình thức', 'Đơn giá',
    'Ca đủ', 'Đi muộn (lần)', 'Phút muộn', 'Nửa ca', 'Nghỉ có phép', 'Nghỉ không phép',
    'Tổng công', 'Tổng giờ', 'Giờ OT', 'Tiền công thường', 'Tiền OT', 'Tổng ước tính',
  ]
  const exportRows = filteredRows.map((r) => [
    r.code,
    r.fullName,
    r.branchCode ?? '',
    r.position,
    EMPLOYEE_PAY_TYPE_LABEL[r.payType],
    r.baseRate,
    r.presentCount,
    r.lateCount,
    r.totalLateMinutes,
    r.halfDayCount,
    r.absentExcusedCount,
    r.absentUnexcusedCount,
    r.totalWorkUnits,
    r.totalWorkedHours,
    r.totalOvertimeHours,
    r.regularPayAmount,
    r.overtimePayAmount,
    r.totalPayAmount,
  ])

  return (
    <section className="ad-panel">
      <div className="ad-panel-head" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="ad-row" style={{ flexWrap: 'wrap' }}>
          <label className="ap-filter-label">
            Tháng công
            <input
              type="month"
              aria-label="Tháng công"
              value={yearMonth}
              max={currentMonthIso()}
              onChange={(e) => { if (e.target.value) setYearMonth(e.target.value) }}
            />
          </label>
          <button type="button" className="ap-secondary" onClick={() => void load()}>
            <RefreshCw size={15} /> Làm mới
          </button>
        </div>
        <div className="ad-row" style={{ flexWrap: 'wrap' }}>
          {canManage && periods.length === 1 && periods[0].status === 'OPEN' && (
            <button type="button" onClick={() => void lockPeriod(periods[0].branchId)}>
              <Lock size={15} /> Chốt kỳ công {yearMonth}
            </button>
          )}
          <button
            type="button"
            className="ap-secondary"
            disabled={!filteredRows.length}
            onClick={() => downloadCsv(`bang-cong_${yearMonth}`, headers, exportRows)}
          >
            <Download size={15} /> CSV
          </button>
          <button
            type="button"
            className="ap-secondary"
            disabled={!filteredRows.length}
            onClick={() => downloadExcel(`bang-cong_${yearMonth}`, `Cong ${yearMonth}`, headers, exportRows)}
          >
            <FileSpreadsheet size={15} /> Excel
          </button>
        </div>
      </div>

      <div className="account-filter-bar" style={{ marginBottom: 12 }}>
        <div className="account-search-wrap">
          <span className="account-search-icon"><Search size={14} /></span>
          <input
            type="text"
            className="account-search-input"
            aria-label="Tìm nhân viên bảng công"
            placeholder="Tìm mã NV, họ tên, vai trò..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="account-filter-group">
          <select
            className="account-select"
            aria-label="Lọc vai trò bảng công"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
          >
            <option value="">Tất cả vai trò</option>
            {roleOptions.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
        </div>
      </div>

      {periods.length > 0 && (
        <div className="ad-reconcile" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
          {periods.map((p) => (
            <span key={p.branchId} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <strong>{p.branchCode ?? `CN #${p.branchId}`}:</strong>
              <span className={`ap-status ${p.status === 'LOCKED' ? 'pending' : 'active'}`}>
                {p.status === 'LOCKED' ? `Đã chốt ${dayTime(p.lockedAt ?? undefined)}` : 'Đang mở'}
              </span>
              {p.status === 'LOCKED' && canUnlock && (
                <button type="button" className="ap-text-button" onClick={() => void unlockPeriod(p)}>
                  <Unlock size={13} /> Mở khóa
                </button>
              )}
              {p.reopenReason && p.status === 'OPEN' && (
                <small className="ad-muted">(Mở lại: {p.reopenReason})</small>
              )}
            </span>
          ))}
        </div>
      )}

      {displaySummary && (
        <div className="ad-reconcile" style={{ marginBottom: 12 }}>
          <span>Nhân sự: <b>{displaySummary.employeeCount}</b></span>
          <span>Tổng lượt chấm: <b>{displaySummary.totalMarks}</b></span>
          <span>Tổng công: <b>{num(displaySummary.totalWorkUnits)}</b> ({num(displaySummary.totalWorkedHours)}h)</span>
          <span>OT: <b>{num(displaySummary.totalOvertimeHours)}h</b></span>
          <span>Đi muộn: <b>{displaySummary.totalLateCount} lần</b> ({displaySummary.totalLateMinutes}p)</span>
          <span>Quỹ lương ước tính: <b>{vnd(displaySummary.totalEstimatedPay)}</b></span>
        </div>
      )}

      {error && <ErrorNotice message={error} onRetry={() => void load()} />}

      <div className="ap-table-wrap">
        <table className="ap-table ad-num">
          <thead>
            <tr>
              <th className="is-left">Mã NV</th>
              <th className="is-left">Họ tên</th>
              {!branchId && <th className="is-left">CN</th>}
              <th className="is-left">Trả công</th>
              <th>Đủ ca</th>
              <th>Muộn</th>
              <th>Nửa ca</th>
              <th>Nghỉ P / KP</th>
              <th>Tổng công</th>
              <th>Giờ làm</th>
              <th>Giờ OT</th>
              <th>Công thường</th>
              <th>Tiền OT</th>
              <th>Tổng ước tính</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {filteredRows.map((r) => (
              <tr key={r.employeeId}>
                <td className="is-left"><code>{r.code}</code></td>
                <td className="is-left">
                  <strong>{r.fullName}</strong>
                  <small>{r.position}{r.status === 'TERMINATED' ? ' · Đã nghỉ việc' : ''}</small>
                </td>
                {!branchId && <td className="is-left">{r.branchCode}</td>}
                <td className="is-left">
                  {vnd(r.baseRate)}/{r.payType === 'PER_SHIFT' ? 'ca' : 'giờ'}
                  <small>{EMPLOYEE_PAY_TYPE_LABEL[r.payType]} · OT {num(r.overtimeMultiplier)}x</small>
                </td>
                <td>{r.presentCount}</td>
                <td>{r.lateCount}{r.totalLateMinutes > 0 ? <small>{r.totalLateMinutes}p</small> : null}</td>
                <td>{r.halfDayCount}</td>
                <td>{r.absentExcusedCount} / {r.absentUnexcusedCount}</td>
                <td><b>{num(r.totalWorkUnits)}</b></td>
                <td>{num(r.totalWorkedHours)}h</td>
                <td>{num(r.totalOvertimeHours)}h</td>
                <td>{vnd(r.regularPayAmount)}</td>
                <td>{vnd(r.overtimePayAmount)}</td>
                <td><b>{vnd(r.totalPayAmount)}</b></td>
                <td>
                  <button type="button" className="ap-text-button" onClick={() => void openEmployeeDetail(r)}>
                    Chi tiết
                  </button>
                </td>
              </tr>
            ))}
            {!loading && filteredRows.length === 0 && (
              <tr>
                <td colSpan={branchId ? 14 : 15} className="ad-muted">
                  {allRows.length === 0
                    ? `Chưa có dữ liệu nhân sự trong tháng ${yearMonth}.`
                    : 'Không có nhân viên nào khớp bộ lọc tìm kiếm / vai trò.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {detail && (
        <div className="account-modal-backdrop" role="presentation" onClick={() => setDetail(null)}>
          <div className="account-modal" role="dialog" aria-modal="true" style={{ width: 820 }} onClick={(e) => e.stopPropagation()}>
            <div className="account-modal-header" style={{ marginBottom: 12 }}>
              <div className="account-modal-header-left">
                <div className="account-modal-icon-badge blue">
                  <Clock size={20} />
                </div>
                <div>
                  <h2 className="account-modal-title">Chi tiết công {detail.yearMonth} · {detail.employee.fullName}</h2>
                  <p className="account-modal-subtitle">
                    {detail.employee.code} · {detail.employee.position} · {vnd(detail.employee.baseRate)}/{detail.employee.payType === 'PER_SHIFT' ? 'ca' : 'giờ'} (OT {num(detail.employee.overtimeMultiplier)}x)
                  </p>
                </div>
              </div>
              <button type="button" className="account-modal-close" aria-label="Đóng" onClick={() => setDetail(null)}><X size={18} /></button>
            </div>
            <div className="ad-reconcile" style={{ marginBottom: 12 }}>
              <span>Tổng công: <b>{num(detail.summary.totalWorkUnits)}</b></span>
              <span>Giờ làm: <b>{num(detail.summary.totalWorkedHours)}h</b></span>
              <span>OT: <b>{num(detail.summary.totalOvertimeHours)}h</b></span>
              <span>Công thường: <b>{vnd(detail.summary.regularPayAmount)}</b></span>
              <span>Tiền OT: <b>{vnd(detail.summary.overtimePayAmount)}</b></span>
              <span>Tổng ước tính: <b>{vnd(detail.summary.totalPayAmount)}</b></span>
            </div>
            <div className="ap-table-wrap">
              <table className="ap-table ad-num">
                <thead>
                  <tr>
                    <th className="is-left">Ngày</th>
                    <th className="is-left">Ca</th>
                    <th className="is-left">Trạng thái</th>
                    <th>Công</th>
                    <th>Giờ</th>
                    <th>OT</th>
                    <th>Muộn</th>
                    <th className="is-left">Đơn giá áp dụng</th>
                    <th>Thành tiền</th>
                    <th className="is-left">Ghi chú</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.records.map((rec) => (
                    <tr key={rec.id}>
                      <td className="is-left">{formatDateVi(rec.workDate)}</td>
                      <td className="is-left">{rec.shiftName}</td>
                      <td className="is-left">{ATTENDANCE_STATUS_LABEL[rec.status]}</td>
                      <td>{num(rec.workUnits)}</td>
                      <td>{num(rec.workedHours)}h</td>
                      <td>{num(rec.overtimeHours)}h</td>
                      <td>{rec.lateMinutes > 0 ? `${rec.lateMinutes}p` : '—'}</td>
                      <td className="is-left">
                        {vnd(rec.rateSnapshot)}/{rec.payTypeSnapshot === 'PER_SHIFT' ? 'ca' : 'giờ'}
                        <small>OT {num(rec.overtimeMultiplierSnapshot)}x</small>
                      </td>
                      <td>
                        <b>{vnd(rec.totalPayAmount)}</b>
                        {rec.overtimePayAmount > 0 && (
                          <small>{vnd(rec.regularPayAmount)} + OT {vnd(rec.overtimePayAmount)}</small>
                        )}
                      </td>
                      <td className="is-left">{rec.note || '—'}</td>
                    </tr>
                  ))}
                  {detail.records.length === 0 && (
                    <tr><td colSpan={10} className="ad-muted">Không có dòng chấm công nào trong tháng này.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

// ── Tab 3: Employee Directory & Work Shifts ───────────────────────────────────────────────────────────

function DirectoryTab({
  branchId,
  canManageEmployees,
  canManageShifts,
  createRequestSeq,
}: {
  branchId?: number
  canManageEmployees: boolean
  canManageShifts: boolean
  createRequestSeq: number
}) {
  const toast = useToast()
  const { branches } = useAuth()
  const [employees, setEmployees] = useState<HrEmployeeView[]>([])
  const [shifts, setShifts] = useState<HrWorkShiftView[]>([])
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState<EmployeeStatus | 'ALL'>('ALL')
  const [error, setError] = useState('')

  // Employee modal state
  const [empModalOpen, setEmpModalOpen] = useState(false)
  const [editingEmp, setEditingEmp] = useState<HrEmployeeView | null>(null)
  const [targetBranchId, setTargetBranchId] = useState<number | ''>(branchId ?? '')
  const [code, setCode] = useState('')
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [selectedPosition, setSelectedPosition] = useState<string>(EMPLOYEE_ROLES[0])
  const [customPosition, setCustomPosition] = useState('')
  const [payType, setPayType] = useState<EmployeePayType>('PER_SHIFT')
  const [baseRate, setBaseRate] = useState('220000')
  const [otMult, setOtMult] = useState('1.5')
  const [hireDate, setHireDate] = useState(todayIso)
  const [empStatus, setEmpStatus] = useState<EmployeeStatus>('ACTIVE')
  const [terminatedAt, setTerminatedAt] = useState('')
  const [portalEnabled, setPortalEnabled] = useState(true)
  const [initialPassword, setInitialPassword] = useState('')
  const [showInitialPassword, setShowInitialPassword] = useState(false)
  const [notes, setNotes] = useState('')
  const [empFormErr, setEmpFormErr] = useState('')
  const [savingEmp, setSavingEmp] = useState(false)

  // Reset portal password modal
  const [pwTarget, setPwTarget] = useState<HrEmployeeView | null>(null)
  const [newPortalPw, setNewPortalPw] = useState('')
  const [showResetPw, setShowResetPw] = useState(false)
  const [pwPortalOn, setPwPortalOn] = useState(true)
  const [pwErr, setPwErr] = useState('')
  const [savingPw, setSavingPw] = useState(false)

  // Shift modal
  const [shiftModalOpen, setShiftModalOpen] = useState(false)
  const [editingShift, setEditingShift] = useState<HrWorkShiftView | null>(null)
  const [shiftName, setShiftName] = useState('')
  const [startTime, setStartTime] = useState('07:00')
  const [endTime, setEndTime] = useState('14:00')
  const [standardHours, setStandardHours] = useState('7')
  const [workUnits, setWorkUnits] = useState('1')
  const [shiftActive, setShiftActive] = useState(true)
  const [shiftErr, setShiftErr] = useState('')
  const [savingShift, setSavingShift] = useState(false)

  const load = useCallback(async () => {
    try {
      const q = branchId ? `?branchId=${branchId}` : ''
      const [eList, sList] = await Promise.all([
        get<HrEmployeeView[]>(`/hr/employees${q}`),
        get<HrWorkShiftView[]>(`/hr/shifts${q}`),
      ])
      setEmployees(eList)
      setShifts(sList)
      setError('')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không tải được danh sách nhân sự')
    }
  }, [branchId])

  useEffect(() => { void load() }, [load])

  const roleOptions = useMemo(
    () => collectRoleOptions(employees.map((e) => e.position)),
    [employees],
  )

  const filteredEmployees = useMemo(() => {
    return employees
      .filter((e) => statusFilter === 'ALL' || e.status === statusFilter)
      .filter((e) => matchesEmployeeFilter(e, query, roleFilter))
  }, [employees, query, roleFilter, statusFilter])

  const openCreateEmployee = useCallback(() => {
    setEditingEmp(null)
    const fallbackBranch = branchId ?? branches.find((b) => b.status === 'ACTIVE')?.id ?? branches[0]?.id ?? ''
    setTargetBranchId(fallbackBranch)
    setCode('')
    setFullName('')
    setPhone('')
    setSelectedPosition(EMPLOYEE_ROLES[0])
    setCustomPosition('')
    setPayType('PER_SHIFT')
    setBaseRate('220000')
    setOtMult('1.5')
    setHireDate(todayIso())
    setEmpStatus('ACTIVE')
    setTerminatedAt('')
    setPortalEnabled(true)
    setInitialPassword('')
    setShowInitialPassword(false)
    setNotes('')
    setEmpFormErr('')
    setEmpModalOpen(true)
  }, [branchId, branches])

  const handledCreateSeqRef = useRef(0)
  useEffect(() => {
    if (createRequestSeq > handledCreateSeqRef.current && canManageEmployees) {
      handledCreateSeqRef.current = createRequestSeq
      openCreateEmployee()
    }
  }, [createRequestSeq, canManageEmployees, openCreateEmployee])

  function openEditEmployee(e: HrEmployeeView) {
    setEditingEmp(e)
    setTargetBranchId(e.branchId)
    setCode(e.code)
    setFullName(e.fullName)
    setPhone(e.phone ?? '')
    const matchedPreset = EMPLOYEE_ROLES.find((r) => r.toLowerCase() === e.position.trim().toLowerCase())
    if (matchedPreset) {
      setSelectedPosition(matchedPreset)
      setCustomPosition('')
    } else {
      setSelectedPosition(CUSTOM_ROLE_VALUE)
      setCustomPosition(e.position)
    }
    setPayType(e.payType)
    setBaseRate(String(e.baseRate))
    setOtMult(String(e.overtimeMultiplier))
    setHireDate(e.hireDate)
    setEmpStatus(e.status)
    setTerminatedAt(e.terminatedAt ?? '')
    setPortalEnabled(e.portalEnabled)
    setInitialPassword('')
    setShowInitialPassword(false)
    setNotes(e.notes ?? '')
    setEmpFormErr('')
    setEmpModalOpen(true)
  }

  async function saveEmployeeForm(ev: FormEvent) {
    ev.preventDefault()
    if (savingEmp) return
    const resolvedPosition = selectedPosition === CUSTOM_ROLE_VALUE ? customPosition.trim() : selectedPosition.trim()
    const resolvedBranchId = editingEmp ? editingEmp.branchId : (branchId ?? (typeof targetBranchId === 'number' ? targetBranchId : undefined))
    if (!resolvedBranchId) {
      setEmpFormErr('Vui lòng chọn chi nhánh làm việc cho nhân viên.')
      return
    }
    if (!fullName.trim()) {
      setEmpFormErr('Vui lòng nhập họ và tên nhân viên.')
      return
    }
    if (resolvedPosition.length < 2) {
      setEmpFormErr('Vui lòng chọn hoặc nhập vai trò / vị trí làm việc (ít nhất 2 ký tự).')
      return
    }
    const rawPhone = phone.trim()
    if (rawPhone && !isValidVnPhone(rawPhone)) {
      setEmpFormErr(VN_PHONE_ERROR)
      return
    }
    const cleanPhone = rawPhone ? normalizeVnPhone(rawPhone) : undefined
    const rateNum = Number(baseRate)
    if (baseRate.trim() === '' || !Number.isFinite(rateNum) || rateNum < 0) {
      setEmpFormErr('Đơn giá công phải lớn hơn hoặc bằng 0.')
      return
    }
    const otNum = otMult.trim() === '' ? 1.5 : Number(otMult)
    if (!Number.isFinite(otNum) || otNum < 1 || otNum > 5) {
      setEmpFormErr('Hệ số tăng ca (OT) phải từ 1.0 đến 5.0.')
      return
    }
    if (!hireDate) {
      setEmpFormErr('Vui lòng chọn ngày vào làm.')
      return
    }
    const resolvedTerminated = empStatus === 'TERMINATED' ? (terminatedAt || todayIso()) : undefined
    if (resolvedTerminated && resolvedTerminated < hireDate) {
      setEmpFormErr('Ngày nghỉ việc không được trước ngày vào làm.')
      return
    }
    if (initialPassword.trim()) {
      const prob = passwordProblem(initialPassword, code.trim() || fullName.trim())
      if (prob) {
        setEmpFormErr(prob)
        return
      }
    } else if (portalEnabled && (!editingEmp || !editingEmp.hasPassword)) {
      setEmpFormErr('Vui lòng nhập mật khẩu ban đầu để nhân viên đăng nhập /nhan-vien')
      return
    }

    setSavingEmp(true)
    setEmpFormErr('')
    try {
      const payload = {
        branchId: resolvedBranchId,
        code: editingEmp ? undefined : (code.trim() || undefined),
        fullName: fullName.trim(),
        phone: cleanPhone,
        position: resolvedPosition,
        payType,
        baseRate: rateNum,
        overtimeMultiplier: otNum,
        hireDate,
        terminatedAt: resolvedTerminated,
        status: empStatus,
        portalEnabled,
        initialPassword: initialPassword.trim() || undefined,
        notes: notes.trim() || undefined,
      }
      if (editingEmp) {
        await put(`/hr/employees/${editingEmp.id}`, payload)
        toast('Đã cập nhật hồ sơ nhân viên')
      } else {
        await post('/hr/employees', payload)
        toast('Đã thêm nhân viên mới')
      }
      setEmpModalOpen(false)
      await load()
    } catch (e) {
      setEmpFormErr(e instanceof ApiError ? e.message : 'Không lưu được hồ sơ nhân viên')
    } finally {
      setSavingEmp(false)
    }
  }

  async function deleteEmployee(e: HrEmployeeView) {
    const ok = await confirmDialog({
      title: `Xóa hồ sơ ${e.fullName}?`,
      message: `Xóa vĩnh viễn nhân viên ${e.code}. Nếu nhân viên đã có dữ liệu chấm công, hệ thống sẽ giữ lại lịch sử lương và gợi ý chuyển sang Đã nghỉ việc.`,
      confirmLabel: 'Xóa hồ sơ',
    })
    if (!ok) return
    try {
      await del(`/hr/employees/${e.id}`)
      toast(`Đã xóa hồ sơ nhân viên ${e.fullName}`)
      await load()
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && (e.status !== 'TERMINATED' || e.portalEnabled)) {
        const archive = await confirmDialog({
          title: 'Không thể xóa vĩnh viễn nhân viên đã có chấm công',
          message: `${err.message} Bạn có muốn chuyển ${e.fullName} sang trạng thái "Đã nghỉ việc" và tắt cổng tra cứu /nhan-vien ngay không?`,
          confirmLabel: 'Chuyển sang Đã nghỉ việc',
        })
        if (!archive) return
        try {
          const today = todayIso()
          await put(`/hr/employees/${e.id}`, {
            branchId: e.branchId,
            fullName: e.fullName,
            phone: e.phone || undefined,
            position: e.position,
            payType: e.payType,
            baseRate: e.baseRate,
            overtimeMultiplier: e.overtimeMultiplier,
            hireDate: e.hireDate,
            terminatedAt: e.terminatedAt ?? (today >= e.hireDate ? today : e.hireDate),
            status: 'TERMINATED',
            portalEnabled: false,
            notes: e.notes || undefined,
          })
          toast(`Đã chuyển ${e.fullName} sang Đã nghỉ việc và tắt cổng tra cứu`)
          await load()
        } catch (archiveErr) {
          toast(archiveErr instanceof ApiError ? archiveErr.message : 'Không cập nhật được trạng thái nghỉ việc', true)
        }
        return
      }
      toast(err instanceof ApiError ? err.message : 'Không xóa được hồ sơ nhân viên', true)
    }
  }

  async function togglePortalAccess(e: HrEmployeeView) {
    if (!e.portalEnabled && !e.hasPassword) {
      setPwTarget(e)
      setNewPortalPw('')
      setShowResetPw(false)
      setPwPortalOn(true)
      setPwErr('')
      toast('Nhân viên chưa có mật khẩu. Vui lòng đặt mật khẩu ban đầu để mở cổng /nhan-vien')
      return
    }
    const nextEnabled = !e.portalEnabled
    const ok = await confirmDialog({
      title: nextEnabled ? `Mở quyền truy cập ${e.fullName}?` : `Đóng quyền truy cập ${e.fullName}?`,
      message: nextEnabled
        ? `Nhân viên ${e.code} sẽ được đăng nhập lại cổng tra cứu bảng công /nhan-vien.`
        : `Nhân viên ${e.code} sẽ bị đăng xuất khỏi cổng /nhan-vien ngay lập tức và không thể tự tra cứu công/lương.`,
      confirmLabel: nextEnabled ? 'Mở cổng' : 'Đóng quyền',
    })
    if (!ok) return
    try {
      await put(`/hr/employees/${e.id}`, {
        branchId: e.branchId,
        fullName: e.fullName,
        phone: e.phone || undefined,
        position: e.position,
        payType: e.payType,
        baseRate: e.baseRate,
        overtimeMultiplier: e.overtimeMultiplier,
        hireDate: e.hireDate,
        terminatedAt: e.status === 'TERMINATED' ? (e.terminatedAt ?? todayIso()) : undefined,
        status: e.status,
        portalEnabled: nextEnabled,
        notes: e.notes || undefined,
      })
      toast(
        nextEnabled
          ? `Đã mở lại quyền truy cập cổng /nhan-vien cho ${e.fullName}`
          : `Đã đóng quyền truy cập cổng /nhan-vien cho ${e.fullName}`,
      )
      await load()
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Không cập nhật được quyền truy cập', true)
    }
  }

  async function submitResetPassword(ev: FormEvent) {
    ev.preventDefault()
    if (!pwTarget || savingPw) return
    const prob = passwordProblem(newPortalPw, pwTarget.code)
    if (prob) {
      setPwErr(prob)
      return
    }
    setSavingPw(true)
    setPwErr('')
    try {
      await put(`/hr/employees/${pwTarget.id}/portal-password`, {
        newPassword: newPortalPw,
        portalEnabled: pwPortalOn,
      })
      toast(`Đã đặt lại mật khẩu tra cứu cho ${pwTarget.fullName}`)
      setPwTarget(null)
      await load()
    } catch (e) {
      setPwErr(e instanceof ApiError ? e.message : 'Không đặt lại được mật khẩu')
    } finally {
      setSavingPw(false)
    }
  }

  function openCreateShift() {
    setEditingShift(null)
    setShiftName('')
    setStartTime('07:00')
    setEndTime('14:00')
    setStandardHours('7')
    setWorkUnits('1')
    setShiftActive(true)
    setShiftErr('')
    setShiftModalOpen(true)
  }

  function openEditShift(s: HrWorkShiftView) {
    setEditingShift(s)
    setShiftName(s.name)
    setStartTime(s.startTime.slice(0, 5))
    setEndTime(s.endTime.slice(0, 5))
    setStandardHours(String(s.standardHours))
    setWorkUnits(String(s.workUnits))
    setShiftActive(s.active)
    setShiftErr('')
    setShiftModalOpen(true)
  }

  async function saveShift(ev: FormEvent) {
    ev.preventDefault()
    if (savingShift) return
    setSavingShift(true)
    setShiftErr('')
    try {
      const payload = {
        branchId,
        name: shiftName.trim(),
        startTime,
        endTime,
        standardHours: Number(standardHours) || 0,
        workUnits: Number(workUnits) || 1,
        active: shiftActive,
      }
      if (editingShift) {
        await put(`/hr/shifts/${editingShift.id}`, payload)
        toast('Đã cập nhật ca làm')
      } else {
        await post('/hr/shifts', payload)
        toast('Đã tạo ca làm mới')
      }
      setShiftModalOpen(false)
      await load()
    } catch (e) {
      setShiftErr(e instanceof ApiError ? e.message : 'Không lưu được ca làm')
    } finally {
      setSavingShift(false)
    }
  }

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {error && <ErrorNotice message={error} onRetry={() => void load()} />}

      <div>
        <div className="account-filter-bar">
          <div className="account-search-wrap">
            <span className="account-search-icon">
              <Search size={14} />
            </span>
            <input
              type="text"
              className="account-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm mã NV, họ tên, SĐT, vai trò..."
              aria-label="Tìm nhân viên"
            />
          </div>

          <div className="account-filter-group">
            <select
              className="account-select"
              aria-label="Lọc theo vai trò"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="">Tất cả vai trò</option>
              {roleOptions.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>

            <select
              className="account-select"
              aria-label="Lọc trạng thái nhân viên"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as EmployeeStatus | 'ALL')}
            >
              <option value="ALL">Tất cả trạng thái</option>
              <option value="ACTIVE">Đang làm</option>
              <option value="ON_LEAVE">Tạm nghỉ</option>
              <option value="TERMINATED">Đã nghỉ việc</option>
            </select>
          </div>
        </div>

        <div className="account-card">
          <div className="account-table-wrap">
            <table className="account-table">
              <thead>
                <tr>
                  <th className="account-th">NHÂN VIÊN</th>
                  {!branchId && <th className="account-th">CHI NHÁNH</th>}
                  <th className="account-th">VAI TRÒ / VỊ TRÍ</th>
                  <th className="account-th">CÁCH TÍNH &amp; ĐƠN GIÁ</th>
                  <th className="account-th">NGÀY VÀO</th>
                  <th className="account-th">TRẠNG THÁI</th>
                  <th className="account-th">CỔNG /NHAN-VIEN</th>
                  {canManageEmployees && <th className="account-th">THAO TÁC</th>}
                </tr>
              </thead>
              <tbody className="account-tbody">
                {filteredEmployees.map((e) => {
                  const initial = (e.fullName || e.code || 'N').charAt(0).toUpperCase()
                  const badgeClass = positionBadgeClass(e.position)
                  return (
                    <tr key={e.id}>
                      <td className="account-td">
                        <div className="account-user-cell">
                          <div className="account-avatar" style={{ backgroundColor: avatarBg(e.fullName) }}>
                            {initial}
                          </div>
                          <div className="account-user-meta">
                            <span className="account-user-name" title={e.fullName}>{e.fullName}</span>
                            <span className="account-user-username">
                              {e.code}{e.phone ? ` · ${e.phone}` : ''}
                            </span>
                          </div>
                        </div>
                      </td>
                      {!branchId && <td className="account-td account-branch-cell">{e.branchCode}</td>}
                      <td className="account-td">
                        <span className={`account-role-badge ${badgeClass}`}>{e.position}</span>
                      </td>
                      <td className="account-td">
                        <div className="account-contact-cell">
                          <span className="account-contact-phone">
                            {vnd(e.baseRate)}/{e.payType === 'PER_SHIFT' ? 'ca' : 'giờ'}
                          </span>
                          <span className="account-contact-email">
                            {EMPLOYEE_PAY_TYPE_LABEL[e.payType]} · OT {num(e.overtimeMultiplier)}x
                          </span>
                        </div>
                      </td>
                      <td className="account-td account-date-cell">
                        <div className="account-contact-cell">
                          <span>{formatDateVi(e.hireDate)}</span>
                          {e.terminatedAt && <span className="account-contact-email">Nghỉ: {formatDateVi(e.terminatedAt)}</span>}
                        </div>
                      </td>
                      <td className="account-td">
                        {e.status === 'ACTIVE' ? (
                          <span className="account-status-badge account-status-active">
                            <span className="account-status-dot" /> {EMPLOYEE_STATUS_LABEL.ACTIVE}
                          </span>
                        ) : e.status === 'TERMINATED' ? (
                          <span className="account-status-badge account-status-locked">
                            <span className="account-status-dot" /> {EMPLOYEE_STATUS_LABEL.TERMINATED}
                          </span>
                        ) : (
                          <span className="account-status-badge" style={{ color: '#D97706' }}>
                            <span className="account-status-dot" style={{ backgroundColor: '#D97706' }} /> {EMPLOYEE_STATUS_LABEL.ON_LEAVE}
                          </span>
                        )}
                      </td>
                      <td className="account-td">
                        <div className="account-contact-cell">
                          <span className={`ap-status ${e.portalEnabled ? 'active' : ''}`} style={{ width: 'fit-content' }}>
                            {e.portalEnabled ? 'Đang bật' : 'Tắt'}
                          </span>
                          {e.lastLoginAt && <span className="account-contact-email">Xem: {dayTime(e.lastLoginAt)}</span>}
                        </div>
                      </td>
                      {canManageEmployees && (
                        <td className="account-td">
                          <div className="account-actions">
                            <button
                              type="button"
                              className="account-action-btn edit"
                              title="Sửa hồ sơ nhân viên"
                              aria-label={`Sửa ${e.fullName}`}
                              onClick={() => openEditEmployee(e)}
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              type="button"
                              className="account-action-btn password"
                              title="Đặt lại mật khẩu /nhan-vien"
                              aria-label={`Mật khẩu ${e.fullName}`}
                              onClick={() => {
                                setPwTarget(e)
                                setNewPortalPw('')
                                setShowResetPw(false)
                                setPwPortalOn(true)
                                setPwErr('')
                              }}
                            >
                              <KeyRound size={13} />
                            </button>
                            <button
                              type="button"
                              className={`account-action-btn ${e.portalEnabled ? 'lock' : 'unlock'}`}
                              title={e.portalEnabled ? 'Đóng quyền truy cập cổng /nhan-vien' : 'Mở quyền truy cập cổng /nhan-vien'}
                              aria-label={e.portalEnabled ? `Đóng quyền truy cập ${e.fullName}` : `Mở quyền truy cập ${e.fullName}`}
                              onClick={() => void togglePortalAccess(e)}
                            >
                              {e.portalEnabled ? <Lock size={13} /> : <Unlock size={13} />}
                            </button>
                            <button
                              type="button"
                              className="account-action-btn delete"
                              title="Xóa hồ sơ nhân viên"
                              aria-label={`Xóa ${e.fullName}`}
                              onClick={() => void deleteEmployee(e)}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  )
                })}
                {filteredEmployees.length === 0 && (
                  <tr>
                    <td colSpan={branchId ? 7 : 8} className="account-empty">
                      {employees.length === 0
                        ? 'Chưa có hồ sơ nhân viên nào. Bấm "+ Thêm nhân viên" ở góc phải để thêm.'
                        : 'Không tìm thấy nhân viên phù hợp với từ khóa hoặc vai trò đã chọn.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="account-card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '12px 16px',
            borderBottom: '1px solid #E2E8F0',
            backgroundColor: '#F8FAFC',
          }}
        >
          <strong style={{ fontSize: 13.5, color: '#0F172A' }}>Khung ca làm mẫu ({shifts.length})</strong>
          {canManageShifts && branchId && (
            <button
              type="button"
              className="account-btn-cancel"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', fontSize: 12.5 }}
              onClick={openCreateShift}
            >
              <Plus size={14} /> Thêm ca mẫu
            </button>
          )}
        </div>
        <div className="account-table-wrap">
          <table className="account-table">
            <thead>
              <tr>
                {!branchId && <th className="account-th">CN</th>}
                <th className="account-th">TÊN CA</th>
                <th className="account-th">GIỜ LÀM</th>
                <th className="account-th">GIỜ CHUẨN</th>
                <th className="account-th">SỐ CÔNG CHUẨN</th>
                <th className="account-th">TRẠNG THÁI</th>
                {canManageShifts && <th className="account-th">THAO TÁC</th>}
              </tr>
            </thead>
            <tbody className="account-tbody">
              {shifts.map((s) => (
                <tr key={s.id}>
                  {!branchId && <td className="account-td account-branch-cell">{s.branchCode}</td>}
                  <td className="account-td"><strong>{s.name}</strong></td>
                  <td className="account-td account-date-cell">{s.startTime.slice(0, 5)} – {s.endTime.slice(0, 5)}</td>
                  <td className="account-td">{num(s.standardHours)} giờ</td>
                  <td className="account-td">{num(s.workUnits)} công</td>
                  <td className="account-td">
                    <span className={`ap-status ${s.active ? 'active' : ''}`}>
                      {s.active ? 'Đang dùng' : 'Đã ngưng'}
                    </span>
                  </td>
                  {canManageShifts && (
                    <td className="account-td">
                      <button
                        type="button"
                        className="account-action-btn edit"
                        title="Sửa ca làm"
                        aria-label={`Sửa ca ${s.name}`}
                        onClick={() => openEditShift(s)}
                      >
                        <Pencil size={13} />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {empModalOpen && (
        <div className="account-modal-backdrop" role="presentation" onClick={() => !savingEmp && setEmpModalOpen(false)}>
          <form
            className="account-modal account-modal-wide"
            onClick={(e) => e.stopPropagation()}
            onSubmit={saveEmployeeForm}
            noValidate
          >
            <div className="account-modal-header">
              <div className="account-modal-header-left">
                <div className="account-modal-icon-badge blue">
                  <Users size={20} />
                </div>
                <div>
                  <h3 className="account-modal-title">
                    {editingEmp ? `Sửa hồ sơ nhân viên · ${editingEmp.code}` : 'Thêm nhân viên mới'}
                  </h3>
                  <p className="account-modal-subtitle">
                    {editingEmp
                      ? 'Cập nhật vai trò, đơn giá công, trạng thái làm việc và quyền cổng /nhan-vien'
                      : 'Tạo hồ sơ nhân sự đi làm thực tế tại chi nhánh (tách biệt với tài khoản máy trạm)'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="account-modal-close"
                aria-label="Đóng"
                onClick={() => !savingEmp && setEmpModalOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            {empFormErr && (
              <div className="account-form-error" role="alert">
                <AlertCircle size={15} /> {empFormErr}
              </div>
            )}

            <div className="account-form-row">
              {!editingEmp && !branchId && (
                <div className="account-form-group">
                  <label className="account-form-label" htmlFor="hr-emp-branch">
                    Chi nhánh làm việc <span className="account-form-label-required">*</span>
                  </label>
                  <select
                    id="hr-emp-branch"
                    aria-label="Chi nhánh làm việc"
                    className="account-form-input"
                    value={targetBranchId}
                    onChange={(e) => setTargetBranchId(e.target.value ? Number(e.target.value) : '')}
                  >
                    <option value="">-- Chọn chi nhánh --</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>{b.code} · {b.name}</option>
                    ))}
                  </select>
                </div>
              )}
              {!editingEmp && (
                <div className="account-form-group">
                  <label className="account-form-label" htmlFor="hr-emp-code">
                    Mã nhân viên (bỏ trống tự sinh)
                  </label>
                  <input
                    id="hr-emp-code"
                    className="account-form-input"
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="VD: NV-CN01-001"
                  />
                </div>
              )}

              <div className="account-form-group">
                <label className="account-form-label" htmlFor="hr-emp-name">
                  Họ và tên <span className="account-form-label-required">*</span>
                </label>
                <input
                  id="hr-emp-name"
                  className="account-form-input"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ví dụ: Nguyễn Văn A"
                />
              </div>

              <div className="account-form-group">
                <label className="account-form-label" htmlFor="hr-emp-phone">
                  Số điện thoại
                </label>
                <input
                  id="hr-emp-phone"
                  className="account-form-input"
                  type="tel"
                  maxLength={15}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="09xxxxxxxx"
                />
              </div>

              <div className="account-form-group">
                <label className="account-form-label" htmlFor="hr-emp-role">
                  Vai trò / Vị trí <span className="account-form-label-required">*</span>
                </label>
                <select
                  id="hr-emp-role"
                  aria-label="Vai trò / Vị trí"
                  className="account-form-input"
                  value={selectedPosition}
                  onChange={(e) => setSelectedPosition(e.target.value)}
                >
                  {EMPLOYEE_ROLES.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                  <option value={CUSTOM_ROLE_VALUE}>Khác (nhập tay)...</option>
                </select>
              </div>

              {editingEmp && (
                <div className="account-form-group">
                  <label className="account-form-label" htmlFor="hr-emp-status">Trạng thái</label>
                  <select
                    id="hr-emp-status"
                    className="account-form-input"
                    value={empStatus}
                    onChange={(e) => {
                      const next = e.target.value as EmployeeStatus
                      setEmpStatus(next)
                      if (next === 'TERMINATED') setPortalEnabled(false)
                    }}
                  >
                    <option value="ACTIVE">Đang làm</option>
                    <option value="ON_LEAVE">Tạm nghỉ</option>
                    <option value="TERMINATED">Đã nghỉ việc</option>
                  </select>
                </div>
              )}
            </div>

            {selectedPosition === CUSTOM_ROLE_VALUE && (
              <div className="account-form-group">
                <label className="account-form-label" htmlFor="hr-emp-custom-role">
                  Tên vai trò / vị trí khác <span className="account-form-label-required">*</span>
                </label>
                <input
                  id="hr-emp-custom-role"
                  aria-label="Nhập vai trò khác"
                  className="account-form-input"
                  required
                  value={customPosition}
                  onChange={(e) => setCustomPosition(e.target.value)}
                  placeholder="VD: Phụ bếp, Tổ trưởng bàn, Pha chế..."
                />
              </div>
            )}

            <div className="account-form-row">
              <div className="account-form-group">
                <label className="account-form-label" htmlFor="hr-emp-paytype">
                  Hình thức tính công <span className="account-form-label-required">*</span>
                </label>
                <select
                  id="hr-emp-paytype"
                  className="account-form-input"
                  value={payType}
                  onChange={(e) => {
                    const nextType = e.target.value as EmployeePayType
                    setPayType(nextType)
                    if (!editingEmp) {
                      if (nextType === 'HOURLY' && baseRate === '220000') setBaseRate('30000')
                      else if (nextType === 'PER_SHIFT' && baseRate === '30000') setBaseRate('220000')
                    }
                  }}
                >
                  <option value="PER_SHIFT">Theo ca (VNĐ / ca)</option>
                  <option value="HOURLY">Theo giờ (VNĐ / giờ)</option>
                </select>
              </div>

              <div className="account-form-group">
                <label className="account-form-label" htmlFor="hr-emp-rate">
                  {payType === 'PER_SHIFT' ? 'Đơn giá / ca (VNĐ)' : 'Đơn giá / giờ (VNĐ)'} <span className="account-form-label-required">*</span>
                </label>
                <input
                  id="hr-emp-rate"
                  className="account-form-input"
                  type="number"
                  min={0}
                  required
                  value={baseRate}
                  onChange={(e) => setBaseRate(readIntInput(e))}
                />
              </div>

              <div className="account-form-group">
                <label className="account-form-label" htmlFor="hr-emp-ot">
                  Hệ số tăng ca (OT)
                </label>
                <input
                  id="hr-emp-ot"
                  className="account-form-input"
                  type="number"
                  step="0.1"
                  min={1}
                  max={5}
                  required
                  value={otMult}
                  onChange={(e) => setOtMult(readDecimalInput(e, { max: 5 }))}
                />
              </div>

              <div className="account-form-group">
                <label className="account-form-label" htmlFor="hr-emp-hire">
                  Ngày vào làm <span className="account-form-label-required">*</span>
                </label>
                <input
                  id="hr-emp-hire"
                  className="account-form-input"
                  type="date"
                  required
                  value={hireDate}
                  onChange={(e) => setHireDate(e.target.value)}
                />
              </div>
            </div>

            {editingEmp && empStatus === 'TERMINATED' && (
              <div className="account-form-group">
                <label className="account-form-label" htmlFor="hr-emp-term">Ngày nghỉ việc</label>
                <input
                  id="hr-emp-term"
                  className="account-form-input"
                  type="date"
                  value={terminatedAt}
                  min={hireDate}
                  onChange={(e) => setTerminatedAt(e.target.value)}
                />
              </div>
            )}

            {(() => {
              const rateNum = Number(baseRate) || 0
              const lowPerShift = payType === 'PER_SHIFT' && rateNum > 0 && rateNum < 80000
              const highHourly = payType === 'HOURLY' && rateNum >= 150000
              if (!lowPerShift && !highHourly) return null
              return (
                <div
                  role="note"
                  style={{
                    padding: '10px 12px',
                    marginBottom: 12,
                    borderRadius: 8,
                    background: '#FEF3C7',
                    border: '1px solid #FDE68A',
                    fontSize: 12.5,
                    color: '#92400E',
                  }}
                >
                  {lowPerShift
                    ? 'Cảnh báo: Đơn giá theo ca đang dưới 80.000 ₫/ca — nếu muốn trả theo giờ hãy đổi hình thức sang Theo giờ.'
                    : 'Cảnh báo: Đơn giá theo giờ đang từ 150.000 ₫/giờ trở lên — hãy kiểm tra lại nếu đây là lương theo ca.'}
                </div>
              )
            })()}

            <div className="account-modal-usercard" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8, marginBottom: 12 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 500, color: '#1E293B', cursor: 'pointer' }}>
                <input type="checkbox" checked={portalEnabled} onChange={(e) => setPortalEnabled(e.target.checked)} />
                Cho phép đăng nhập cổng tra cứu bảng công (/nhan-vien)
              </label>
              <div className="account-form-group" style={{ marginBottom: 0 }}>
                <label className="account-form-label" htmlFor="hr-emp-pw">
                  {editingEmp?.hasPassword ? 'Mật khẩu mới (để trống nếu giữ nguyên)' : 'Mật khẩu ban đầu (8+ ký tự, chữ và số)'}
                </label>
                <div className="account-form-input-wrap">
                  <input
                    id="hr-emp-pw"
                    type={showInitialPassword ? 'text' : 'password'}
                    className="account-form-input has-icon"
                    value={initialPassword}
                    onChange={(e) => setInitialPassword(e.target.value)}
                    placeholder="Nhân viên sẽ đổi khi đăng nhập lần đầu"
                  />
                  <button
                    type="button"
                    className="account-form-icon-btn"
                    aria-label={showInitialPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    onClick={() => setShowInitialPassword((v) => !v)}
                    tabIndex={-1}
                  >
                    {showInitialPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
            </div>

            <div className="account-form-group" style={{ marginBottom: 0 }}>
              <label className="account-form-label" htmlFor="hr-emp-notes">Ghi chú</label>
              <input
                id="hr-emp-notes"
                className="account-form-input"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ghi chú hồ sơ…"
              />
            </div>

            <div className="account-modal-footer">
              <button type="button" className="account-btn-cancel" disabled={savingEmp} onClick={() => setEmpModalOpen(false)}>
                Hủy
              </button>
              <button type="submit" className="account-btn-submit" disabled={savingEmp}>
                {savingEmp ? 'Đang lưu…' : editingEmp ? 'Cập nhật hồ sơ' : 'Lưu hồ sơ'}
              </button>
            </div>
          </form>
        </div>
      )}

      {pwTarget && (
        <div className="account-modal-backdrop" role="presentation" onClick={() => setPwTarget(null)}>
          <form className="account-modal" onClick={(e) => e.stopPropagation()} onSubmit={submitResetPassword}>
            <div className="account-modal-header">
              <div className="account-modal-header-left">
                <div className="account-modal-icon-badge amber">
                  <KeyRound size={20} />
                </div>
                <div>
                  <h3 className="account-modal-title">Đặt mật khẩu tra cứu</h3>
                  <p className="account-modal-subtitle">
                    {pwTarget.fullName} ({pwTarget.code}) sẽ đổi mật khẩu khi vào /nhan-vien
                  </p>
                </div>
              </div>
              <button type="button" className="account-modal-close" aria-label="Đóng" onClick={() => setPwTarget(null)}>
                <X size={18} />
              </button>
            </div>
            {pwErr && (
              <div className="account-form-error" role="alert">
                <AlertCircle size={15} /> {pwErr}
              </div>
            )}
            <div className="account-form-group">
              <label className="account-form-label" htmlFor="hr-reset-pw">
                Mật khẩu mới (8+ ký tự, chữ &amp; số) <span className="account-form-label-required">*</span>
              </label>
              <div className="account-form-input-wrap">
                <input
                  id="hr-reset-pw"
                  type={showResetPw ? 'text' : 'password'}
                  required
                  className="account-form-input has-icon"
                  value={newPortalPw}
                  onChange={(e) => setNewPortalPw(e.target.value)}
                />
                <button
                  type="button"
                  className="account-form-icon-btn"
                  aria-label={showResetPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  onClick={() => setShowResetPw((v) => !v)}
                  tabIndex={-1}
                >
                  {showResetPw ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#334155', cursor: 'pointer' }}>
              <input type="checkbox" checked={pwPortalOn} onChange={(e) => setPwPortalOn(e.target.checked)} />
              Bật quyền đăng nhập /nhan-vien
            </label>
            <div className="account-modal-footer">
              <button type="button" className="account-btn-cancel" disabled={savingPw} onClick={() => setPwTarget(null)}>Hủy</button>
              <button type="submit" className="account-btn-submit" disabled={savingPw}>{savingPw ? 'Đang lưu…' : 'Xác nhận đặt lại'}</button>
            </div>
          </form>
        </div>
      )}

      {shiftModalOpen && (
        <div className="account-modal-backdrop" role="presentation" onClick={() => setShiftModalOpen(false)}>
          <form className="account-modal" onClick={(e) => e.stopPropagation()} onSubmit={saveShift}>
            <div className="account-modal-header">
              <div className="account-modal-header-left">
                <div className="account-modal-icon-badge blue">
                  <Clock size={20} />
                </div>
                <div>
                  <h3 className="account-modal-title">{editingShift ? `Sửa ca mẫu · ${editingShift.name}` : 'Thêm ca làm mẫu'}</h3>
                  <p className="account-modal-subtitle">Cấu hình khung giờ chuẩn và số công quy đổi của chi nhánh</p>
                </div>
              </div>
              <button type="button" className="account-modal-close" aria-label="Đóng" onClick={() => setShiftModalOpen(false)}>
                <X size={18} />
              </button>
            </div>
            {shiftErr && (
              <div className="account-form-error" role="alert">
                <AlertCircle size={15} /> {shiftErr}
              </div>
            )}
            <div className="account-form-group">
              <label className="account-form-label" htmlFor="hr-shift-name">
                Tên ca <span className="account-form-label-required">*</span>
              </label>
              <input
                id="hr-shift-name"
                className="account-form-input"
                required
                value={shiftName}
                onChange={(e) => setShiftName(e.target.value)}
                placeholder="VD: Ca Tối"
              />
            </div>
            <div className="account-form-row">
              <div className="account-form-group">
                <label className="account-form-label" htmlFor="hr-shift-start">
                  Giờ bắt đầu <span className="account-form-label-required">*</span>
                </label>
                <input
                  id="hr-shift-start"
                  className="account-form-input"
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => {
                    const v = e.target.value
                    setStartTime(v)
                    if (!editingShift) {
                      const d = calcDurationHours(v, endTime)
                      if (d) setStandardHours(d)
                    }
                  }}
                />
              </div>
              <div className="account-form-group">
                <label className="account-form-label" htmlFor="hr-shift-end">
                  Giờ kết thúc <span className="account-form-label-required">*</span>
                </label>
                <input
                  id="hr-shift-end"
                  className="account-form-input"
                  type="time"
                  required
                  value={endTime}
                  onChange={(e) => {
                    const v = e.target.value
                    setEndTime(v)
                    if (!editingShift) {
                      const d = calcDurationHours(startTime, v)
                      if (d) setStandardHours(d)
                    }
                  }}
                />
              </div>
              <div className="account-form-group">
                <label className="account-form-label" htmlFor="hr-shift-hours">
                  Giờ chuẩn <span className="account-form-label-required">*</span>
                </label>
                <input id="hr-shift-hours" className="account-form-input" type="number" step="0.5" min={0.5} max={24} required value={standardHours} onChange={(e) => setStandardHours(readDecimalInput(e, { max: 24 }))} />
              </div>
              <div className="account-form-group">
                <label className="account-form-label" htmlFor="hr-shift-units">
                  Số công chuẩn <span className="account-form-label-required">*</span>
                </label>
                <input id="hr-shift-units" className="account-form-input" type="number" step="0.25" min={0.25} max={3} required value={workUnits} onChange={(e) => setWorkUnits(readDecimalInput(e, { max: 3 }))} />
              </div>
            </div>
            {editingShift && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#334155', cursor: 'pointer' }}>
                <input type="checkbox" checked={shiftActive} onChange={(e) => setShiftActive(e.target.checked)} />
                Đang sử dụng cho điểm danh mới
              </label>
            )}
            <div className="account-modal-footer">
              <button type="button" className="account-btn-cancel" disabled={savingShift} onClick={() => setShiftModalOpen(false)}>Hủy</button>
              <button type="submit" className="account-btn-submit" disabled={savingShift}>{savingShift ? 'Đang lưu…' : 'Lưu ca làm'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
