import { useCallback, useEffect, useMemo, useState } from 'react'
import { GitCompareArrows, RefreshCw, Shield, X } from 'lucide-react'
import { ApiError, get } from '../api/client'
import type { BranchResponse } from '../api/types'
import { useAuth } from '../auth'
import { ErrorNotice } from '../components/Feedback'
import { PageHeading, dayTime } from './shared'

interface AuditLogItem {
  id: number
  staffId?: number
  staffName?: string
  actorRole?: string
  branchId?: number
  action: string
  entityType: string
  entityId: number
  oldValue?: string
  newValue?: string
  note?: string
  requestId?: string
  byOwner?: boolean
  createdAt: string
}

interface AuditLogPagePayload {
  items: AuditLogItem[]
  page: number
  size: number
  totalElements: number
  totalPages: number
}

interface ActorOption {
  id: number
  fullName: string
  role?: string
  branchId?: number
}

type ModalMode = 'old' | 'new' | 'compare'

const PAGE_SIZE = 10

type CrudAction = 'CREATE' | 'UPDATE' | 'DELETE'

const CREATE_SUFFIXES = ['_CREATED', '_ADDED', '_OPENED', '_RECORDED', '_REQUESTED', '_GENERATED', '_ASSIGNED', '_REPLIED', '_DIRECT_RECEIVED']
const DELETE_SUFFIXES = ['_DELETED', '_REMOVED', '_CANCELLED', '_REVOKED', '_VOIDED', '_EXPIRED', '_DEACTIVATED']

function toCrudAction(action?: string): CrudAction {
  const upper = (action ?? '').trim().toUpperCase()
  if (upper === 'CREATE' || CREATE_SUFFIXES.some((s) => upper.endsWith(s))) return 'CREATE'
  if (upper === 'DELETE' || DELETE_SUFFIXES.some((s) => upper.endsWith(s))) return 'DELETE'
  return 'UPDATE'
}

const CRUD_LABEL: Record<CrudAction, string> = {
  CREATE: 'Tạo mới',
  UPDATE: 'Cập nhật',
  DELETE: 'Xóa',
}

const CRUD_BADGE_STYLE: Record<CrudAction, { background: string; color: string; border: string }> = {
  CREATE: { background: '#ecfdf5', color: '#047857', border: '1px solid #a7f3d0' },
  UPDATE: { background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe' },
  DELETE: { background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca' },
}

const ENTITY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'SECURITY', label: 'Tài khoản & Phân quyền' },
  { value: 'REFUND', label: 'Duyệt hoàn đơn' },
  { value: 'PRICING_SETTINGS', label: 'Giá & Cài đặt tài chính' },
  { value: 'PAYROLL_HR', label: 'Lương & Chấm công' },
]

const ENTITY_LABEL: Record<string, string> = {
  STAFF: 'Tài khoản & Phân quyền',
  APPROVAL: 'Duyệt 2 cấp',
  REFUND: 'Duyệt hoàn đơn',
  SETTING: 'Cài đặt tài chính',
  MENU_ITEM: 'Giá món',
  PROMOTION: 'Khuyến mãi',
  HR_EMPLOYEE: 'Nhân sự',
  HR_ATTENDANCE: 'Chấm công',
  HR_ATTENDANCE_PERIOD: 'Kỳ lương',
}

