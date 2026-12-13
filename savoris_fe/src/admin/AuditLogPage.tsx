import { useCallback, useEffect, useState } from 'react'
import { RefreshCw, Shield } from 'lucide-react'
import { ApiError, get } from '../api/client'
import { useAuth } from '../auth'
import { ErrorNotice } from '../components/Feedback'
import { ROLE_NAME } from '../lib/access'
import { PageHeading, dayTime } from './shared'

const LEGACY_ROLE_LABEL: Record<string, string> = {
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
  const { branchId, branches } = useAuth()
  const [rows, setRows] = useState<AuditLogItem[]>([])
  const [action, setAction] = useState('')
  const [entityType, setEntityType] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const q = new URLSearchParams({ size: '100' })
      if (branchId) q.set('branchId', String(branchId))
      if (action.trim()) q.set('action', action.trim())
      if (entityType.trim()) q.set('entityType', entityType.trim())
      setRows(await get<AuditLogItem[]>(`/audit-logs?${q}`))
      setError('')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không tải được nhật ký hoạt động')
    } finally {
      setLoading(false)
    }
  }, [branchId, action, entityType])

  useEffect(() => { void load() }, [load])

  const branchName = (id?: number) => {
    if (!id) return 'Toàn chuỗi'
    const b = branches.find((x) => x.id === id)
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
                <td><code style={{ fontSize: 11 }}>{r.requestId ? r.requestId.slice(0, 12) : '—'}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
        {loading ? <div className="ap-empty">Đang tải nhật ký…</div> : rows.length === 0 ? <div className="ap-empty"><Shield size={20} /> Chưa có bản ghi kiểm toán nào khớp bộ lọc.</div> : null}
      </div>
    </div>
  )
}
