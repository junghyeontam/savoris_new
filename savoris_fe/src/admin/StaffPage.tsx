import { useState, useEffect, type FormEvent } from 'react'
import {
  KeyRound,
  Lock,
  Plus,
  Unlock,
  Pencil,
  Trash2,
  Search,
  Users,
  X,
  Eye,
  EyeOff,
  AlertCircle,
  ShieldCheck,
} from 'lucide-react'
import { ApiError, get, post, put, del } from '../api/client'
import type { BranchResponse, StaffResponse } from '../api/types'
import { VN_PHONE_ERROR, isValidVnPhone, normalizeVnPhone } from '../lib/phone'
import { useAuth } from '../auth'
import { BRANCH_TEAM, CHAIN_ROLES, ROLE_MATRIX, ROLE_NAME, ROLES, type Role } from '../lib/access'
import { useToast } from '../components/Toast'
import { passwordProblem } from '../pages/ChangePassword'
import './staff-page.css'

// Avatar background generator from string hash
function getAvatarBg(str: string): string {
  const colors = [
    '#4F46E5', // Indigo
    '#2563EB', // Blue
    '#7C3AED', // Violet
    '#0D9488', // Teal
    '#D97706', // Amber
    '#059669', // Emerald
    '#DB2777', // Pink
    '#475569', // Slate
  ]
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash)
  }
  return colors[Math.abs(hash) % colors.length]
}

// Format datetime to HH:mm dd/MM/yy (e.g. 21:57 02/06/26)
function formatDateTime(val?: string): string {
  if (!val) return '—'
  try {
    const d = new Date(val)
    if (isNaN(d.getTime())) return '—'
    const hh = String(d.getHours()).padStart(2, '0')
    const mm = String(d.getMinutes()).padStart(2, '0')
    const dd = String(d.getDate()).padStart(2, '0')
    const MM = String(d.getMonth() + 1).padStart(2, '0')
    const yy = String(d.getFullYear()).slice(-2)
    return `${hh}:${mm} ${dd}/${MM}/${yy}`
  } catch {
    return '—'
  }
}

// Display role mapping aligned with SAVORIS 4-role consolidated matrix
const ROLE_DISPLAY: Record<string, { label: string; className: string }> = {
  OWNER: { label: 'Quản trị chuỗi', className: 'role-owner' },
  BRANCH_MANAGER: { label: 'Quản lý cơ sở', className: 'role-manager' },
  CASHIER: { label: 'Máy POS Quầy', className: 'role-cashier' },
  KITCHEN: { label: 'Màn hình Bếp & Bar', className: 'role-kitchen' },
}

const ROLE_CODE_PREFIX: Record<Role, string> = {
  OWNER: 'AD',
  BRANCH_MANAGER: 'QL',
  CASHIER: 'POS',
  KITCHEN: 'KDS',
}

function suggestStaffCode(role: Role, existing: StaffResponse[], branchCode?: string): string {
  const rolePrefix = ROLE_CODE_PREFIX[role] ?? 'NV'
  const cleanBranch = branchCode ? branchCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8) : ''
  const prefix = cleanBranch && !CHAIN_ROLES.includes(role) ? `${cleanBranch}-${rolePrefix}` : rolePrefix
  const taken = new Set(existing.map((s) => (s.code ?? '').toUpperCase()))
  for (let i = 1; i <= 999; i++) {
    const candidate = `${prefix}${String(i).padStart(2, '0')}`.slice(0, 20)
    if (!taken.has(candidate)) return candidate
  }
  return `${prefix}${Date.now().toString().slice(-4)}`.slice(0, 20)
}