const FIELD_LABEL: Record<string, string> = {
  id: 'Mã định danh',
  code: 'Mã',
  username: 'Tên đăng nhập',
  fullName: 'Họ và tên',
  name: 'Tên',
  email: 'Email',
  phone: 'Số điện thoại',
  role: 'Vai trò',
  branchId: 'Cơ sở',
  branchIds: 'Các cơ sở áp dụng',
  status: 'Trạng thái',
  mustChangePassword: 'Bắt buộc đổi mật khẩu',
  key: 'Mã cấu hình',
  value: 'Giá trị',
  description: 'Mô tả',
  price: 'Giá bán',
  basePrice: 'Giá gốc',
  branchPrice: 'Giá riêng cơ sở',
  available: 'Đang phục vụ',
  takeawayAvailable: 'Bán mang về',
  outOfStock: 'Hết hàng',
  categoryId: 'Danh mục',
  categoryName: 'Tên danh mục',
  menuItemId: 'Mã món',
  discountType: 'Loại giảm giá',
  discountValue: 'Mức giảm',
  maxDiscount: 'Giảm tối đa',
  minOrderAmount: 'Đơn tối thiểu',
  usageLimit: 'Giới hạn lượt dùng',
  usedCount: 'Đã sử dụng',
  startAt: 'Bắt đầu',
  endAt: 'Kết thúc',
  active: 'Đang kích hoạt',
  position: 'Vị trí',
  employmentType: 'Hình thức làm việc',
  payType: 'Hình thức tính lương',
  shiftRate: 'Đơn giá ca',
  hourlyRate: 'Đơn giá giờ',
  monthlySalary: 'Lương tháng',
  baseRate: 'Đơn giá gốc',
  effectiveRate: 'Đơn giá áp dụng',
  overtimeRate: 'Đơn giá tăng ca',
  overtimeMultiplier: 'Hệ số tăng ca',
  overtimeMultiplierSnapshot: 'Hệ số tăng ca (lưu)',
  overtimeHours: 'Giờ tăng ca',
  overtimePay: 'Tiền tăng ca',
  overtimePayAmount: 'Tiền tăng ca',
  regularPay: 'Lương chính',
  regularPayAmount: 'Tiền công chính',
  totalPay: 'Tổng thu nhập',
  totalPayAmount: 'Tổng tiền công',
  workUnits: 'Số công',
  shiftWorkUnitsSnapshot: 'Số công ca (lưu)',
  workedHours: 'Số giờ làm',
  standardHours: 'Số giờ chuẩn',
  lateMinutes: 'Số phút đi muộn',
  checkInAt: 'Giờ vào ca',
  checkOutAt: 'Giờ tan ca',
  shiftId: 'Ca làm việc',
  shiftName: 'Tên ca',
  shiftNameSnapshot: 'Tên ca (lưu)',
  shiftStandardHoursSnapshot: 'Giờ chuẩn ca (lưu)',
  payTypeSnapshot: 'Hình thức lương (lưu)',
  rateSnapshot: 'Đơn giá (lưu)',
  startTime: 'Giờ bắt đầu',
  endTime: 'Giờ kết thúc',
  workDate: 'Ngày làm việc',
  shiftDate: 'Ngày ca',
  hireDate: 'Ngày vào làm',
  terminatedAt: 'Ngày nghỉ việc',
  portalEnabled: 'Bật cổng nhân viên',
  employeeId: 'Nhân sự',
  periodId: 'Kỳ công',
  year: 'Năm',
  month: 'Tháng',
  yearMonth: 'Tháng kỳ công',
  locked: 'Đã khóa',
  lockedAt: 'Khóa lúc',
  lockedByStaffId: 'Người khóa',
  markedByStaffId: 'Người chấm công',
  reopenReason: 'Lý do mở lại kỳ công',
  reopenedAt: 'Mở lại lúc',
  reopenedByStaffId: 'Người mở lại',
  isActive: 'Đang hoạt động',
  imageUrl: 'Ảnh minh họa',
  needsKitchen: 'Gửi bếp',
  unit: 'Đơn vị tính',
  note: 'Ghi chú',
  notes: 'Ghi chú',
  reason: 'Lý do',
  amount: 'Số tiền',
  method: 'Phương thức',
  orderId: 'Đơn hàng',
  order: 'Mã đơn hàng',
  lastLoginAt: 'Đăng nhập gần nhất',
  passwordChangedAt: 'Đổi mật khẩu lúc',
  deletedAt: 'Ngày xóa',
  createdAt: 'Ngày tạo',
  updatedAt: 'Cập nhật lúc',
}

