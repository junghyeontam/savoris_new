import { useState, useEffect, useRef, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronRight, Edit2, Plus, Power, RotateCcw, Trash2 } from 'lucide-react'
import { ApiError, del, get, post, put } from '../api/client'
import type { BranchResponse, StaffResponse } from '../api/types'
import { useAuth } from '../auth'
import { invalidatePublicBranchesCache } from '../api/site'
import { PageHeading } from './shared'
import { useToast } from '../components/Toast'
import { confirmDialog } from '../components/ui/Dialog'
import { VN_PHONE_ERROR, isValidVnPhone, normalizeVnPhone } from '../lib/phone'

export function BranchesPage() {
  const { branches, reloadBranches, can } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [branchList, setBranchList] = useState<BranchResponse[]>(branches)
  const [managers, setManagers] = useState<StaffResponse[]>([])
  const [error, setError] = useState('')
  const [editingBranch, setEditingBranch] = useState<Partial<BranchResponse> | null>(null)
  const [saving, setSaving] = useState(false)
  const [togglingId, setTogglingId] = useState<number | null>(null)
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [viewTab, setViewTab] = useState<'active' | 'archived'>('active')
  const activeEditIdRef = useRef<number | null>(null)

  // Form fields
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [city, setCity] = useState('')
  const [phone, setPhone] = useState('')
  const [dayCutoff, setDayCutoff] = useState('00:00')
  const [takeawayEnabled, setTakeawayEnabled] = useState(true)
  const [onlineBookingEnabled, setOnlineBookingEnabled] = useState(true)
  const [managerId, setManagerId] = useState<number | null>(null)

  const isOwner = can('BRANCH_MANAGE')

  const loadAllBranches = async () => {
    try {
      const list = await get<BranchResponse[]>(isOwner ? '/branches?all=true' : '/branches')
      if (Array.isArray(list)) setBranchList(list)
    } catch {
      // Keep existing list on transient error
    }
  }

  const loadManagers = async () => {
    try {
      const list = await get<StaffResponse[]>('/staff')
      setManagers((list ?? []).filter((s) => s.role === 'BRANCH_MANAGER' && s.status !== 'RESIGNED'))
    } catch {
      // Keep existing manager list on transient error
    }
  }

  useEffect(() => {
    void loadAllBranches()
    void loadManagers()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOwner])

  const closeModal = () => {
    activeEditIdRef.current = null
    setEditingBranch(null)
  }

  const openCreate = () => {
    activeEditIdRef.current = null
    setError('')
    setCode('')
    setName('')
    setAddress('')
    setCity('')
    setPhone('')
    setDayCutoff('00:00')
    setTakeawayEnabled(true)
    setOnlineBookingEnabled(true)
    setManagerId(null)
    setEditingBranch({})
    void loadManagers()
  }

  const openEdit = (b: BranchResponse, e: React.MouseEvent) => {
    e.stopPropagation()
    const targetId = b.id ?? null
    activeEditIdRef.current = targetId
    setError('')
    setCode(b.code ?? '')
    setName(b.name ?? '')
    setAddress(b.address ?? '')
    setCity(b.city ?? '')
    setPhone(b.phone ?? '')
    setDayCutoff((b.dayCutoff ?? '00:00').slice(0, 5))
    setTakeawayEnabled(b.takeawayEnabled ?? true)
    setOnlineBookingEnabled(b.onlineBookingEnabled ?? true)
    setManagerId(b.managerId ?? null)
    setEditingBranch(b)
    void loadManagers()
    if (targetId) {
      void get<BranchResponse>(`/branches/${targetId}`)
        .then((fresh) => {
          if (!fresh || !fresh.id || activeEditIdRef.current !== targetId) return
          setCode(fresh.code ?? '')
          setName(fresh.name ?? '')
          setAddress(fresh.address ?? '')
          setCity(fresh.city ?? '')
          setPhone(fresh.phone ?? '')
          setDayCutoff((fresh.dayCutoff ?? '00:00').slice(0, 5))
          setTakeawayEnabled(fresh.takeawayEnabled ?? true)
          setOnlineBookingEnabled(fresh.onlineBookingEnabled ?? true)
          setManagerId(fresh.managerId ?? null)
          setEditingBranch(fresh)
        })
        .catch(() => {})
    }
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    if (saving) return
    const rawPhone = phone.trim()
    if (rawPhone && !isValidVnPhone(rawPhone)) {
      setError(VN_PHONE_ERROR)
      return
    }
    const normalizedPhone = rawPhone ? normalizeVnPhone(rawPhone) : undefined
    setSaving(true)
    setError('')
    try {
      if (editingBranch?.id) {
        await put(`/branches/${editingBranch.id}`, {
          name: name.trim(),
          address: address.trim(),
          city: city.trim(),
          phone: normalizedPhone,
          dayCutoff: dayCutoff || '00:00',
          takeawayEnabled,
          onlineBookingEnabled,
        })
        if (managerId !== (editingBranch.managerId ?? null)) {
          if (managerId != null) {
            await put(`/branches/${editingBranch.id}/manager`, { staffId: managerId, lockPrevious: false })
          } else {
            await del(`/branches/${editingBranch.id}/manager`)
          }
        }
        toast('Đã cập nhật chi nhánh')
      } else {
        await post('/branches', {
          code: code.trim().toUpperCase(),
          name: name.trim(),
          address: address.trim(),
          city: city.trim(),
          phone: normalizedPhone,
          dayCutoff: dayCutoff || '00:00',
          takeawayEnabled,
          onlineBookingEnabled,
          managerId,
        })
        toast('Đã tạo chi nhánh mới')
      }
      closeModal()
      invalidatePublicBranchesCache()
      await Promise.all([loadAllBranches(), reloadBranches(), loadManagers()])
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Lỗi khi lưu chi nhánh')
    } finally {
      setSaving(false)
    }
  }

  const toggleStatus = async (b: BranchResponse, e: React.MouseEvent) => {
    e.stopPropagation()
    if (!b.id || togglingId === b.id) return
    const nextStatus = b.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'
    setTogglingId(b.id)
    try {
      await put(`/branches/${b.id}/status`, { status: nextStatus })
      toast(
        b.status === 'CLOSED'
          ? `Đã khôi phục chi nhánh ${b.code}`
          : `Đã đổi trạng thái chi nhánh thành ${nextStatus === 'ACTIVE' ? 'Đang hoạt động' : 'Tạm ngưng'}`,
      )
      invalidatePublicBranchesCache()
      await Promise.all([loadAllBranches(), reloadBranches()])
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Không đổi được trạng thái', true)
    } finally {
      setTogglingId(null)
    }
  }

  const handleDeleteBranch = async (b: BranchResponse, e: React.MouseEvent) => {
    e.stopPropagation()
    if (!b.id || deletingId === b.id) return
    const ok = await confirmDialog({
      title: `Xóa chi nhánh "${b.code} · ${b.name}"?`,
      message:
        'Chi nhánh sẽ ngừng nhận đơn, ẩn khỏi trang web và chuyển vào mục Đã xóa / Lưu trữ (toàn bộ lịch sử hóa đơn và báo cáo vẫn được giữ nguyên).',
      confirmLabel: 'Xóa chi nhánh',
      cancelLabel: 'Huỷ',
      danger: true,
    })
    if (!ok) return
    setDeletingId(b.id)
    try {
      await del(`/branches/${b.id}`)
      toast(`Đã xóa chi nhánh ${b.code} (chuyển vào lưu trữ)`)
      invalidatePublicBranchesCache()
      await Promise.all([loadAllBranches(), reloadBranches()])
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Không xóa được chi nhánh', true)
    } finally {
      setDeletingId(null)
    }
  }

  const activeBranches = branchList.filter((b) => b.status !== 'CLOSED')
  const archivedBranches = branchList.filter((b) => b.status === 'CLOSED')
  const visibleBranches = viewTab === 'archived' ? archivedBranches : activeBranches

  return (
    <div className="ap-page">
      <PageHeading
        kicker="SAVORIS · HỆ THỐNG"
        title="Danh sách chi nhánh"
        subtitle="Quản lý thông tin, giờ chốt ngày, trạng thái hoạt động và người quản lý cơ sở."
        actions={
          isOwner && (
            <button className="ap-primary" onClick={openCreate} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Plus size={16} /> Thêm chi nhánh
            </button>
          )
        }
      />

      {error && <div className="ap-error" style={{ color: '#ff6b6b', marginBottom: '1rem' }}>{error}</div>}

      {(isOwner || archivedBranches.length > 0) && (
        <div className="ad-tabs" role="tablist" aria-label="Bộ lọc chi nhánh" style={{ marginBottom: '1rem' }}>
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === 'active'}
            className={viewTab === 'active' ? 'is-on' : ''}
            onClick={() => setViewTab('active')}
          >
            Đang sử dụng ({activeBranches.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === 'archived'}
            className={viewTab === 'archived' ? 'is-on' : ''}
            onClick={() => setViewTab('archived')}
          >
            Đã xóa / Lưu trữ ({archivedBranches.length})
          </button>
        </div>
      )}

      {visibleBranches.length === 0 ? (
        <div className="ap-empty">
          {viewTab === 'archived' ? 'Chưa có chi nhánh nào trong mục lưu trữ.' : 'Chưa có chi nhánh nào đang hoạt động.'}
        </div>
      ) : (
        <div className="ad-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '0.85rem' }}>
          {visibleBranches.map((b) => (
            <div
              key={b.id}
              className="ad-card"
              onClick={() => navigate(`/admin/branches/${b.id}`)}
              style={{
                background: b.status === 'ACTIVE' ? '#ffffff' : '#f8fafc',
                border: `1px solid ${b.status === 'ACTIVE' ? '#e5e7eb' : '#cbd5e1'}`,
                borderRadius: '11px',
                padding: '0.95rem 1.05rem',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                boxShadow: '0 1px 3px rgba(15,23,42,0.05)',
                transition: 'border-color 0.2s, box-shadow 0.2s',
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.55rem' }}>
                  <div>
                    <span style={{ fontSize: '0.75rem', color: '#64748B', fontWeight: 700, letterSpacing: '0.04em' }}>{b.code}</span>
                    <h3 style={{ margin: '0.15rem 0', color: '#111827', fontSize: '1rem' }}>{b.name}</h3>
                  </div>
                  <span className={`ap-status${b.status === 'ACTIVE' ? ' active' : ''}`}>
                    {b.status === 'ACTIVE' ? 'Đang hoạt động' : b.status === 'INACTIVE' ? 'Tạm ngưng' : 'Đã xóa / Lưu trữ'}
                  </span>
                </div>

                <div style={{ fontSize: '0.82rem', color: '#4b5563', display: 'flex', flexDirection: 'column', gap: '0.28rem', marginBottom: '0.75rem' }}>
                  <div>Địa chỉ: {b.address || 'Chưa cập nhật địa chỉ'}</div>
                  <div>Điện thoại: {b.phone || '—'}</div>
                  <div>Giờ chốt ngày: <b style={{ color: '#111827' }}>{b.dayCutoff || '00:00'}</b></div>
                  <div>Quản lý: <b style={{ color: '#111827' }}>{b.managerName || 'Chưa gán'}</b></div>
                  <div style={{ display: 'flex', gap: '0.65rem', marginTop: '0.2rem' }}>
                    <span style={{ fontSize: '0.76rem', color: b.takeawayEnabled !== false ? '#059669' : '#9ca3af', fontWeight: 500 }}>
                      {b.takeawayEnabled !== false ? '✓ Bán mang về' : '✕ Mang về tắt'}
                    </span>
                    <span style={{ fontSize: '0.76rem', color: b.onlineBookingEnabled !== false ? '#059669' : '#9ca3af', fontWeight: 500 }}>
                      {b.onlineBookingEnabled !== false ? '✓ Đặt bàn web' : '✕ Đặt bàn tắt'}
                    </span>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #f3f4f6', paddingTop: '0.6rem', gap: '0.45rem' }}>
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                  {isOwner && b.status !== 'CLOSED' && (
                    <>
                      <button
                        className="ap-secondary"
                        onClick={(e) => openEdit(b, e)}
                        title="Sửa thông tin"
                        style={{ padding: '0.28rem 0.55rem', minHeight: '30px', fontSize: '0.77rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
                      >
                        <Edit2 size={13} /> Sửa
                      </button>
                      <button
                        className="ap-secondary"
                        disabled={togglingId === b.id}
                        onClick={(e) => void toggleStatus(b, e)}
                        title={b.status === 'ACTIVE' ? 'Tạm ngưng' : 'Bật lại'}
                        style={{ padding: '0.28rem 0.55rem', minHeight: '30px', fontSize: '0.77rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
                      >
                        <Power size={13} /> {b.status === 'ACTIVE' ? 'Tắt' : 'Bật'}
                      </button>
                      <button
                        className="ap-secondary"
                        disabled={deletingId === b.id}
                        onClick={(e) => void handleDeleteBranch(b, e)}
                        title="Xóa (lưu trữ) chi nhánh"
                        style={{
                          padding: '0.28rem 0.55rem',
                          minHeight: '30px',
                          fontSize: '0.77rem',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.25rem',
                          color: '#dc2626',
                          borderColor: '#fecaca',
                          background: '#fff5f5',
                        }}
                      >
                        <Trash2 size={13} /> Xóa
                      </button>
                    </>
                  )}
                  {isOwner && b.status === 'CLOSED' && (
                    <button
                      className="ap-secondary"
                      disabled={togglingId === b.id}
                      onClick={(e) => void toggleStatus(b, e)}
                      title="Khôi phục chi nhánh"
                      style={{ padding: '0.28rem 0.55rem', minHeight: '30px', fontSize: '0.77rem', display: 'flex', alignItems: 'center', gap: '0.25rem', color: '#059669', borderColor: '#a7f3d0' }}
                    >
                      <RotateCcw size={13} /> Khôi phục
                    </button>
                  )}
                </div>
                <span style={{ fontSize: '0.79rem', color: '#0F172A', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.2rem', flexShrink: 0 }}>
                  Chi tiết <ChevronRight size={14} />
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {editingBranch && (
        <div className="ap-dialog" role="dialog" aria-modal="true" onClick={closeModal}>
          <div onClick={(e) => e.stopPropagation()}>
            <form className="ap-form" onSubmit={handleSave}>
              <h2>{editingBranch.id ? `Chỉnh sửa chi nhánh ${editingBranch.code}` : 'Thêm chi nhánh mới'}</h2>
              {error && <p role="alert" style={{ color: '#dc2626', margin: 0, fontSize: '0.88rem' }}>{error}</p>}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '0.75rem' }}>
                <label>Mã chi nhánh<input required maxLength={50} disabled={Boolean(editingBranch.id)} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Nhập mã chi nhánh" /></label>
                <label>Tên chi nhánh<input required maxLength={150} value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên chi nhánh" /></label>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.75rem' }}>
                <label>Địa chỉ<input required maxLength={500} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Địa chỉ cụ thể" /></label>
                <label>Thành phố / Tỉnh<input required maxLength={100} value={city} onChange={(e) => setCity(e.target.value)} placeholder="Nhập thành phố / tỉnh" /></label>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <label>Số điện thoại<input type="tel" maxLength={15} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Nhập số điện thoại" /></label>
                <label>Giờ chốt ngày<input type="time" value={dayCutoff} onChange={(e) => setDayCutoff(e.target.value)} /></label>
              </div>
              <label>
                Người quản lý cơ sở
                <select value={managerId ?? ''} onChange={(e) => setManagerId(e.target.value ? Number(e.target.value) : null)}>
                  <option value="">Chưa gán quản lý</option>
                  {managers.map((m) => {
                    const assignedBranch = branchList.find((br) => br.id === m.branchId)
                    return (
                      <option key={m.id} value={m.id}>
                        {m.fullName} ({m.username}){assignedBranch ? ` · ${assignedBranch.code}` : ''}
                      </option>
                    )
                  })}
                </select>
              </label>
              <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap' }}>
                <label className="ad-check"><input type="checkbox" checked={takeawayEnabled} onChange={(e) => setTakeawayEnabled(e.target.checked)} /> Nhận đơn mang về</label>
                <label className="ad-check"><input type="checkbox" checked={onlineBookingEnabled} onChange={(e) => setOnlineBookingEnabled(e.target.checked)} /> Nhận đặt bàn online</label>
              </div>
              <footer>
                <button type="button" className="ap-secondary" onClick={closeModal}>Hủy</button>
                <button type="submit" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu chi nhánh'}</button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
