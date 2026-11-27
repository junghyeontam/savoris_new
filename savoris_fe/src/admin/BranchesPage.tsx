import { useState, useEffect, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronRight, Edit2, Plus, Power } from 'lucide-react'
import { ApiError, get, post, put } from '../api/client'
import type { BranchResponse, StaffResponse } from '../api/types'
import { useAuth } from '../auth'
import { PageHeading } from './shared'
import { useToast } from '../components/Toast'

export function BranchesPage() {
  const { branches, reloadBranches, can } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [managers, setManagers] = useState<StaffResponse[]>([])
  const [error, setError] = useState('')
  const [editingBranch, setEditingBranch] = useState<Partial<BranchResponse> | null>(null)
  const [saving, setSaving] = useState(false)

  // Form fields
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [dayCutoff, setDayCutoff] = useState('00:00')
  const [takeawayEnabled, setTakeawayEnabled] = useState(true)
  const [onlineBookingEnabled, setOnlineBookingEnabled] = useState(true)
  const [managerId, setManagerId] = useState<number | null>(null)

  const isOwner = can('BRANCH_MANAGE')

  useEffect(() => {
    get<StaffResponse[]>('/staff').then((list) => {
      setManagers((list ?? []).filter((s) => s.role === 'BRANCH_MANAGER'))
    }).catch(() => {})
  }, [])

  const openCreate = () => {
    setCode('')
    setName('')
    setAddress('')
    setPhone('')
    setEmail('')
    setDayCutoff('00:00')
    setTakeawayEnabled(true)
    setOnlineBookingEnabled(true)
    setManagerId(null)
    setEditingBranch({})
  }

  const openEdit = (b: BranchResponse, e: React.MouseEvent) => {
    e.stopPropagation()
    setCode(b.code ?? '')
    setName(b.name ?? '')
    setAddress(b.address ?? '')
    setPhone(b.phone ?? '')
    setEmail(b.email ?? '')
    setDayCutoff(b.dayCutoff ?? '00:00')
    setTakeawayEnabled(b.takeawayEnabled ?? true)
    setOnlineBookingEnabled(b.onlineBookingEnabled ?? true)
    setManagerId(b.managerId ?? null)
    setEditingBranch(b)
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      if (editingBranch?.id) {
        await put(`/branches/${editingBranch.id}`, {
          code: code.trim().toUpperCase(),
          name: name.trim(),
          address: address.trim(),
          phone: phone.trim(),
          email: email.trim(),
          dayCutoff,
          takeawayEnabled,
          onlineBookingEnabled,
        })
        if (managerId !== editingBranch.managerId) {
          await put(`/branches/${editingBranch.id}/manager`, { managerId })
        }
        toast('Đã cập nhật chi nhánh')
      } else {
        await post('/branches', {
          code: code.trim().toUpperCase(),
          name: name.trim(),
          address: address.trim(),
          phone: phone.trim(),
          email: email.trim(),
          dayCutoff,
          takeawayEnabled,
          onlineBookingEnabled,
          managerId,
        })
        toast('Đã tạo chi nhánh mới')
      }
      setEditingBranch(null)
      await reloadBranches()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Lỗi khi lưu chi nhánh')
    } finally {
      setSaving(false)
    }
  }

  const toggleStatus = async (b: BranchResponse, e: React.MouseEvent) => {
    e.stopPropagation()
    const nextStatus = b.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'
    try {
      await put(`/branches/${b.id}/status`, { status: nextStatus })
      toast(`Đã đổi trạng thái chi nhánh thành ${nextStatus === 'ACTIVE' ? 'Đang hoạt động' : 'Tạm ngưng'}`)
      await reloadBranches()
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Không đổi được trạng thái', true)
    }
  }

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

      <div className="ad-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '1rem' }}>
        {branches.map((b) => (
          <div
            key={b.id}
            className="ad-card"
            onClick={() => navigate(`/admin/branches/${b.id}`)}
            style={{
              background: '#ffffff',
              border: '1px solid #e5e7eb',
              borderRadius: '12px',
              padding: '1.25rem',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              boxShadow: '0 1px 3px rgba(15,23,42,0.05)',
              transition: 'border-color 0.2s, box-shadow 0.2s',
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
                <div>
                  <span style={{ fontSize: '0.78rem', color: '#2563eb', fontWeight: 700, letterSpacing: '0.04em' }}>{b.code}</span>
                  <h3 style={{ margin: '0.2rem 0', color: '#111827', fontSize: '1.08rem' }}>{b.name}</h3>
                </div>
                <span className={`ap-status${b.status === 'ACTIVE' ? ' active' : ''}`}>
                  {b.status === 'ACTIVE' ? 'Đang hoạt động' : b.status === 'INACTIVE' ? 'Tạm ngưng' : 'Lưu trữ'}
                </span>
              </div>

              <div style={{ fontSize: '0.85rem', color: '#4b5563', display: 'flex', flexDirection: 'column', gap: '0.35rem', marginBottom: '1rem' }}>
                <div>Địa chỉ: {b.address || 'Chưa cập nhật địa chỉ'}</div>
                <div>Điện thoại: {b.phone || '—'}</div>
                <div>Giờ chốt ngày: <b style={{ color: '#111827' }}>{b.dayCutoff || '00:00'}</b></div>
                <div>Quản lý: <b style={{ color: '#111827' }}>{b.managerName || 'Chưa gán'}</b></div>
                <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.25rem' }}>
                  <span style={{ fontSize: '0.78rem', color: b.takeawayEnabled !== false ? '#059669' : '#9ca3af', fontWeight: 500 }}>
                    {b.takeawayEnabled !== false ? '✓ Bán mang về' : '✕ Mang về tắt'}
                  </span>
                  <span style={{ fontSize: '0.78rem', color: b.onlineBookingEnabled !== false ? '#059669' : '#9ca3af', fontWeight: 500 }}>
                    {b.onlineBookingEnabled !== false ? '✓ Đặt bàn web' : '✕ Đặt bàn tắt'}
                  </span>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #f3f4f6', paddingTop: '0.75rem' }}>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                {isOwner && (
                  <>
                    <button
                      className="ap-secondary"
                      onClick={(e) => openEdit(b, e)}
                      title="Sửa thông tin"
                      style={{ padding: '0.35rem 0.65rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
                    >
                      <Edit2 size={13} /> Sửa
                    </button>
                    <button
                      className="ap-secondary"
                      onClick={(e) => void toggleStatus(b, e)}
                      title={b.status === 'ACTIVE' ? 'Tạm ngưng' : 'Bật lại'}
                      style={{ padding: '0.35rem 0.65rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
                    >
                      <Power size={13} /> {b.status === 'ACTIVE' ? 'Tắt' : 'Bật'}
                    </button>
                  </>
                )}
              </div>
              <span style={{ fontSize: '0.82rem', color: '#2563eb', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.2rem' }}>
                Chi tiết <ChevronRight size={14} />
              </span>
            </div>
          </div>
        ))}
      </div>

      {editingBranch && (
        <div className="ap-dialog" role="dialog" aria-modal="true" onClick={() => setEditingBranch(null)}>
          <div onClick={(e) => e.stopPropagation()}>
            <form className="ap-form" onSubmit={handleSave}>
              <h2>{editingBranch.id ? `Chỉnh sửa chi nhánh ${editingBranch.code}` : 'Thêm chi nhánh mới'}</h2>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '0.75rem' }}>
                <label>Mã chi nhánh<input required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="VD: CN05" /></label>
                <label>Tên chi nhánh<input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên chi nhánh" /></label>
              </div>
              <label>Địa chỉ<input required value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Địa chỉ cụ thể" /></label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <label>Số điện thoại<input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="SĐT liên hệ" /></label>
                <label>Giờ chốt ngày<input type="time" value={dayCutoff} onChange={(e) => setDayCutoff(e.target.value)} /></label>
              </div>
              <label>
                Người quản lý cơ sở
                <select value={managerId ?? ''} onChange={(e) => setManagerId(e.target.value ? Number(e.target.value) : null)}>
                  <option value="">Chưa gán quản lý</option>
                  {managers.map((m) => (
                    <option key={m.id} value={m.id}>{m.fullName} ({m.username})</option>
                  ))}
                </select>
              </label>
              <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap' }}>
                <label className="ad-check"><input type="checkbox" checked={takeawayEnabled} onChange={(e) => setTakeawayEnabled(e.target.checked)} /> Nhận đơn mang về</label>
                <label className="ad-check"><input type="checkbox" checked={onlineBookingEnabled} onChange={(e) => setOnlineBookingEnabled(e.target.checked)} /> Nhận đặt bàn online</label>
              </div>
              <footer>
                <button type="button" className="ap-secondary" onClick={() => setEditingBranch(null)}>Hủy</button>
                <button type="submit" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu chi nhánh'}</button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