function fieldLabel(key: string): string {
  return FIELD_LABEL[key] ?? key
}

const VALUE_LABEL: Record<string, string> = {
  PER_SHIFT: 'Theo ca',
  PER_HOUR: 'Theo giờ',
  HOURLY: 'Theo giờ',
  MONTHLY: 'Lương tháng',
  FULL_TIME: 'Toàn thời gian',
  PART_TIME: 'Bán thời gian',
  ACTIVE: 'Đang hoạt động',
  LOCKED: 'Bị khóa',
  RESIGNED: 'Đã nghỉ việc',
  INACTIVE: 'Ngừng hoạt động',
  PRESENT: 'Có mặt',
  LATE: 'Đi muộn',
  ABSENT: 'Vắng mặt',
  LEAVE: 'Nghỉ phép',
  HALF_DAY: 'Nửa ca',
  PERCENT: 'Phần trăm (%)',
  FIXED_AMOUNT: 'Số tiền cố định',
  OWNER: 'Quản trị chuỗi',
  BRANCH_MANAGER: 'Quản lý cơ sở',
  CASHIER: 'Máy POS Quầy',
  KITCHEN: 'Màn hình Bếp',
  BANK_CODE: 'Ngân hàng',
  BANK_ACCOUNT: 'Số tài khoản',
  BANK_ACCOUNT_NAME: 'Chủ tài khoản',
  PENDING: 'Chờ xử lý',
  CONFIRMED: 'Đã xác nhận',
  PREPARING: 'Đang chế biến',
  COOKING: 'Đang nấu',
  READY: 'Đã ra món',
  READY_FOR_PICKUP: 'Sẵn sàng nhận món',
  HANDED_OVER: 'Đã bàn giao',
  SERVED: 'Đã phục vụ',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
  REJECTED: 'Đã từ chối',
  APPROVED: 'Đã duyệt',
  EXECUTED: 'Đã thực hiện',
  FAILED: 'Thất bại',
  VOID_REQUESTED: 'Chờ bếp xác nhận hủy',
  OPEN: 'Đang mở',
  PAID: 'Đã thanh toán',
  UNPAID: 'Chưa thanh toán',
  AWAITING_PAYMENT: 'Chờ thanh toán',
  REFUNDED: 'Đã hoàn tiền',
  DINE_IN: 'Ăn tại bàn',
  TAKEAWAY: 'Mang về',
}

function formatLocalIsoDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function defaultMonthStartIso(): string {
  const now = new Date()
  return formatLocalIsoDate(new Date(now.getFullYear(), now.getMonth(), 1))
}

function defaultTodayIso(): string {
  return formatLocalIsoDate(new Date())
}

function parseJsonValue(raw?: string): Record<string, unknown> | string | null {
  if (!raw || !raw.trim()) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
    return typeof parsed === 'string' ? parsed : JSON.stringify(parsed)
  } catch {
    return raw
  }
}

