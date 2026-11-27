import { useEffect, useState, type FormEvent } from 'react'
import { AlertCircle, ShieldCheck, X } from 'lucide-react'
import { ApiError, del, get, post } from '../api/client'
import type { BranchResponse, StaffResponse } from '../api/types'
import type { RoleAssignmentResponse } from '../api/admin-types'
import { ROLE_NAME, ROLES, type Role } from '../lib/access'

const CHAIN_ROLES: readonly Role[] = ['OWNER', 'ACCOUNTANT']
const BRANCH_TEAM: readonly Role[] = ['HOST', 'WAITER', 'CASHIER', 'KITCHEN', 'BAR']

function shortDate(value?: string | null) {
  if (!value) return '—'
  const d = new Date(value)
  return isNaN(d.getTime()) ? '—' : d.toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })
}

/**
 * Extra roles of one staff member, each tied to a branch (or the whole chain for chain roles).
 * The backend decides who may grant what; this form only hides options that would certainly be refused.
 */
export function RoleAssignmentsModal({
  staff,
  branches,
  chainManager,
  manageableBranchId,
  onClose,
}: {
  staff: StaffResponse
  branches: BranchResponse[]
  /** Holds STAFF_MANAGE for the whole chain */
  chainManager: boolean
  /** The branch a branch manager manages; ignored for chain managers */
  manageableBranchId?: number | null
  onClose: () => void
}) {
  const [rows, setRows] = useState<RoleAssignmentResponse[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const roleOptions: readonly Role[] = chainManager ? ROLES : BRANCH_TEAM
  const branchOptions = chainManager ? branches : branches.filter((b) => b.id === manageableBranchId)
  const [role, setRole] = useState<Role>(roleOptions[0])
  const [branchId, setBranchId] = useState<number | ''>(branchOptions[0]?.id ?? '')
  const [validTo, setValidTo] = useState('')
  const isChainRole = CHAIN_ROLES.includes(role)

  const load = async () => {
    setLoading(true)
    try {
      setRows(await get<RoleAssignmentResponse[]>(`/staff/${staff.id}/assignments`))
      setError('')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không tải được danh sách phân công')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staff.id])

  const branchName = (id?: number | null) =>
    id == null ? 'Toàn chuỗi' : branches.find((b) => b.id === id)?.name ?? `Chi nhánh #${id}`

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!isChainRole && branchId === '') {
      setError('Chọn chi nhánh cho vai trò này')
      return
    }
    setBusy(true)
    try {
      await post(`/staff/${staff.id}/assignments`, {
        role,
        branchId: isChainRole ? null : branchId,
        validTo: validTo ? `${validTo}:00` : null,
      })
      setValidTo('')
      await load()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không cấp được vai trò')
    } finally {
      setBusy(false)
    }
  }

  const revoke = async (a: RoleAssignmentResponse) => {
    setBusy(true)
    try {
      await del(`/staff/${staff.id}/assignments/${a.id}`)
      await load()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thu hồi được vai trò')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="account-modal-backdrop" onClick={() => !busy && onClose()}>
      <div
        className="account-modal account-modal-wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="role-assignments-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="account-modal-header">
          <div className="account-modal-header-left">
            <div className="account-modal-icon-badge blue">
              <ShieldCheck size={20} />
            </div>
            <div>
              <h3 className="account-modal-title" id="role-assignments-title">Phân công vai trò</h3>
              <p className="account-modal-subtitle">
                Vai trò của <b>@{staff.username}</b> theo từng chi nhánh. Quyền chỉ có hiệu lực tại đúng chi nhánh được giao.
              </p>
            </div>
          </div>
          <button type="button" className="account-modal-close" aria-label="Đóng" onClick={() => !busy && onClose()}>
            <X size={18} />
          </button>
        </div>

        {error && (
          <div className="account-form-error" role="alert">
            <AlertCircle size={15} /> {error}
          </div>
        )}

        {loading ? (
          <p className="account-modal-subtitle">Đang tải…</p>
        ) : rows.length === 0 ? (
          <p className="account-modal-subtitle">Chưa có phân công nào.</p>
        ) : (
          <ul className="assignment-list">
            {rows.map((a) => (
              <li key={a.id} className={`assignment-item ${a.effective ? '' : 'is-inactive'}`}>
                <div>
                  <strong>{ROLE_NAME[a.role] ?? a.roleName}</strong> · {branchName(a.branchId)}
                  {a.primary && <span className="assignment-tag">Vai trò chính</span>}
                  {!a.effective && (
                    <span className="assignment-tag muted">
                      {a.status === 'ACTIVE' ? 'Hết hạn / chưa bắt đầu' : 'Đã thu hồi'}
                    </span>
                  )}
                  <div className="assignment-meta">
                    Từ {shortDate(a.validFrom)} đến {a.validTo ? shortDate(a.validTo) : 'không thời hạn'}
                  </div>
                </div>
                {!a.primary && a.status === 'ACTIVE' && (
                  <button type="button" className="account-btn-cancel" disabled={busy} onClick={() => void revoke(a)}>
                    Thu hồi
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={submit}>
          <div className="account-form-row">
            <div className="account-form-group">
              <label className="account-form-label" htmlFor="assign-role">Vai trò</label>
              <select
                id="assign-role"
                className="account-form-input"
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
              >
                {roleOptions.map((r) => <option key={r} value={r}>{ROLE_NAME[r] ?? r}</option>)}
              </select>
            </div>
            <div className="account-form-group">
              <label className="account-form-label" htmlFor="assign-branch">Chi nhánh</label>
              <select
                id="assign-branch"
                className="account-form-input"
                disabled={isChainRole}
                value={isChainRole ? '' : branchId}
                onChange={(e) => setBranchId(e.target.value ? Number(e.target.value) : '')}
              >
                {isChainRole
                  ? <option value="">Toàn chuỗi</option>
                  : branchOptions.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
          </div>
          <div className="account-form-group">
            <label className="account-form-label" htmlFor="assign-valid-to">Hết hạn (để trống = không thời hạn)</label>
            <input
              id="assign-valid-to"
              type="datetime-local"
              className="account-form-input"
              value={validTo}
              onChange={(e) => setValidTo(e.target.value)}
            />
          </div>
          <div className="account-modal-footer">
            <button type="button" className="account-btn-cancel" onClick={onClose} disabled={busy}>Đóng</button>
            <button type="submit" className="account-btn-submit" disabled={busy}>
              {busy ? 'Đang lưu…' : 'Cấp vai trò'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
