import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Award, Building2, Eye, EyeOff, History, KeyRound, Pencil, Plus, Search, ShieldCheck, Trash2, Users } from 'lucide-react'
import { ApiError, del, get, post, put } from '../api/client'
import type { CustomerProfile } from '../api/customer-client'
import { useAuth } from '../auth'
import { ErrorNotice } from '../components/Feedback'
import { useToast } from '../components/Toast'
import { Dialog, confirmDialog } from '../components/ui/Dialog'
import { VN_PHONE_ERROR, isValidVnPhone, normalizeVnPhone } from '../lib/phone'
import { passwordProblem } from '../pages/ChangePassword'
import { PageHeading, dayTime, vnd } from './shared'

interface PointTx {
  id: number
  points: number
  type: string
  note?: string
  orderId?: number
  createdAt: string
}

const TIER_LABEL: Record<string, string> = {
  BRONZE: 'Đồng',
  SILVER: 'Bạc',
  GOLD: 'Vàng',
  PLATINUM: 'Bạch Kim',
}

const POINT_TX_LABEL: Record<string, string> = {
  EARN: 'Tích điểm',
  REDEEM: 'Dùng điểm',
  ADJUST: 'Điều chỉnh',
  EXPIRE: 'Hết hạn',
}

export function CustomersAdminPage() {
  const toast = useToast()
  const auth = useAuth()
  const branchId = auth.branchId
  const branches = useMemo(() => auth.branches ?? [], [auth.branches])
  const chainWide = Boolean(auth.chainWide)
  const can = auth.can
  const setBranchId = auth.setBranchId
  const canDelete = can('STAFF_MANAGE') && can('CHAIN_SCOPE')

  const [q, setQ] = useState('')
  const [rows, setRows] = useState<CustomerProfile[]>([])
  const [selected, setSelected] = useState<CustomerProfile | null>(null)
  const [history, setHistory] = useState<PointTx[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [loading, setLoading] = useState(false)

  // Create member account state (password required in admin portal)
  const [newName, setNewName] = useState('')
  const [newPhone, setNewPhone] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [showCreatePw, setShowCreatePw] = useState(false)
  const [newEmail, setNewEmail] = useState('')
  const [newBranchId, setNewBranchId] = useState<string>(branchId != null ? String(branchId) : '')
  const [creating, setCreating] = useState(false)

  // Edit customer dialog state
  const [editing, setEditing] = useState<CustomerProfile | null>(null)
  const [editName, setEditName] = useState('')
  const [editPhone, setEditPhone] = useState('')
  const [editEmail, setEditEmail] = useState('')
  const [editBranchId, setEditBranchId] = useState<string>('')
  const [editError, setEditError] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)

  // Set / Reset password dialog state
  const [pwTarget, setPwTarget] = useState<CustomerProfile | null>(null)
  const [pwNext, setPwNext] = useState('')
  const [pwConfirm, setPwConfirm] = useState('')
  const [showModalPw, setShowModalPw] = useState(false)
  const [pwError, setPwError] = useState('')
  const [savingPw, setSavingPw] = useState(false)

  useEffect(() => {
    if (chainWide) {
      setNewBranchId(branchId != null ? String(branchId) : '')
    }
  }, [branchId, chainWide])

  const search = useCallback(async (term: string, scopeBranchId: number | undefined = branchId) => {
    setLoading(true)
    try {
      const qs = new URLSearchParams({ q: term })
      if (scopeBranchId != null) qs.set('branchId', String(scopeBranchId))
      const list = await get<CustomerProfile[]>(`/customers/search?${qs.toString()}`)
      setRows(list ?? [])
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không tìm được khách hàng', true)
    } finally {
      setLoading(false)
    }
  }, [branchId, toast])

  useEffect(() => {
    setSelected(null)
    setHistory([])
    setHistoryError('')
    void search(q, branchId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchId])

  const activeScopeName = useMemo(() => {
    if (branchId == null) return 'Toàn chuỗi'
    const b = branches.find((item) => item.id === branchId)
    return b ? `${b.code} · ${b.name}` : `Chi nhánh #${branchId}`
  }, [branchId, branches])

  const accountCount = useMemo(() => rows.filter((r) => r.hasAccount).length, [rows])
  const withoutPasswordCount = rows.length - accountCount

  async function openHistory(c: CustomerProfile) {
    setSelected(c)
    setHistoryLoading(true)
    setHistoryError('')
    try {
      setHistory(await get<PointTx[]>(`/customers/${c.id}/points`))
    } catch (e) {
      setHistory([])
      setHistoryError(e instanceof ApiError ? e.message : 'Không tải được lịch sử điểm')
    } finally {
      setHistoryLoading(false)
    }
  }

  async function createCustomer(e: FormEvent) {
    e.preventDefault()
    if (creating) return
    if (!newName.trim() || !newPhone.trim()) {
      toast('Vui lòng nhập đầy đủ họ tên và số điện thoại', true)
      return
    }
    if (!isValidVnPhone(newPhone)) {
      toast(VN_PHONE_ERROR, true)
      return
    }
    const normalizedPhone = normalizeVnPhone(newPhone)
    if (!newPassword) {
      toast('Vui lòng nhập mật khẩu cho tài khoản khách hàng', true)
      return
    }
    const pwErr = passwordProblem(newPassword, normalizedPhone)
    if (pwErr) {
      toast(pwErr.replace('tên đăng nhập', 'số điện thoại'), true)
      return
    }

    setCreating(true)
    try {
      const payload: Record<string, unknown> = {
        fullName: newName.trim(),
        phone: normalizedPhone,
        email: newEmail.trim() || undefined,
        password: newPassword,
      }
      if (chainWide && newBranchId) {
        payload.registeredBranchId = Number(newBranchId)
      }
      await post('/customers', payload)
      setNewName('')
      setNewPhone('')
      setNewPassword('')
      setNewEmail('')
      setShowCreatePw(false)
      toast('Đã tạo tài khoản khách hàng')
      await search(q, branchId)
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Không tạo được tài khoản khách hàng', true)
    } finally {
      setCreating(false)
    }
  }

  function openEdit(c: CustomerProfile) {
    setEditing(c)
    setEditName(c.fullName ?? '')
    setEditPhone(c.phone ?? '')
    setEditEmail(c.email ?? '')
    setEditBranchId(c.registeredBranchId != null ? String(c.registeredBranchId) : '')
    setEditError('')
  }

  async function saveEdit(e: FormEvent) {
    e.preventDefault()
    if (!editing || savingEdit) return
    if (!editName.trim() || !editPhone.trim()) {
      setEditError('Họ tên và số điện thoại không được để trống')
      return
    }
    if (!isValidVnPhone(editPhone)) {
      setEditError(VN_PHONE_ERROR)
      return
    }
    setSavingEdit(true)
    setEditError('')
    try {
      const payload: Record<string, unknown> = {
        fullName: editName.trim(),
        phone: normalizeVnPhone(editPhone),
        email: editEmail.trim(),
      }
      if (chainWide) {
        payload.registeredBranchId = editBranchId ? Number(editBranchId) : null
      }
      const branchChanged = chainWide && (editing.registeredBranchId ?? null) !== (editBranchId ? Number(editBranchId) : null)
      const updated = await put<CustomerProfile>(`/customers/${editing.id}`, payload)
      setRows((prev) => prev.map((row) => (row.id === editing.id ? updated : row)))
      if (selected?.id === editing.id) setSelected(updated)
      setEditing(null)
      toast('Đã cập nhật thông tin khách hàng')
      if (branchChanged) {
        await search(q, branchId)
      }
    } catch (err) {
      setEditError(err instanceof ApiError ? err.message : 'Không cập nhật được khách hàng')
    } finally {
      setSavingEdit(false)
    }
  }

  function openPasswordModal(c: CustomerProfile) {
    setPwTarget(c)
    setPwNext('')
    setPwConfirm('')
    setShowModalPw(false)
    setPwError('')
  }

  async function savePassword(e: FormEvent) {
    e.preventDefault()
    if (!pwTarget || savingPw) return
    const pwErr = passwordProblem(pwNext, pwTarget.phone)
    if (pwErr) {
      setPwError(pwErr.replace('tên đăng nhập', 'số điện thoại'))
      return
    }
    if (pwNext !== pwConfirm) {
      setPwError('Hai lần nhập mật khẩu chưa khớp')
      return
    }
    setSavingPw(true)
    setPwError('')
    try {
      const updated = await put<CustomerProfile>(`/customers/${pwTarget.id}/password`, { password: pwNext })
      setRows((prev) => prev.map((row) => (row.id === pwTarget.id ? updated : row)))
      if (selected?.id === pwTarget.id) setSelected(updated)
      setPwTarget(null)
      toast(pwTarget.hasAccount ? 'Đã đặt lại mật khẩu cho khách hàng' : 'Đã kích hoạt mật khẩu cho tài khoản khách hàng')
    } catch (err) {
      setPwError(err instanceof ApiError ? err.message : 'Không cập nhật được mật khẩu')
    } finally {
      setSavingPw(false)
    }
  }

  async function removeCustomer(c: CustomerProfile) {
    const ok = await confirmDialog({
      title: `Xóa khách hàng ${c.fullName || c.phone}?`,
      message: 'Chỉ xóa được khách hàng chưa phát sinh đơn hàng, đặt bàn, điểm thưởng hoặc phiếu hỗ trợ. Thao tác này sẽ được ghi nhận vào nhật ký hệ thống.',
      confirmLabel: 'Xóa khách hàng',
      danger: true,
    })
    if (!ok) return
    try {
      await del(`/customers/${c.id}`)
      setRows((prev) => prev.filter((row) => row.id !== c.id))
      if (selected?.id === c.id) setSelected(null)
      toast('Đã xóa khách hàng')
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Không xóa được khách hàng', true)
    }
  }

  return (
    <div className="ap-page">
      <PageHeading
        kicker="SAVORIS · KHÁCH HÀNG & LOYALTY"
        title={`Khách hàng & Hội viên · ${activeScopeName}`}
        subtitle="Quản lý tài khoản hội viên đăng nhập cổng khách hàng, theo dõi hạng thành viên (Đồng / Bạc / Vàng / Bạch Kim), phạm vi chi nhánh và lịch sử điểm thưởng."
      />

      <div className="ad-row" style={{ marginBottom: 16, gap: 12, flexWrap: 'wrap' }}>
        <div className="ad-panel" style={{ flex: '1 1 170px', padding: '12px 16px' }}>
          <div style={{ fontSize: 12, color: '#64748B', display: 'flex', alignItems: 'center', gap: 6 }}><Users size={14} /> Khách hàng hiển thị</div>
          <strong style={{ fontSize: 22, color: '#0F172A' }}>{rows.length}</strong>
        </div>
        <div className="ad-panel" style={{ flex: '1 1 170px', padding: '12px 16px' }}>
          <div style={{ fontSize: 12, color: '#64748B', display: 'flex', alignItems: 'center', gap: 6 }}><ShieldCheck size={14} /> Đã có mật khẩu đăng nhập</div>
          <strong style={{ fontSize: 22, color: '#059669' }}>{accountCount}</strong>
        </div>
        <div className="ad-panel" style={{ flex: '1 1 170px', padding: '12px 16px' }}>
          <div style={{ fontSize: 12, color: '#64748B', display: 'flex', alignItems: 'center', gap: 6 }}><KeyRound size={14} /> Chưa đặt mật khẩu (POS/Khách lẻ)</div>
          <strong style={{ fontSize: 22, color: '#B45309' }}>{withoutPasswordCount}</strong>
        </div>
      </div>

      {chainWide && branches.length > 0 && setBranchId && (
        <div className="ad-tabs" role="tablist" aria-label="Lọc theo chi nhánh" style={{ marginBottom: 16, flexWrap: 'wrap' }}>
          <button
            type="button"
            role="tab"
            aria-selected={branchId == null}
            className={branchId == null ? 'is-on' : ''}
            onClick={() => setBranchId(null)}
          >
            <Building2 size={14} /> Toàn chuỗi
          </button>
          {branches.map((b) => (
            <button
              key={b.id}
              type="button"
              role="tab"
              aria-selected={branchId === b.id}
              className={branchId === b.id ? 'is-on' : ''}
              onClick={() => b.id != null && setBranchId(b.id)}
            >
              {b.code} · {b.name}
            </button>
          ))}
        </div>
      )}

      <section className="ad-panel" style={{ marginBottom: 20 }}>
        <h2 style={{ marginTop: 0, marginBottom: 6 }}>Tạo tài khoản khách hàng / hội viên mới</h2>
        <p style={{ marginTop: 0, marginBottom: 14, fontSize: 12.5, color: '#64748B' }}>
          Khách dùng số điện thoại và mật khẩu này để đăng nhập tại trang Tài khoản &amp; Hội viên. Mật khẩu cần ít nhất 8 ký tự, gồm cả chữ và số.
        </p>
        <form className="ad-row" onSubmit={createCustomer} style={{ alignItems: 'flex-end', flexWrap: 'wrap' }} noValidate>
          <label className="ad-field">
            Họ tên
            <input required value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Nhập họ và tên" />
          </label>
          <label className="ad-field">
            Số điện thoại
            <input required type="tel" maxLength={15} value={newPhone} onChange={(e) => setNewPhone(e.target.value)} placeholder="Nhập số điện thoại" />
          </label>
          <label className="ad-field">
            Mật khẩu tài khoản
            <span>
              <input
                required
                type={showCreatePw ? 'text' : 'password'}
                maxLength={72}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Ít nhất 8 ký tự (chữ + số)"
              />
              <button
                type="button"
                className="ap-secondary"
                onClick={() => setShowCreatePw((v) => !v)}
                aria-label={showCreatePw ? 'Ẩn mật khẩu tạo mới' : 'Hiện mật khẩu tạo mới'}
              >
                {showCreatePw ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </span>
          </label>
          <label className="ad-field">
            Email (tùy chọn)
            <input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="Nhập email" />
          </label>
          {chainWide && branches.length > 0 && (
            <label className="ad-field">
              Chi nhánh đăng ký
              <select value={newBranchId} onChange={(e) => setNewBranchId(e.target.value)}>
                <option value="">Toàn chuỗi / Trực tuyến</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.code} · {b.name}</option>
                ))}
              </select>
            </label>
          )}
          <button type="submit" className="ap-primary" disabled={creating}>
            <Plus size={15} /> {creating ? 'Đang tạo…' : 'Tạo tài khoản'}
          </button>
        </form>
      </section>

      <form className="ad-row" onSubmit={(e) => { e.preventDefault(); void search(q, branchId) }} style={{ marginBottom: 16 }}>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Tìm theo tên, số điện thoại hoặc email…"
          style={{ flex: 1 }}
        />
        <button type="submit" className="ap-secondary"><Search size={15} /> Tìm kiếm</button>
      </form>

      <div className="ap-table-wrap">
        <table className="ap-table">
          <thead>
            <tr>
              <th>Khách hàng</th>
              <th>Số điện thoại</th>
              <th>Chi nhánh</th>
              <th>Tài khoản</th>
              <th>Hạng thành viên</th>
              <th>Điểm &amp; Chi tiêu</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                <td>
                  <strong>{c.fullName || 'Khách hàng'}</strong>
                  <small>{c.email || '—'}</small>
                </td>
                <td>{c.phone}</td>
                <td>{c.registeredBranchName || 'Toàn chuỗi / Online'}</td>
                <td>
                  {c.hasAccount ? (
                    <span className="ap-status active">Đã kích hoạt</span>
                  ) : (
                    <span className="ap-status pending">Chưa có mật khẩu</span>
                  )}
                </td>
                <td>
                  <span className="ap-status active">
                    <Award size={12} style={{ marginRight: 4, verticalAlign: '-1px' }} /> {TIER_LABEL[c.tier] ?? c.tier}
                  </span>
                  <small>Hệ số ×{c.earnMultiplier ?? 1}</small>
                </td>
                <td>
                  <b>{(c.points ?? 0).toLocaleString('vi-VN')} điểm</b>
                  <small>{vnd(c.totalSpent)}</small>
                </td>
                <td className="ap-row-actions">
                  <button type="button" className="ap-text-button" onClick={() => void openHistory(c)}>
                    <History size={14} /> Xem điểm
                  </button>
                  <button type="button" className="ap-text-button" onClick={() => openEdit(c)}>
                    <Pencil size={14} /> Sửa
                  </button>
                  <button type="button" className="ap-text-button" onClick={() => openPasswordModal(c)}>
                    <KeyRound size={14} /> {c.hasAccount ? 'Đổi mật khẩu' : 'Đặt mật khẩu'}
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      className="ap-text-button"
                      style={{ color: '#DC2626' }}
                      onClick={() => void removeCustomer(c)}
                    >
                      <Trash2 size={14} /> Xóa
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {loading ? (
          <div className="ap-empty">Đang tải danh sách khách hàng…</div>
        ) : rows.length === 0 ? (
          <div className="ap-empty">Không tìm thấy khách hàng nào trong phạm vi đã chọn.</div>
        ) : null}
      </div>

      {selected && (
        <section className="ad-panel" style={{ marginTop: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h2 style={{ margin: 0 }}>Lịch sử điểm · {selected.fullName} ({selected.phone})</h2>
            <button type="button" className="ap-secondary" onClick={() => setSelected(null)}>Đóng</button>
          </div>
          {historyError && <ErrorNotice message={historyError} onRetry={() => void openHistory(selected)} />}
          {historyLoading ? (
            <p className="ad-muted">Đang tải lịch sử điểm…</p>
          ) : history.length === 0 && !historyError ? (
            <p className="ad-muted">Chưa có giao dịch điểm nào.</p>
          ) : history.length > 0 ? (
            <table className="ap-table">
              <thead><tr><th>Thời gian</th><th>Loại</th><th>Biến động</th><th>Ghi chú</th></tr></thead>
              <tbody>
                {history.map((tx) => (
                  <tr key={tx.id}>
                    <td>{dayTime(tx.createdAt)}</td>
                    <td>{POINT_TX_LABEL[tx.type] ?? tx.type}</td>
                    <td style={{ color: tx.points >= 0 ? '#059669' : '#dc2626', fontWeight: 600 }}>{tx.points >= 0 ? `+${tx.points}` : tx.points}</td>
                    <td>{tx.note || (tx.orderId ? `Đơn #${tx.orderId}` : '—')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </section>
      )}

      {editing && (
        <Dialog title={`Chỉnh sửa khách hàng · ${editing.fullName || editing.phone}`} onClose={() => setEditing(null)}>
          {editError && <ErrorNotice message={editError} />}
          <form onSubmit={saveEdit} style={{ display: 'grid', gap: 12, marginTop: 12 }} noValidate>
            <label className="ad-field">
              Họ tên
              <input required value={editName} onChange={(e) => setEditName(e.target.value)} data-autofocus />
            </label>
            <label className="ad-field">
              Số điện thoại
              <input required type="tel" maxLength={15} value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
            </label>
            <label className="ad-field">
              Email (tùy chọn)
              <input type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} placeholder="Để trống nếu xóa email" />
            </label>
            {chainWide && branches.length > 0 && (
              <label className="ad-field">
                Chi nhánh đăng ký
                <select value={editBranchId} onChange={(e) => setEditBranchId(e.target.value)}>
                  <option value="">Toàn chuỗi / Trực tuyến</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.code} · {b.name}</option>
                  ))}
                </select>
              </label>
            )}
            <div className="dialog-actions">
              <button type="button" className="ap-secondary" onClick={() => setEditing(null)}>Huỷ</button>
              <button type="submit" className="ap-primary" disabled={savingEdit}>{savingEdit ? 'Đang lưu…' : 'Lưu thay đổi'}</button>
            </div>
          </form>
        </Dialog>
      )}

      {pwTarget && (
        <Dialog
          title={`${pwTarget.hasAccount ? 'Đổi mật khẩu' : 'Đặt mật khẩu'} · ${pwTarget.fullName || pwTarget.phone}`}
          onClose={() => setPwTarget(null)}
        >
          <p style={{ marginTop: 6, marginBottom: 10, fontSize: 13, color: '#64748B' }}>
            Khách dùng SĐT <b>{pwTarget.phone}</b> và mật khẩu mới để đăng nhập tài khoản hội viên.
          </p>
          {pwError && <ErrorNotice message={pwError} />}
          <form onSubmit={savePassword} style={{ display: 'grid', gap: 12, marginTop: 10 }} noValidate>
            <label className="ad-field">
              Mật khẩu mới
              <span>
                <input
                  required
                  type={showModalPw ? 'text' : 'password'}
                  maxLength={72}
                  autoComplete="new-password"
                  value={pwNext}
                  onChange={(e) => setPwNext(e.target.value)}
                  data-autofocus
                />
                <button
                  type="button"
                  className="ap-secondary"
                  onClick={() => setShowModalPw((v) => !v)}
                  aria-label={showModalPw ? 'Ẩn mật khẩu mới' : 'Hiện mật khẩu mới'}
                >
                  {showModalPw ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </span>
            </label>
            <label className="ad-field">
              Nhập lại mật khẩu mới
              <input
                required
                type={showModalPw ? 'text' : 'password'}
                maxLength={72}
                autoComplete="new-password"
                value={pwConfirm}
                onChange={(e) => setPwConfirm(e.target.value)}
              />
            </label>
            <div className="dialog-actions">
              <button type="button" className="ap-secondary" onClick={() => setPwTarget(null)}>Huỷ</button>
              <button type="submit" className="ap-primary" disabled={savingPw}>{savingPw ? 'Đang lưu…' : 'Cập nhật mật khẩu'}</button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  )
}