export function StaffPage() {
  const { session, can, chainWide, branches } = useAuth()
  const toast = useToast()
  const [tab, setTab] = useState<'staff' | 'roles'>('staff')
  const [staffList, setStaffList] = useState<StaffResponse[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('')
  const [filterRole, setFilterRole] = useState('')
  const [filterBranch, setFilterBranch] = useState('')
  const [filterStatus, setFilterStatus] = useState<'CURRENT' | 'ACTIVE' | 'LOCKED' | 'RESIGNED' | 'ALL'>('CURRENT')

  // Modal Create / Edit
  const [editingStaff, setEditingStaff] = useState<Partial<StaffResponse> | null>(null)
  const [staffCode, setStaffCode] = useState('')
  const [codeTouched, setCodeTouched] = useState(false)
  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [showInitialPassword, setShowInitialPassword] = useState(false)
  const [selectedRole, setSelectedRole] = useState<Role>('CASHIER')
  const [selectedBranchId, setSelectedBranchId] = useState<number | null>(null)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  // Modal Đổi Mật Khẩu
  const [passwordStaff, setPasswordStaff] = useState<StaffResponse | null>(null)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [passwordError, setPasswordError] = useState('')
  const [passwordSaving, setPasswordSaving] = useState(false)

  // Confirm delete modal
  const [deleteStaffTarget, setDeleteStaffTarget] = useState<StaffResponse | null>(null)
  const [deleting, setDeleting] = useState(false)

  const isOwner = can('BRANCH_MANAGE')
  const canManageStaff = can('STAFF_MANAGE')
  const ownBranchId = session?.staff?.branchId
  const selfId = session?.staff?.id
  const [allBranches, setAllBranches] = useState<BranchResponse[]>(branches)
  const branchLookup = allBranches.length > 0 ? allBranches : branches

  useEffect(() => {
    setAllBranches(branches)
    if (!isOwner) return
    let active = true
    get<BranchResponse[]>('/branches?all=true')
      .then((list) => {
        if (active && Array.isArray(list) && list.length > 0 && list.every((b) => typeof b.name === 'string')) {
          setAllBranches(list)
        }
      })
      .catch(() => {})
    return () => { active = false }
  }, [isOwner, branches])

  const allowedRolesToCreate: Role[] = isOwner ? [...ROLES] : [...BRANCH_TEAM]
  const isSelectedChainRole = CHAIN_ROLES.includes(selectedRole)

  const canManageRow = (s: StaffResponse): boolean => {
    if (!canManageStaff) return false
    if (isOwner) return true
    return s.branchId === ownBranchId && BRANCH_TEAM.includes(s.role as Role)
  }

  const branchLabelById = (id?: number | null) => {
    if (id == null) return 'Toàn chuỗi'
    const hit = branchLookup.find((b) => b.id === id)
    return hit ? `${hit.code} · ${hit.name}` : `CN#${id}`
  }

  const loadStaff = async () => {
    setLoading(true)
    setError('')
    try {
      const data = await get<StaffResponse[]>('/staff')
      setStaffList(data ?? [])
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không tải được danh sách tài khoản')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (tab === 'staff') void loadStaff()
  }, [tab])

  const defaultBranchForRole = (role: Role): number | null => {
    if (CHAIN_ROLES.includes(role)) return null
    if (!isOwner) return ownBranchId ?? null
    if (filterBranch) return Number(filterBranch)
    return branches[0]?.id ?? null
  }

  const ownBranchCode = !isOwner && ownBranchId != null
    ? branchLookup.find((b) => b.id === ownBranchId)?.code ?? `CN${ownBranchId}`
    : undefined

  const openCreate = () => {
    const initialRole: Role = 'CASHIER'
    setStaffCode(suggestStaffCode(initialRole, staffList, ownBranchCode))
    setCodeTouched(false)
    setFullName('')
    setUsername('')
    setEmail('')
    setPhone('')
    setPassword('')
    setShowInitialPassword(false)
    setSelectedRole(initialRole)
    setSelectedBranchId(defaultBranchForRole(initialRole))
    setFormError('')
    setEditingStaff({})
  }

  const openEdit = (s: StaffResponse) => {
    const role = (s.role as Role) ?? 'CASHIER'
    setStaffCode(s.code ?? '')
    setCodeTouched(true)
    setFullName(s.fullName ?? '')
    setUsername(s.username ?? '')
    setEmail(s.email ?? '')
    setPhone(s.phone ?? '')
    setPassword('')
    setShowInitialPassword(false)
    setSelectedRole(role)
    setSelectedBranchId(CHAIN_ROLES.includes(role) ? null : (s.branchId ?? defaultBranchForRole(role)))
    setFormError('')
    setEditingStaff(s)
  }

  const handleRoleChange = (nextRole: Role) => {
    setSelectedRole(nextRole)
    if (CHAIN_ROLES.includes(nextRole)) {
      setSelectedBranchId(null)
    } else if (selectedBranchId == null) {
      setSelectedBranchId(defaultBranchForRole(nextRole))
    }
    if (!editingStaff?.id && !codeTouched) {
      setStaffCode(suggestStaffCode(nextRole, staffList, ownBranchCode))
    }
  }

  const openPasswordModal = (s: StaffResponse) => {
    setPasswordStaff(s)
    setNewPassword('')
    setConfirmPassword('')
    setShowNewPassword(false)
    setShowConfirmPassword(false)
    setPasswordError('')
  }

  const handleSaveStaff = async (e: FormEvent) => {
    e.preventDefault()
    setFormError('')

    const cleanName = fullName.trim()
    const cleanCode = staffCode.trim().toUpperCase()
    const cleanUsername = username.trim()
    const cleanEmail = email.trim()
    const rawPhone = phone.trim()
    const cleanPhone = rawPhone ? normalizeVnPhone(rawPhone) : ''

    if (!cleanName) {
      setFormError('Vui lòng nhập tên tài khoản / máy trạm.')
      return
    }
    if (!editingStaff?.id) {
      if (!cleanCode) {
        setFormError('Vui lòng nhập mã tài khoản (ví dụ: POS01, KDS01, QL02).')
        return
      }
      if (cleanUsername.length < 3) {
        setFormError('Tên đăng nhập cần tối thiểu 3 ký tự.')
        return
      }
      const problem = passwordProblem(password, cleanUsername)
      if (problem) {
        setFormError(problem)
        return
      }
    }
    if (rawPhone && !isValidVnPhone(rawPhone)) {
      setFormError(VN_PHONE_ERROR)
      return
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFormError('Địa chỉ email không hợp lệ.')
      return
    }

    const effectiveBranchId = CHAIN_ROLES.includes(selectedRole) ? null : selectedBranchId
    if (!CHAIN_ROLES.includes(selectedRole) && effectiveBranchId == null) {
      setFormError(`Vai trò ${ROLE_DISPLAY[selectedRole]?.label ?? selectedRole} bắt buộc phải gắn với một chi nhánh.`)
      return
    }

    setSaving(true)
    try {
      if (editingStaff?.id) {
        await put(`/staff/${editingStaff.id}`, {
          fullName: cleanName,
          email: cleanEmail || undefined,
          phone: cleanPhone || undefined,
          role: selectedRole,
          branchId: effectiveBranchId,
        })
        toast('Đã cập nhật thông tin tài khoản')
      } else {
        await post('/staff', {
          code: cleanCode,
          fullName: cleanName,
          username: cleanUsername,
          email: cleanEmail || undefined,
          phone: cleanPhone || undefined,
          password,
          role: selectedRole,
          branchId: effectiveBranchId,
        })
        toast(`Đã tạo tài khoản @${cleanUsername} (${ROLE_DISPLAY[selectedRole]?.label ?? selectedRole})`)
      }
      setEditingStaff(null)
      setError('')
      void loadStaff()
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Lỗi khi lưu tài khoản')
    } finally {
      setSaving(false)
    }
  }

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault()
    if (!passwordStaff?.id) return

    const problem = passwordProblem(newPassword, passwordStaff.username)
    if (problem) {
      setPasswordError(problem)
      return
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('Mật khẩu xác nhận không khớp')
      return
    }

    setPasswordSaving(true)
    setPasswordError('')
    try {
      await put(`/staff/${passwordStaff.id}/password`, { newPassword })
      toast(`Đã đổi mật khẩu cho tài khoản @${passwordStaff.username} thành công`)
      setPasswordStaff(null)
      setNewPassword('')
      setConfirmPassword('')
    } catch (err) {
      setPasswordError(err instanceof ApiError ? err.message : 'Không đổi được mật khẩu')
    } finally {
      setPasswordSaving(false)
    }
  }

  const toggleLock = async (s: StaffResponse) => {
    try {
      if (s.status === 'LOCKED') {
        await put(`/staff/${s.id}/unlock`, {})
        toast(`Đã mở khóa tài khoản @${s.username}`)
      } else {
        await put(`/staff/${s.id}/lock`, {})
        toast(`Đã khóa tài khoản @${s.username}`)
      }
      void loadStaff()
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Thao tác không thành công', true)
    }
  }

  const handleDeleteStaff = async () => {
    if (!deleteStaffTarget?.id) return
    setDeleting(true)
    try {
      await del(`/staff/${deleteStaffTarget.id}`)
      toast(`Đã ngưng sử dụng tài khoản @${deleteStaffTarget.username}`)
      setDeleteStaffTarget(null)
      void loadStaff()
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Không thể xóa tài khoản', true)
    } finally {
      setDeleting(false)
    }
  }

  // Filter staff rows
  const filteredStaff = staffList.filter((s) => {
    if (!chainWide && s.branchId !== ownBranchId) return false
    if (filterBranch && String(s.branchId ?? '') !== filterBranch) return false
    if (filterRole && s.role !== filterRole) return false
    if (filterStatus === 'CURRENT' && s.status === 'RESIGNED') return false
    if (filterStatus !== 'ALL' && filterStatus !== 'CURRENT' && s.status !== filterStatus) return false

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim()
      const matchName = (s.fullName ?? '').toLowerCase().includes(q)
      const matchUsername = (s.username ?? '').toLowerCase().includes(q)
      const matchCode = (s.code ?? '').toLowerCase().includes(q)
      const matchEmail = (s.email ?? '').toLowerCase().includes(q)
      const matchPhone = (s.phone ?? '').toLowerCase().includes(q)
      if (!matchName && !matchUsername && !matchCode && !matchEmail && !matchPhone) return false
    }

    return true
  })

  return (
    <div className="account-page">
      {/* Header */}
      <div className="account-header">
        <div className="account-header-left">
          <h1 className="account-title">Quản lý Tài khoản</h1>
          <p className="account-subtitle">
            {chainWide
              ? 'Quản lý tài khoản quản trị & máy trạm vận hành toàn hệ thống'
              : 'Quản lý tài khoản máy trạm (Máy POS Quầy, Màn hình Bếp & Bar) thuộc chi nhánh của bạn'}
          </p>
        </div>
        {canManageStaff && (
          <button className="account-btn-add" onClick={openCreate}>
            <Plus size={15} /> Thêm tài khoản
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="account-tabs">
        <button
          className={`account-tab-btn ${tab === 'staff' ? 'is-active' : ''}`}
          onClick={() => setTab('staff')}
        >
          <Users size={14} /> Danh sách tài khoản
        </button>
        <button
          className={`account-tab-btn ${tab === 'roles' ? 'is-active' : ''}`}
          onClick={() => setTab('roles')}
        >
          <ShieldCheck size={14} /> Phân quyền 4 vai trò
        </button>
      </div>

      {tab === 'staff' ? (
        <div>
          {/* Search and Filters bar */}
          <div className="account-filter-bar">
            <div className="account-search-wrap">
              <span className="account-search-icon">
                <Search size={14} />
              </span>
              <input
                type="text"
                className="account-search-input"
                placeholder="Tìm mã tài khoản, username, tên trạm, email..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div className="account-filter-group">
              {chainWide && (
                <select
                  className="account-select"
                  value={filterBranch}
                  onChange={(e) => setFilterBranch(e.target.value)}
                >
                  <option value="">Tất cả chi nhánh</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} · {b.name}
                    </option>
                  ))}
                </select>
              )}

              <select
                className="account-select"
                value={filterRole}
                onChange={(e) => setFilterRole(e.target.value)}
              >
                <option value="">Tất cả vai trò</option>
                {(isOwner ? ROLES : ROLES.filter((r) => !CHAIN_ROLES.includes(r))).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_DISPLAY[r]?.label || ROLE_NAME[r] || r}
                  </option>
                ))}
              </select>

              <select
                className="account-select"
                aria-label="Lọc trạng thái"
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value as 'CURRENT' | 'ACTIVE' | 'LOCKED' | 'RESIGNED' | 'ALL')}
              >
                <option value="CURRENT">Đang hoạt động &amp; Bị khóa</option>
                <option value="ACTIVE">Đang hoạt động</option>
                <option value="LOCKED">Bị khóa</option>
                <option value="RESIGNED">Đã ngưng sử dụng</option>
                <option value="ALL">Tất cả trạng thái</option>
              </select>
            </div>
          </div>

          {error && (
            <div className="account-form-error" style={{ marginBottom: 16 }}>
              <AlertCircle size={16} /> {error}
            </div>
          )}

          {/* Table Card */}
          <div className="account-card">
            {loading ? (
              <div className="account-empty">Đang tải danh sách tài khoản…</div>
            ) : filteredStaff.length === 0 ? (
              <div className="account-empty">Không tìm thấy tài khoản phù hợp</div>
            ) : (
              <div className="account-table-wrap">
                <table className="account-table">
                  <thead>
                    <tr>
                      <th className="account-th">TÀI KHOẢN</th>
                      <th className="account-th">CHI NHÁNH</th>
                      <th className="account-th">LIÊN HỆ</th>
                      <th className="account-th">VAI TRÒ</th>
                      <th className="account-th">TRẠNG THÁI</th>
                      <th className="account-th">HOẠT ĐỘNG GẦN NHẤT</th>
                      <th className="account-th">THAO TÁC</th>
                    </tr>
                  </thead>
                  <tbody className="account-tbody">
                    {filteredStaff.map((s) => {
                      const displayName = s.fullName || s.username || 'User'
                      const initial = (s.fullName || s.username || 'U').charAt(0).toUpperCase()
                      const avatarBg = getAvatarBg(displayName)
                      const roleMeta = ROLE_DISPLAY[s.role ?? ''] || {
                        label: ROLE_NAME[s.role ?? ''] || s.role || 'Nhân viên',
                        className: '',
                      }
                      const branchText = branchLabelById(s.branchId)
                      const isLocked = s.status === 'LOCKED'
                      const isResigned = s.status === 'RESIGNED'
                      const manageable = canManageRow(s)
                      const isSelf = s.id === selfId

                      return (
                        <tr key={s.id}>
                          {/* Cột TÀI KHOẢN */}
                          <td className="account-td">
                            <div className="account-user-cell">
                              <div
                                className="account-avatar"
                                style={{ backgroundColor: avatarBg }}
                              >
                                {initial}
                              </div>
                              <div className="account-user-meta">
                                <span className="account-user-name" title={displayName}>{displayName}</span>
                                <span className="account-user-username" title={`@${s.username}${s.code ? ` · ${s.code}` : ''}`}>
                                  @{s.username}{s.code ? ` · ${s.code}` : ''}
                                </span>
                              </div>
                            </div>
                          </td>

                          {/* Cột CHI NHÁNH */}
                          <td className="account-td account-branch-cell" title={branchText}>{branchText}</td>

                          {/* Cột LIÊN HỆ (SĐT + Email tùy chọn) */}
                          <td className="account-td">
                            {s.phone || s.email ? (
                              <div className="account-contact-cell">
                                {s.phone && <span className="account-contact-phone">{s.phone}</span>}
                                {s.email && <span className="account-contact-email" title={s.email}>{s.email}</span>}
                              </div>
                            ) : (
                              <span style={{ color: '#94A3B8' }}>—</span>
                            )}
                          </td>

                          {/* Cột VAI TRÒ */}
                          <td className="account-td">
                            <span className={`account-role-badge ${roleMeta.className}`}>
                              {roleMeta.label}
                            </span>
                          </td>

                          {/* Cột TRẠNG THÁI */}
                          <td className="account-td">
                            {isResigned ? (
                              <span className="account-status-badge account-status-locked">
                                <span className="account-status-dot" /> Ngưng sử dụng
                              </span>
                            ) : isLocked ? (
                              <span className="account-status-badge account-status-locked">
                                <span className="account-status-dot" /> Bị khóa
                              </span>
                            ) : (
                              <span className="account-status-badge account-status-active">
                                <span className="account-status-dot" /> Hoạt động
                              </span>
                            )}
                          </td>

                          {/* Cột HOẠT ĐỘNG GẦN NHẤT */}
                          <td className="account-td account-date-cell">
                            <div className="account-contact-cell">
                              <span>{s.lastLoginAt ? formatDateTime(s.lastLoginAt) : 'Chưa đăng nhập'}</span>
                              <span className="account-contact-email">
                                Tạo: {formatDateTime(s.createdAt)}
                              </span>
                            </div>
                          </td>

                          {/* Cột THAO TÁC */}
                          <td className="account-td">
                            <div className="account-actions">
                              {manageable && !isResigned && (
                                <button
                                  className="account-action-btn edit"
                                  title="Chỉnh sửa thông tin"
                                  onClick={() => openEdit(s)}
                                >
                                  <Pencil size={13} />
                                </button>
                              )}

                              {manageable && !isSelf && !isResigned && (
                                <button
                                  className="account-action-btn password"
                                  title="Đổi mật khẩu"
                                  onClick={() => openPasswordModal(s)}
                                >
                                  <KeyRound size={13} />
                                </button>
                              )}

                              {manageable && !isSelf && !isResigned && (
                                <button
                                  className={`account-action-btn ${isLocked ? 'unlock' : 'lock'}`}
                                  title={isLocked ? 'Mở khóa tài khoản' : 'Khóa tài khoản'}
                                  onClick={() => void toggleLock(s)}
                                >
                                  {isLocked ? <Unlock size={13} /> : <Lock size={13} />}
                                </button>
                              )}

                              {manageable && !isSelf && !isResigned && (
                                <button
                                  className="account-action-btn delete"
                                  title="Ngưng sử dụng tài khoản"
                                  onClick={() => setDeleteStaffTarget(s)}
                                >
                                  <Trash2 size={13} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="account-card">
          <div className="account-table-wrap">
            <table className="account-table">
              <thead>
                <tr>
                  <th className="account-th">VAI TRÒ</th>
                  <th className="account-th">PHẠM VI</th>
                  <th className="account-th">TRANG MẶC ĐỊNH</th>
                  <th className="account-th">CHỨC NĂNG ĐƯỢC PHÉP</th>
                  <th className="account-th">GIỚI HẠN / TÁCH BIỆT NHIỆM VỤ</th>
                </tr>
              </thead>
              <tbody className="account-tbody">
                {ROLE_MATRIX.map((r) => (
                  <tr key={r.role}>
                    <td className="account-td">
                      <span className={`account-role-badge ${ROLE_DISPLAY[r.role]?.className ?? ''}`}>
                        {r.label}
                      </span>
                      <div style={{ fontSize: 11.5, color: '#64748B', marginTop: 4 }}>{r.role}</div>
                    </td>
                    <td className="account-td">{r.scope}</td>
                    <td className="account-td"><code>{r.home}</code></td>
                    <td className="account-td" style={{ lineHeight: 1.45 }}>{r.capabilities}</td>
                    <td className="account-td" style={{ color: '#64748B', lineHeight: 1.45 }}>{r.restrictions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL: ĐỔI MẬT KHẨU (CHANGE PASSWORD) */}
      {passwordStaff && (
        <div
          className="account-modal-backdrop"
          onClick={() => !passwordSaving && setPasswordStaff(null)}
        >
          <div className="account-modal" onClick={(e) => e.stopPropagation()}>
            <div className="account-modal-header">
              <div className="account-modal-header-left">
                <div className="account-modal-icon-badge amber">
                  <KeyRound size={20} />
                </div>
                <div>
                  <h3 className="account-modal-title">Đổi mật khẩu</h3>
                  <p className="account-modal-subtitle">
                    Cập nhật mật khẩu cho tài khoản <b>@{passwordStaff.username}</b>
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="account-modal-close"
                onClick={() => !passwordSaving && setPasswordStaff(null)}
              >
                <X size={18} />
              </button>
            </div>

            {/* Thông tin tài khoản được chọn */}
            <div className="account-modal-usercard">
              <div
                className="account-avatar"
                style={{
                  backgroundColor: getAvatarBg(passwordStaff.fullName || passwordStaff.username || 'U'),
                  width: 36,
                  height: 36,
                }}
              >
                {(passwordStaff.fullName || passwordStaff.username || 'U').charAt(0).toUpperCase()}
              </div>
              <div className="account-user-meta" style={{ flex: 1 }}>
                <span className="account-user-name">
                  {passwordStaff.fullName || passwordStaff.username}
                </span>
                <span className="account-user-username">
                  @{passwordStaff.username} ·{' '}
                  {ROLE_DISPLAY[passwordStaff.role ?? '']?.label || passwordStaff.role}
                </span>
              </div>
            </div>

            {passwordError && (
              <div className="account-form-error">
                <AlertCircle size={15} /> {passwordError}
              </div>
            )}

            <form onSubmit={handleResetPassword}>
              <div className="account-form-group">
                <label className="account-form-label">
                  Mật khẩu mới <span className="account-form-label-required">*</span>
                </label>
                <div className="account-form-input-wrap">
                  <input
                    required
                    type={showNewPassword ? 'text' : 'password'}
                    className="account-form-input has-icon"
                    placeholder="Nhập mật khẩu mới (tối thiểu 8 ký tự)"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="account-form-icon-btn"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    tabIndex={-1}
                  >
                    {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <span className="account-form-hint">
                  Ít nhất 8 ký tự, có cả chữ và số. Nhân viên sẽ phải đổi mật khẩu này ở lần đăng nhập tới.
                </span>
              </div>

              <div className="account-form-group">
                <label className="account-form-label">
                  Xác nhận mật khẩu mới <span className="account-form-label-required">*</span>
                </label>
                <div className="account-form-input-wrap">
                  <input
                    required
                    type={showConfirmPassword ? 'text' : 'password'}
                    className="account-form-input has-icon"
                    placeholder="Nhập lại mật khẩu mới"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="account-form-icon-btn"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    tabIndex={-1}
                  >
                    {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="account-modal-footer">
                <button
                  type="button"
                  className="account-btn-cancel"
                  onClick={() => setPasswordStaff(null)}
                  disabled={passwordSaving}
                >
                  Hủy
                </button>
                <button type="submit" className="account-btn-submit" disabled={passwordSaving}>
                  {passwordSaving ? 'Đang lưu…' : 'Lưu mật khẩu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: THÊM / SỬA TÀI KHOẢN */}
      {editingStaff && (
        <div className="account-modal-backdrop" onClick={() => !saving && setEditingStaff(null)}>
          <div className="account-modal" onClick={(e) => e.stopPropagation()}>
            <div className="account-modal-header">
              <div className="account-modal-header-left">
                <div className="account-modal-icon-badge blue">
                  <Users size={20} />
                </div>
                <div>
                  <h3 className="account-modal-title">
                    {editingStaff.id ? 'Sửa thông tin tài khoản' : 'Thêm tài khoản mới'}
                  </h3>
                  <p className="account-modal-subtitle">
                    {editingStaff.id
                      ? 'Cập nhật vai trò, chi nhánh hoặc thông tin liên hệ tài khoản'
                      : 'Tạo tài khoản quản trị hoặc máy trạm mới theo vai trò và phạm vi chi nhánh'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="account-modal-close"
                onClick={() => !saving && setEditingStaff(null)}
              >
                <X size={18} />
              </button>
            </div>

            {formError && (
              <div className="account-form-error" role="alert" style={{ marginBottom: 14 }}>
                <AlertCircle size={15} /> {formError}
              </div>
            )}

            <form onSubmit={handleSaveStaff}>
              <div className="account-form-row">
                <div className="account-form-group">
                  <label className="account-form-label" htmlFor="staff-fullname">
                    Tên tài khoản / Máy trạm <span className="account-form-label-required">*</span>
                  </label>
                  <input
                    id="staff-fullname"
                    required
                    type="text"
                    className="account-form-input"
                    placeholder="VD: POS Quầy CN01, KDS Bếp & Bar CN01, Quản lý CN01"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>

                {!editingStaff.id && (
                  <div className="account-form-group">
                    <label className="account-form-label" htmlFor="staff-code">
                      Mã tài khoản <span className="account-form-label-required">*</span>
                    </label>
                    <input
                      id="staff-code"
                      required
                      type="text"
                      maxLength={20}
                      className="account-form-input"
                      placeholder="VD: POS01, KDS01, QL02"
                      value={staffCode}
                      onChange={(e) => {
                        setCodeTouched(true)
                        setStaffCode(e.target.value.toUpperCase())
                      }}
                    />
                  </div>
                )}
              </div>

              {!editingStaff.id && (
                <div className="account-form-row">
                  <div className="account-form-group">
                    <label className="account-form-label" htmlFor="staff-username">
                      Tên đăng nhập <span className="account-form-label-required">*</span>
                    </label>
                    <input
                      id="staff-username"
                      required
                      minLength={3}
                      maxLength={100}
                      autoComplete="off"
                      type="text"
                      className="account-form-input"
                      placeholder="VD: quanly2"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                    />
                  </div>
                  <div className="account-form-group">
                    <label className="account-form-label" htmlFor="staff-password">
                      Mật khẩu ban đầu <span className="account-form-label-required">*</span>
                    </label>
                    <div className="account-form-input-wrap">
                      <input
                        id="staff-password"
                        type={showInitialPassword ? 'text' : 'password'}
                        className="account-form-input has-icon"
                        placeholder="Ít nhất 8 ký tự, chữ và số"
                        autoComplete="new-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                      <button
                        type="button"
                        className="account-form-icon-btn"
                        aria-label={showInitialPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                        onClick={() => setShowInitialPassword(!showInitialPassword)}
                        tabIndex={-1}
                      >
                        {showInitialPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                    <span className="account-form-hint">
                      Tối thiểu 8 ký tự, gồm chữ và số, không chứa tên đăng nhập.
                    </span>
                  </div>
                </div>
              )}

              <div className="account-form-row">
                <div className="account-form-group">
                  <label className="account-form-label" htmlFor="staff-role">
                    Vai trò <span className="account-form-label-required">*</span>
                  </label>
                  <select
                    id="staff-role"
                    className="account-form-input"
                    disabled={editingStaff.id === selfId}
                    value={selectedRole}
                    onChange={(e) => handleRoleChange(e.target.value as Role)}
                  >
                    {allowedRolesToCreate.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_DISPLAY[r]?.label || ROLE_NAME[r] || r}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="account-form-group">
                  <label className="account-form-label" htmlFor="staff-branch">
                    Chi nhánh {!isSelectedChainRole && <span className="account-form-label-required">*</span>}
                  </label>
                  <select
                    id="staff-branch"
                    className="account-form-input"
                    disabled={!isOwner || isSelectedChainRole}
                    required={!isSelectedChainRole}
                    value={isSelectedChainRole ? '' : (selectedBranchId ?? '')}
                    onChange={(e) =>
                      setSelectedBranchId(e.target.value ? Number(e.target.value) : null)
                    }
                  >
                    {isSelectedChainRole ? (
                      <option value="">Toàn chuỗi (không gắn 1 chi nhánh)</option>
                    ) : (
                      <>
                        {(editingStaff?.id ? branchLookup.filter((b) => b.status !== 'CLOSED') : branches).length === 0 && <option value="">Chưa có chi nhánh</option>}
                        {(editingStaff?.id ? branchLookup.filter((b) => b.status !== 'CLOSED') : branches).map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.code} · {b.name}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                  {isSelectedChainRole && (
                    <span className="account-form-hint">
                      Vai trò {ROLE_DISPLAY[selectedRole]?.label} quản lý toàn chuỗi, tự động không gắn riêng một chi nhánh.
                    </span>
                  )}
                </div>
              </div>

              <div className="account-form-row">
                <div className="account-form-group">
                  <label className="account-form-label" htmlFor="staff-phone">
                    Số điện thoại (tùy chọn)
                  </label>
                  <input
                    id="staff-phone"
                    type="tel"
                    maxLength={15}
                    autoComplete="off"
                    className="account-form-input"
                    placeholder="Bỏ trống với tài khoản máy trạm"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>

                <div className="account-form-group">
                  <label className="account-form-label" htmlFor="staff-email">
                    Email (tùy chọn)
                  </label>
                  <input
                    id="staff-email"
                    type="email"
                    autoComplete="off"
                    className="account-form-input"
                    placeholder="Bỏ trống với tài khoản máy trạm"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>

              <div className="account-modal-footer">
                <button
                  type="button"
                  className="account-btn-cancel"
                  onClick={() => setEditingStaff(null)}
                  disabled={saving}
                >
                  Hủy
                </button>
                <button type="submit" className="account-btn-submit" disabled={saving}>
                  {saving ? 'Đang lưu…' : editingStaff.id ? 'Cập nhật' : 'Thêm tài khoản'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: XÁC NHẬN NGƯNG SỬ DỤNG */}
      {deleteStaffTarget && (
        <div
          className="account-modal-backdrop"
          onClick={() => !deleting && setDeleteStaffTarget(null)}
        >
          <div className="account-modal" onClick={(e) => e.stopPropagation()}>
            <div className="account-modal-header">
              <div className="account-modal-header-left">
                <div className="account-modal-icon-badge red">
                  <Trash2 size={20} />
                </div>
                <div>
                  <h3 className="account-modal-title">Ngưng sử dụng tài khoản</h3>
                  <p className="account-modal-subtitle">
                    Xác nhận ngưng sử dụng tài khoản <b>@{deleteStaffTarget.username}</b>
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="account-modal-close"
                onClick={() => !deleting && setDeleteStaffTarget(null)}
              >
                <X size={18} />
              </button>
            </div>

            <p style={{ fontSize: '13.5px', color: '#475569', lineHeight: 1.5, margin: '0 0 16px 0' }}>
              Hệ thống sẽ vô hiệu hóa quyền đăng nhập của tài khoản{' '}
              <b>{deleteStaffTarget.fullName}</b> (@{deleteStaffTarget.username}). Lịch sử hóa đơn,
              order và nhật ký hoạt động vẫn được bảo lưu an toàn.
            </p>

            <div className="account-modal-footer">
              <button
                type="button"
                className="account-btn-cancel"
                onClick={() => setDeleteStaffTarget(null)}
                disabled={deleting}
              >
                Hủy
              </button>
              <button
                type="button"
                className="account-btn-submit account-btn-danger"
                onClick={() => void handleDeleteStaff()}
                disabled={deleting}
              >
                {deleting ? 'Đang xử lý…' : 'Xác nhận ngưng dùng'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
