import { useCallback, useEffect, useState } from 'react'
import { RefreshCw, Shield } from 'lucide-react'
import { ApiError, get } from '../api/client'
import type { BranchResponse } from '../api/types'
import { useAuth } from '../auth'
import { ErrorNotice } from '../components/Feedback'
import { ROLE_NAME } from '../lib/access'
import { PageHeading, dayTime } from './shared'

const LEGACY_ROLE_LABEL: Record<string, string> = {
  WAITER: 'Phục vụ (cũ)',
  HOST: 'Lễ tân (cũ)',
  BAR: 'Bar (cũ)',
  ACCOUNTANT: 'Kế toán (cũ)',
}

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

export function AuditLogPage() {
  const { branchId, branches, chainWide } = useAuth()
  const [rows, setRows] = useState<AuditLogItem[]>([])
  const [allBranches, setAllBranches] = useState<BranchResponse[]>(branches)
  const [action, setAction] = useState('')
  const [entityType, setEntityType] = useState('')
  const [debouncedAction, setDebouncedAction] = useState('')
  const [debouncedEntityType, setDebouncedEntityType] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedAction(action.trim())
      setDebouncedEntityType(entityType.trim())
    }, 250)
    return () => window.clearTimeout(t)
  }, [action, entityType])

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
      const q = new URLSearchParams({ size: '100' })
      if (branchId) q.set('branchId', String(branchId))
      if (debouncedAction) q.set('action', debouncedAction)
      if (debouncedEntityType) q.set('entityType', debouncedEntityType)
      setRows(await get<AuditLogItem[]>(`/audit-logs?${q}`))
      setError('')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không tải được nhật ký hoạt động')
    } finally {
      setLoading(false)
    }
  }, [branchId, debouncedAction, debouncedEntityType])

  useEffect(() => { void load() }, [load])

  const branchName = (id?: number) => {
    if (!id) return 'Toàn chuỗi'
    const b = (allBranches.length ? allBranches : branches).find((x) => x.id === id)
    return b ? `${b.code} · ${b.name}` : `CN #${id}`
  }

  return (
    <div className="ap-page">
      <PageHeading
        kicker="SAVORIS · KIỂM TOÁN BẢO MẬT"
        title="Nhật ký hoạt động (Audit Log)"
        subtitle="Ghi nhận chỉ-thêm (append-only) cho mọi thao tác nhạy cảm: phân quyền, cài đặt, thanh toán, hoàn tiền, kho, kiểm duyệt đánh giá."
        actions={<button className="ap-secondary" onClick={() => void load()}><RefreshCw size={15} /> Làm mới</button>}
      />
      {error && <ErrorNotice message={error} onRetry={() => void load()} />}

      <div className="ad-row" style={{ marginBottom: 16 }}>
        <label className="ad-field">
          Mã hành động (Action)
          <input value={action} onChange={(e) => setAction(e.target.value)} placeholder="VD: SETTING_CHANGED, APPROVAL_EXECUTED…" />
        </label>
        <label className="ad-field">
          Đối tượng (Entity)
          <input value={entityType} onChange={(e) => setEntityType(e.target.value)} placeholder="VD: ORDER, SETTING, STAFF, DISH_REVIEW…" />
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
              <th>Ghi chú / Chi tiết</th>
              <th>Request ID</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{dayTime(r.createdAt)}</td>
                <td>
                  <strong>{r.staffName || (r.staffId ? `NV #${r.staffId}` : 'Hệ thống')}</strong>
                  <small>{r.actorRole ? (ROLE_NAME[r.actorRole] ?? LEGACY_ROLE_LABEL[r.actorRole] ?? r.actorRole) : '—'}{r.byOwner ? ' · Chủ chuỗi' : ''}</small>
                </td>
                <td>{branchName(r.branchId)}</td>
                <td><span className="ap-status active">{r.action}</span></td>
                <td>{r.entityType} #{r.entityId}</td>
                <td style={{ maxWidth: 320 }}>
                  {r.note && <div>{r.note}</div>}
                  {(r.oldValue || r.newValue) && (
                    <small className="ad-muted" style={{ wordBreak: 'break-all' }}>
                      {r.oldValue ? `${r.oldValue} → ` : ''}{r.newValue ?? ''}
                    </small>
                  )}
                </td>
                <td><code style={{ fontSize: 11 }} title={r.requestId ?? undefined}>{r.requestId ? r.requestId.slice(0, 12) : '—'}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
        {loading ? <div className="ap-empty">Đang tải nhật ký…</div> : rows.length === 0 ? <div className="ap-empty"><Shield size={20} /> Chưa có bản ghi kiểm toán nào khớp bộ lọc.</div> : null}
      </div>
    </div>
  )
}