function formatCellValue(v: unknown): string {
  if (v === undefined || v === null || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'Có' : 'Không'
  if (typeof v === 'object') return JSON.stringify(v)
  const str = String(v)
  return VALUE_LABEL[str] ?? str
}

function summarizeRaw(raw?: string): string {
  if (!raw || !raw.trim()) return '—'
  const parsed = parseJsonValue(raw)
  if (!parsed) return '—'
  if (typeof parsed === 'string') {
    return parsed
  }
  const entries = Object.entries(parsed)
  if (entries.length === 0) return '—'
  const [firstKey, firstVal] = entries[0]
  const firstText = `${fieldLabel(firstKey)}: ${formatCellValue(firstVal)}`
  return entries.length > 1 ? `${firstText} (+${entries.length - 1})` : firstText
}

function buildSingleRows(raw?: string): Array<{ field: string; value: string }> {
  const parsed = parseJsonValue(raw)
  if (parsed === null) return []
  if (typeof parsed !== 'object') {
    return [{ field: 'Giá trị', value: formatCellValue(parsed) }]
  }
  return Object.entries(parsed).map(([k, v]) => ({ field: fieldLabel(k), value: formatCellValue(v) }))
}

function buildDiffRows(oldRaw?: string, newRaw?: string, entityType?: string): Array<{ field: string; before: string; after: string; changed: boolean }> {
  const oldParsed = parseJsonValue(oldRaw)
  const newParsed = parseJsonValue(newRaw)

  if (oldParsed === null && newParsed === null) {
    return []
  }
  if ((oldParsed !== null && typeof oldParsed !== 'object') || (newParsed !== null && typeof newParsed !== 'object')) {
    const before = formatCellValue(oldParsed)
    const after = formatCellValue(newParsed)
    return [{ field: 'Giá trị', before, after, changed: before !== after }]
  }

  const oldObj: Record<string, unknown> = { ...((oldParsed ?? {}) as Record<string, unknown>) }
  const newObj = (newParsed ?? {}) as Record<string, unknown>
  if (entityType === 'REFUND' && Object.keys(oldObj).length > 0) {
    for (const k of ['order', 'amount', 'reason']) {
      if (oldObj[k] === undefined && newObj[k] !== undefined) {
        oldObj[k] = newObj[k]
      }
    }
  }
  const keys = Array.from(new Set([...Object.keys(oldObj), ...Object.keys(newObj)]))
  return keys.map((k) => {
    const before = formatCellValue(oldObj[k])
    const after = formatCellValue(newObj[k])
    return { field: fieldLabel(k), before, after, changed: before !== after }
  })
}

export function AuditLogPage() {
  const { branchId, branches, chainWide } = useAuth()
  const [rows, setRows] = useState<AuditLogItem[]>([])
  const [allBranches, setAllBranches] = useState<BranchResponse[]>(branches)
  const [actors, setActors] = useState<ActorOption[]>([])
  const [actorStaffId, setActorStaffId] = useState('')
  const [action, setAction] = useState('')
  const [entityType, setEntityType] = useState('')
  const [fromDate, setFromDate] = useState(defaultMonthStartIso)
  const [toDate, setToDate] = useState(defaultTodayIso)
  const [page, setPage] = useState(0)
  const [totalElements, setTotalElements] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [modal, setModal] = useState<{ item: AuditLogItem; mode: ModalMode } | null>(null)

  useEffect(() => {
    setPage(0)
  }, [branchId, actorStaffId, action, entityType, fromDate, toDate])

  useEffect(() => {
    let cancelled = false
    const q = branchId ? `?branchId=${branchId}` : ''
    get<ActorOption[]>(`/audit-logs/actors${q}`)
      .then((list) => {
        if (!cancelled) {
          setActors(Array.isArray(list) ? list : [])
        }
      })
      .catch(() => {
        if (!cancelled) setActors([])
      })
    return () => { cancelled = true }
  }, [branchId])

  useEffect(() => {
    if (!modal) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setModal(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [modal])

  useEffect(() => {
    if (!chainWide) {
      setAllBranches(branches)
      return
    }
    let cancelled = false
    get<BranchResponse[]>('/branches?all=true')
      .then((list) => { if (!cancelled) setAllBranches(list) })
      .catch(() => { if (!cancelled) setAllBranches(branches) })
    return () => { cancelled = true }
  }, [chainWide, branches])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const q = new URLSearchParams({ page: String(page), size: String(PAGE_SIZE) })
      if (branchId) q.set('branchId', String(branchId))
      if (actorStaffId) q.set('actorStaffId', actorStaffId)
      if (action) q.set('action', action)
      q.set('entityType', entityType || 'SENSITIVE_ALL')
      if (fromDate) q.set('from', fromDate)
      if (toDate) q.set('to', toDate)
      const res = await get<AuditLogPagePayload | AuditLogItem[]>(`/audit-logs/page?${q}`)
      if (Array.isArray(res)) {
        setRows(res)
        setTotalElements(res.length)
        setTotalPages(res.length > 0 ? 1 : 0)
      } else {
        setRows(res.items ?? [])
        setTotalElements(res.totalElements ?? 0)
        setTotalPages(res.totalPages ?? 0)
      }
      setError('')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không tải được nhật ký hoạt động')
    } finally {
      setLoading(false)
    }
  }, [branchId, actorStaffId, action, entityType, fromDate, toDate, page])

  useEffect(() => { void load() }, [load])

  const branchCodeOf = useCallback((id?: number) => {
    if (!id) return undefined
    const list = allBranches.length ? allBranches : branches
    const b = list.find((x) => x.id === id)
    if (b?.code) return b.code
    return `CN${String(id).padStart(2, '0')}`
  }, [allBranches, branches])

  const branchLabel = (id?: number) => {
    if (!id) return 'Toàn chuỗi'
    const list = allBranches.length ? allBranches : branches
    const b = list.find((x) => x.id === id)
    if (!b) return `Cơ sở ${id}`
    const numMatch = b.code?.match(/(\d+)/)
    const num = numMatch ? Number(numMatch[1]) : id
    return `Cơ sở ${num} · ${b.name}`
  }

  const formatActorDisplay = (role?: string, byOwner?: boolean, actorBranchId?: number, fallbackName?: string) => {
    if (role === 'OWNER' || byOwner) return 'Admin'
    const code = branchCodeOf(actorBranchId)
    if (role === 'BRANCH_MANAGER') {
      return code ? `Quản lý ${code}` : (fallbackName || 'Quản lý cơ sở')
    }
    const cleanName = fallbackName?.replace(/Bếp\s*&\s*Bar/gi, 'Bếp')
    if (role === 'CASHIER') {
      return cleanName || (code ? `POS Quầy ${code}` : 'Máy POS Quầy')
    }
    if (role === 'KITCHEN') {
      return cleanName || (code ? `Màn hình Bếp ${code}` : 'Màn hình Bếp')
    }
    return cleanName || 'Hệ thống'
  }

  const actorLabel = (r: AuditLogItem) =>
    formatActorDisplay(r.actorRole, r.byOwner, r.branchId, r.staffName)

  const entityDisplay = (r: AuditLogItem) =>
    ENTITY_LABEL[r.entityType] ?? r.entityType

  const singleRows = useMemo(() => {
    if (!modal || modal.mode === 'compare') return []
    return buildSingleRows(modal.mode === 'old' ? modal.item.oldValue : modal.item.newValue)
  }, [modal])

  const diffRows = useMemo(
    () => (modal && modal.mode === 'compare'
      ? buildDiffRows(modal.item.oldValue, toCrudAction(modal.item.action) === 'DELETE' ? undefined : modal.item.newValue, modal.item.entityType)
      : []),
    [modal],
  )

  const pageNumbers = useMemo(() => {
    const total = Math.max(totalPages, 1)
    const start = Math.max(0, Math.min(page - 2, total - 5))
    const end = Math.min(total, start + 5)
    return Array.from({ length: end - start }, (_, i) => start + i)
  }, [page, totalPages])

  const handleRefresh = () => {
    const nextFrom = defaultMonthStartIso()
    const nextTo = defaultTodayIso()
    const changed = fromDate !== nextFrom || toDate !== nextTo || page !== 0
    setFromDate(nextFrom)
    setToDate(nextTo)
    setPage(0)
    if (!changed) {
      void load()
    }
  }

  return (
    <div className="ap-page">
      <PageHeading
        kicker="SAVORIS · KIỂM TOÁN BẢO MẬT"
        title="Nhật ký hoạt động"
        actions={<button className="ap-secondary" onClick={handleRefresh}><RefreshCw size={15} /> Làm mới</button>}
      />
      {error && <ErrorNotice message={error} onRetry={() => void load()} />}

      <div className="ad-row" style={{ marginBottom: 16 }}>
        <label className="ad-field">
          Từ ngày
          <input type="date" value={fromDate} max={toDate || undefined} onChange={(e) => setFromDate(e.target.value)} />
        </label>
        <label className="ad-field">
          Đến ngày
          <input type="date" value={toDate} min={fromDate || undefined} onChange={(e) => setToDate(e.target.value)} />
        </label>
        <label className="ad-field">
          Người thực hiện
          <select value={actorStaffId} onChange={(e) => setActorStaffId(e.target.value)}>
            <option value="">Tất cả người thực hiện</option>
            {actors.map((a) => (
              <option key={a.id} value={String(a.id)}>
                {formatActorDisplay(a.role, a.role === 'OWNER', a.branchId, a.fullName)}
              </option>
            ))}
          </select>
        </label>
        <label className="ad-field">
          Hành động
          <select value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="">Tất cả hành động</option>
            <option value="CREATE">Tạo mới</option>
            <option value="UPDATE">Cập nhật</option>
            <option value="DELETE">Xóa</option>
          </select>
        </label>
        <label className="ad-field">
          Đối tượng
          <select value={entityType} onChange={(e) => setEntityType(e.target.value)}>
            <option value="">Tất cả đối tượng</option>
            {ENTITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="ap-table-wrap">
        <table className="ap-table">
          <thead>
            <tr>
              <th>Thời gian</th>
              <th>Người thực hiện</th>
              <th>Phạm vi</th>
              <th>Hành động</th>
              <th>Đối tượng</th>
              <th>Giá trị cũ</th>
              <th>Giá trị mới</th>
              <th>So sánh</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const crud = toCrudAction(r.action)
              const effectiveNewValue = crud === 'DELETE' ? undefined : r.newValue
              return (
              <tr key={r.id}>
                <td>{dayTime(r.createdAt)}</td>
                <td><strong>{actorLabel(r)}</strong></td>
                <td>{branchLabel(r.branchId)}</td>
                <td>
                  <span
                    className="ap-status"
                    style={{ ...CRUD_BADGE_STYLE[crud], fontWeight: 600 }}
                  >
                    {CRUD_LABEL[crud]}
                  </span>
                </td>
                <td>{entityDisplay(r)}</td>
                <td
                  style={{ width: 175, maxWidth: 175, paddingRight: 16, cursor: r.oldValue ? 'pointer' : 'default' }}
                  onClick={r.oldValue ? () => setModal({ item: r, mode: 'old' }) : undefined}
                  title={r.oldValue ? 'Bấm để xem toàn bộ giá trị cũ' : undefined}
                >
                  <div
                    className="ad-muted"
                    style={{ maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12.5 }}
                  >
                    {summarizeRaw(r.oldValue)}
                  </div>
                </td>
                <td
                  style={{ width: 175, maxWidth: 175, paddingRight: 16, cursor: effectiveNewValue ? 'pointer' : 'default' }}
                  onClick={effectiveNewValue ? () => setModal({ item: r, mode: 'new' }) : undefined}
                  title={effectiveNewValue ? 'Bấm để xem toàn bộ giá trị mới' : undefined}
                >
                  <div
                    style={{ maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12.5 }}
                  >
                    {summarizeRaw(effectiveNewValue)}
                  </div>
                </td>
                <td>
                  <button
                    type="button"
                    className="ap-secondary"
                    style={{ padding: '4px 10px', fontSize: 12, whiteSpace: 'nowrap' }}
                    onClick={() => setModal({ item: r, mode: 'compare' })}
                  >
                    <GitCompareArrows size={13} /> So sánh
                  </button>
                </td>
              </tr>
              )
            })}
          </tbody>
        </table>
        {loading ? <div className="ap-empty">Đang tải nhật ký…</div> : rows.length === 0 ? <div className="ap-empty"><Shield size={20} /> Chưa có bản ghi kiểm toán nào khớp bộ lọc.</div> : null}
      </div>

      {!loading && totalElements > 0 && (
        <div className="ad-row" style={{ justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
          <span className="ad-muted">
            Hiển thị {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, totalElements)} / {totalElements} bản ghi · Trang {page + 1} / {Math.max(totalPages, 1)}
          </span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              className="ap-secondary"
              disabled={page <= 0}
              onClick={() => setPage((p) => Math.max(p - 1, 0))}
            >
              ← Trang trước
            </button>
            {pageNumbers.map((num) => (
              <button
                key={num}
                className={num === page ? 'ap-primary' : 'ap-secondary'}
                style={{ minWidth: 34, padding: '6px 10px' }}
                onClick={() => setPage(num)}
              >
                {num + 1}
              </button>
            ))}
            <button
              className="ap-secondary"
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Trang sau →
            </button>
          </div>
        </div>
      )}

      {modal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Chi tiết thay đổi kiểm toán"
          onClick={() => setModal(null)}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.5)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#fff', borderRadius: 12, width: '100%', maxWidth: modal.mode === 'compare' ? 760 : 560,
              maxHeight: '85vh', overflow: 'auto', padding: 22,
              boxShadow: '0 20px 50px rgba(15, 23, 42, 0.25)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14 }}>
              <h2 style={{ margin: 0, fontSize: 18 }}>
                {modal.mode === 'old' ? 'Chi tiết giá trị cũ' : modal.mode === 'new' ? 'Chi tiết giá trị mới' : 'So sánh thay đổi'}
              </h2>
              <button className="ap-secondary" onClick={() => setModal(null)} aria-label="Đóng">
                <X size={16} /> Đóng
              </button>
            </div>

            {modal.mode === 'compare' ? (
              diffRows.length > 0 ? (
                <div className="ap-table-wrap">
                  <table className="ap-table">
                    <thead>
                      <tr>
                        <th style={{ width: '26%' }}>Thuộc tính</th>
                        <th style={{ width: '37%' }}>Giá trị cũ</th>
                        <th style={{ width: '37%' }}>Giá trị mới</th>
                      </tr>
                    </thead>
                    <tbody>
                      {diffRows.map((d) => (
                        <tr key={d.field} style={d.changed ? { background: '#fef9c3' } : undefined}>
                          <td><strong>{d.field}</strong></td>
                          <td
                            style={{
                              wordBreak: 'break-word',
                              background: d.changed ? '#fee2e2' : undefined,
                              color: d.changed ? '#991b1b' : '#475569',
                              fontWeight: d.changed ? 600 : 400,
                            }}
                          >
                            {d.before}
                          </td>
                          <td
                            style={{
                              wordBreak: 'break-word',
                              background: d.changed ? '#dcfce7' : undefined,
                              color: d.changed ? '#166534' : '#475569',
                              fontWeight: d.changed ? 600 : 400,
                            }}
                          >
                            {d.after}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="ap-empty">Bản ghi này không có dữ liệu cũ/mới để so sánh.</div>
              )
            ) : singleRows.length > 0 ? (
              <div className="ap-table-wrap">
                <table className="ap-table">
                  <thead>
                    <tr>
                      <th style={{ width: '38%' }}>Thuộc tính</th>
                      <th style={{ width: '62%' }}>{modal.mode === 'old' ? 'Giá trị cũ' : 'Giá trị mới'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {singleRows.map((row) => (
                      <tr key={row.field}>
                        <td><strong>{row.field}</strong></td>
                        <td style={{ wordBreak: 'break-word' }}>{row.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="ap-empty">
                {modal.mode === 'old' ? 'Bản ghi này không có giá trị cũ.' : 'Bản ghi này không có giá trị mới.'}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
