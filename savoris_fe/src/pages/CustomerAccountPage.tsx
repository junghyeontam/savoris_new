import { Award, CalendarDays, Eye, EyeOff, ExternalLink, LockKeyhole, LogOut, Mail, Phone, ReceiptText, RefreshCw, ShoppingBag, User, UtensilsCrossed, XCircle } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { subscribeCustomerEvents } from '../api/customer-events'
import { publicBranchDisplayName } from '../api/site'
import {
  cancelMyOrder,
  cancelMyReservation,
  changeCustomerPassword,
  customerLogin,
  customerLogout,
  customerRegister,
  fetchCustomerMe,
  fetchMyOrders,
  fetchMyReservations,
  getCustomerSession,
  onCustomerSessionChange,
  updateCustomerMe,
  type CustomerOrderSummary,
  type CustomerReservationSummary,
  type CustomerSession,
} from '../api/customer-client'
import { GuestDeviceHistorySection } from '../components/GuestDeviceHistorySection'
import { WebsiteFooter, WebsiteHeader } from '../components/site/RestaurantWebsite'
import { confirmDialog } from '../components/ui/Dialog'
import { RESERVATION_STATUS_LABEL } from '../lib/access'
import { money, ORDER_TYPE_LABEL } from '../lib/format'
import { VN_PHONE_ERROR, isValidVnPhone, normalizeVnPhone } from '../lib/phone'
import { applySeo } from '../lib/seo'
import { passwordProblem } from './ChangePassword'
import './customer-account.css'

const TIER_LABEL: Record<string, string> = {
  BRONZE: 'Thành viên Đồng',
  SILVER: 'Thành viên Bạc',
  GOLD: 'Thành viên Vàng',
  PLATINUM: 'Thành viên Bạch Kim',
}

const ORDER_STATUS_LABEL: Record<string, string> = {
  AWAITING_PAYMENT: 'Chờ xác nhận / thanh toán',
  OPEN: 'Đang xử lý',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
}

const TAKEAWAY_STAGE_LABEL: Record<string, string> = {
  PENDING: 'Chờ xác nhận',
  CONFIRMED: 'Đã xác nhận',
  PREPARING: 'Đang chế biến',
  PACKING: 'Đang đóng gói',
  READY_FOR_PICKUP: 'Sẵn sàng nhận món',
  HANDED_OVER: 'Đã bàn giao · chờ xác nhận',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
  REJECTED: 'Đã từ chối',
}

function formatDateTime(iso?: string) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })
}

function initialsOf(name?: string) {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'S'
  return parts[parts.length - 1].slice(0, 1).toUpperCase()
}

export function CustomerAccountPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const nextPath = searchParams.get('next')
  const [session, setSession] = useState<CustomerSession | null>(getCustomerSession)
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [tab, setTab] = useState<'reservations' | 'orders' | 'profile'>('reservations')

  // Auth form fields
  const [phone, setPhone] = useState('')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState('')

  // Member data
  const [reservations, setReservations] = useState<CustomerReservationSummary[]>([])
  const [orders, setOrders] = useState<CustomerOrderSummary[]>([])
  const [loadingData, setLoadingData] = useState(false)
  const [liveConnected, setLiveConnected] = useState(false)
  const [resMsg, setResMsg] = useState('')
  const [resErr, setResErr] = useState('')
  const [cancellingId, setCancellingId] = useState<number | null>(null)
  const [orderMsg, setOrderMsg] = useState('')
  const [orderErr, setOrderErr] = useState('')
  const [cancellingOrderId, setCancellingOrderId] = useState<number | null>(null)

  // Profile & password forms
  const [editName, setEditName] = useState('')
  const [editEmail, setEditEmail] = useState('')
  const [profileMsg, setProfileMsg] = useState('')
  const [profileErr, setProfileErr] = useState('')
  const [profileBusy, setProfileBusy] = useState(false)

  const [curPass, setCurPass] = useState('')
  const [newPass, setNewPass] = useState('')
  const [confirmPass, setConfirmPass] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [passMsg, setPassMsg] = useState('')
  const [passErr, setPassErr] = useState('')
  const [passBusy, setPassBusy] = useState(false)

  useEffect(() => onCustomerSessionChange(setSession), [])

  useEffect(() => {
    if (location.hash === '#lich-su-thiet-bi') {
      const target = document.getElementById('lich-su-thiet-bi')
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' })
        return
      }
    }
    window.scrollTo(0, 0)
    applySeo({ title: 'Tài khoản hội viên | Savoris', description: 'Theo dõi điểm thưởng, hạng thành viên, lịch sử đặt bàn và đánh giá món ăn tại Savoris.' })
  }, [location.hash])

  const loadMemberData = useCallback(async () => {
    setLoadingData(true)
    try {
      const [, resOut, orderOut] = await Promise.allSettled([
        fetchCustomerMe(),
        fetchMyReservations(),
        fetchMyOrders(),
      ])
      if (resOut.status === 'fulfilled') {
        setReservations(Array.isArray(resOut.value) ? resOut.value : [])
        setResErr('')
      } else {
        setResErr(resOut.reason instanceof ApiError ? resOut.reason.message : 'Không tải được lịch đặt bàn')
      }
      if (orderOut.status === 'fulfilled') {
        setOrders(Array.isArray(orderOut.value) ? orderOut.value : [])
        setOrderErr('')
      } else {
        setOrderErr(orderOut.reason instanceof ApiError ? orderOut.reason.message : 'Không tải được lịch sử đơn hàng')
      }
    } finally {
      setLoadingData(false)
    }
  }, [])

  useEffect(() => {
    if (!session) return
    setEditName(session.customer.fullName ?? '')
    setEditEmail(session.customer.email ?? '')
    void loadMemberData()
  }, [session?.customer.id, loadMemberData])

  useEffect(() => {
    if (!session?.accessToken || typeof subscribeCustomerEvents !== 'function') {
      setLiveConnected(false)
      return
    }
    return subscribeCustomerEvents(
      '/customer/me/events',
      () => { void loadMemberData() },
      {
        bearerToken: session.accessToken,
        onConnection: setLiveConnected,
      },
    )
  }, [session?.accessToken, loadMemberData])

  async function handleCancelReservation(r: CustomerReservationSummary) {
    const ok = await confirmDialog({
      title: `Hủy lịch đặt bàn DB-${r.id}?`,
      message: `Lịch đặt tại ${publicBranchDisplayName(r.branchName)} lúc ${formatDateTime(r.reservedAt)} sẽ bị hủy.`,
      confirmLabel: 'Hủy đặt bàn',
      danger: true,
    })
    if (!ok) return
    setResErr(''); setResMsg('')
    setCancellingId(r.id)
    try {
      const updated = await cancelMyReservation(r.id)
      setReservations((prev) => prev.map((item) => (item.id === r.id ? updated : item)))
      setResMsg(`Đã hủy lịch đặt bàn DB-${r.id}.`)
    } catch (err) {
      setResErr(err instanceof ApiError ? err.message : 'Không thể hủy lịch đặt bàn lúc này')
      void loadMemberData()
    } finally {
      setCancellingId(null)
    }
  }

  async function handleCancelOrder(o: CustomerOrderSummary) {
    const ok = await confirmDialog({
      title: `Hủy đơn hàng ${o.code}?`,
      message: 'Đơn hàng sẽ bị hủy và hoàn lại điểm thưởng đã sử dụng (nếu có).',
      confirmLabel: 'Hủy đơn hàng',
      danger: true,
    })
    if (!ok) return
    setOrderErr(''); setOrderMsg('')
    setCancellingOrderId(o.id)
    try {
      const updated = await cancelMyOrder(o.id)
      setOrders((prev) => prev.map((item) => (item.id === o.id ? updated : item)))
      void fetchCustomerMe().catch(() => null)
      setOrderMsg(`Đã hủy đơn hàng ${o.code}.`)
    } catch (err) {
      setOrderErr(err instanceof ApiError ? err.message : 'Không thể hủy đơn hàng lúc này')
    } finally {
      setCancellingOrderId(null)
    }
  }

  async function submitAuth(e: FormEvent) {
    e.preventDefault()
    if (authBusy) return
    setAuthError('')
    if (!isValidVnPhone(phone)) {
      setAuthError(VN_PHONE_ERROR)
      return
    }
    const cleanPhone = normalizeVnPhone(phone)
    setAuthBusy(true)
    try {
      if (authMode === 'login') {
        await customerLogin({ phone: cleanPhone, password })
      } else {
        await customerRegister({ phone: cleanPhone, fullName: fullName.trim(), email: email.trim() || undefined, password })
      }
      setPassword('')
      if (nextPath && nextPath.startsWith('/') && !nextPath.startsWith('//')) {
        navigate(nextPath, { replace: true })
      }
    } catch (err) {
      setAuthError(err instanceof ApiError ? err.message : 'Không thể xác thực tài khoản lúc này')
    } finally {
      setAuthBusy(false)
    }
  }

  async function saveProfile(e: FormEvent) {
    e.preventDefault()
    if (profileBusy) return
    setProfileErr(''); setProfileMsg('')
    setProfileBusy(true)
    try {
      await updateCustomerMe({ fullName: editName.trim(), email: editEmail.trim() })
      setProfileMsg('Đã cập nhật thông tin cá nhân.')
    } catch (err) {
      setProfileErr(err instanceof ApiError ? err.message : 'Không cập nhật được thông tin')
    } finally {
      setProfileBusy(false)
    }
  }

  async function savePassword(e: FormEvent) {
    e.preventDefault()
    if (passBusy) return
    setPassErr(''); setPassMsg('')
    if (!curPass) {
      setPassErr('Vui lòng nhập mật khẩu hiện tại')
      return
    }
    const pwErr = passwordProblem(newPass, session?.customer.phone)
    if (pwErr) {
      setPassErr(pwErr.replace('tên đăng nhập', 'số điện thoại'))
      return
    }
    if (newPass === curPass) {
      setPassErr('Mật khẩu mới phải khác mật khẩu hiện tại')
      return
    }
    if (newPass !== confirmPass) {
      setPassErr('Hai lần nhập mật khẩu mới chưa khớp')
      return
    }
    setPassBusy(true)
    try {
      await changeCustomerPassword({ currentPassword: curPass, newPassword: newPass })
      setCurPass(''); setNewPass(''); setConfirmPass('')
      setPassMsg('Đã đổi mật khẩu thành công.')
    } catch (err) {
      setPassErr(err instanceof ApiError ? err.message : 'Không đổi được mật khẩu')
    } finally {
      setPassBusy(false)
    }
  }

  const customer = session?.customer
  const nextNeed = customer?.spendToNextTier ?? 0
  const spent = customer?.totalSpent ?? 0
  const progressPercent = customer?.nextTier
    ? Math.min(100, Math.round((spent / Math.max(1, spent + nextNeed)) * 100))
    : 100

  return (
    <div className="sv-site svc-page">
      <WebsiteHeader />
      <main id="sv-main" className="svc-main">
        <div className="svc-shell">
          {!customer ? (
            <div className="svc-guest-grid">
              <section className="svc-auth-wrap" aria-label="Tài khoản khách hàng">
                <span className="sv-eyebrow">HỘI VIÊN SAVORIS</span>
                <h1>{authMode === 'login' ? <>Chào mừng <em>trở lại.</em></> : <>Trở thành <em>hội viên.</em></>}</h1>
                <p className="svc-auth-lead">
                  Tích điểm tự động theo hạng thành viên, theo dõi lịch sử đặt bàn và chia sẻ đánh giá về những món ăn bạn yêu thích.
                </p>
                <div className="svc-tabs svc-tabs--auth" role="tablist">
                  <button type="button" role="tab" aria-selected={authMode === 'login'} className={authMode === 'login' ? 'is-active' : ''} onClick={() => { setAuthMode('login'); setAuthError('') }}>Đăng nhập</button>
                  <button type="button" role="tab" aria-selected={authMode === 'register'} className={authMode === 'register' ? 'is-active' : ''} onClick={() => { setAuthMode('register'); setAuthError('') }}>Đăng ký</button>
                </div>
                {authError && <div className="svc-alert" role="alert" style={{ marginBottom: 16 }}>{authError}</div>}
                <form className="svc-form" onSubmit={submitAuth}>
                  {authMode === 'register' && (
                    <label className="svc-field">
                      <span>Họ và tên</span>
                      <input required minLength={2} value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Nhập họ và tên" />
                    </label>
                  )}
                  <label className="svc-field">
                    <span>Số điện thoại</span>
                    <input required type="tel" maxLength={15} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Nhập số điện thoại" />
                  </label>
                  {authMode === 'register' && (
                    <label className="svc-field">
                      <span>Email (không bắt buộc)</span>
                      <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ban@email.com" />
                    </label>
                  )}
                  <label className="svc-field">
                    <span>Mật khẩu</span>
                    <input required type="password" minLength={authMode === 'register' ? 8 : undefined} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={authMode === 'register' ? 'Ít nhất 8 ký tự, gồm chữ và số' : 'Nhập mật khẩu'} />
                  </label>
                  <button type="submit" className="svc-btn svc-btn--primary svc-btn--full" disabled={authBusy}>
                    {authBusy ? 'Đang xử lý…' : authMode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản hội viên'}
                  </button>
                </form>
                <p className="svc-note">
                  Nếu bạn đã từng đặt bàn hoặc dùng bữa tại Savoris bằng số điện thoại này, đăng ký cùng SĐT sẽ tự động liên kết điểm thưởng và lịch sử cũ của bạn.
                </p>
              </section>
              <GuestDeviceHistorySection />
            </div>
          ) : (
            <>
              <section className="svc-member-card" aria-label="Thông tin hội viên">
                <div className="svc-member-left">
                  <div className="svc-identity">
                    <div className="svc-avatar" aria-hidden="true">{initialsOf(customer.fullName)}</div>
                    <div className="svc-identity-copy">
                      <div className="svc-member-badges">
                        <span className="svc-tier-badge"><Award size={12} /> {TIER_LABEL[customer.tier] ?? customer.tier}</span>
                        <span className="svc-mult-badge">Tích điểm ×{customer.earnMultiplier}</span>
                      </div>
                      <h1>{customer.fullName || 'Hội viên Savoris'}</h1>
                      <div className="svc-member-meta">
                        <span><Phone size={12} /> {customer.phone}</span>
                        {customer.email && <span><Mail size={12} /> {customer.email}</span>}
                      </div>
                    </div>
                  </div>
                  <div className="svc-member-actions">
                    <Link className="svc-btn svc-btn--primary" to="/#chi-nhanh">
                      <UtensilsCrossed size={14} /> Thực đơn & đánh giá
                    </Link>
                    <Link className="svc-btn svc-btn--outline" to="/dat-ban">
                      <CalendarDays size={14} /> Đặt bàn mới
                    </Link>
                    <button type="button" className="svc-btn svc-btn--ghost" onClick={() => customerLogout()}>
                      <LogOut size={14} /> Đăng xuất
                    </button>
                  </div>
                </div>

                <div className="svc-member-right">
                  <div className="svc-stats">
                    <div className="svc-stat">
                      <span>Điểm khả dụng</span>
                      <strong>{(customer.points ?? 0).toLocaleString('vi-VN')} <small>điểm</small></strong>
                    </div>
                    <div className="svc-stat">
                      <span>Tổng chi tiêu</span>
                      <strong>{money(spent)}</strong>
                    </div>
                  </div>
                  <div className="svc-progress-wrap">
                    <div className="svc-progress-label">
                      <span>{customer.nextTier ? `Còn ${money(nextNeed)} để lên ${TIER_LABEL[customer.nextTier] ?? customer.nextTier}` : 'Bạn đang ở hạng cao nhất tại Savoris'}</span>
                      <b>{progressPercent}%</b>
                    </div>
                    <div className="svc-progress-track"><span style={{ width: `${progressPercent}%` }} /></div>
                  </div>
                </div>
              </section>

              <div className="svc-tabs-wrap">
                <div className="svc-tabs" role="tablist" aria-label="Danh mục tài khoản">
                  <button type="button" role="tab" aria-selected={tab === 'reservations'} className={tab === 'reservations' ? 'is-active' : ''} onClick={() => setTab('reservations')}>
                    <CalendarDays size={14} />
                    <span>Đặt bàn của tôi</span>
                    <em className="svc-tab-count">{reservations.length}</em>
                  </button>
                  <button type="button" role="tab" aria-selected={tab === 'orders'} className={tab === 'orders' ? 'is-active' : ''} onClick={() => setTab('orders')}>
                    <ReceiptText size={14} />
                    <span>Đơn hàng</span>
                    <em className="svc-tab-count">{orders.length}</em>
                  </button>
                  <button type="button" role="tab" aria-selected={tab === 'profile'} className={tab === 'profile' ? 'is-active' : ''} onClick={() => setTab('profile')}>
                    <User size={14} />
                    <span>Hồ sơ & bảo mật</span>
                  </button>
                </div>
              </div>

              {tab === 'reservations' && (
                <>
                  <div className="svc-section-bar">
                    <span className="svc-section-hint">
                      Lịch sử tự động liên kết theo tài khoản và số điện thoại {customer.phone}.
                      {liveConnected && <span className="svc-live-pill">● Trực tiếp</span>}
                    </span>
                    <button type="button" className="svc-btn svc-btn--ghost svc-btn--sm" onClick={() => void loadMemberData()} disabled={loadingData}>
                      <RefreshCw size={13} /> Làm mới
                    </button>
                  </div>
                  {resMsg && <div className="svc-alert svc-alert--ok" role="status" style={{ marginBottom: 12 }}>{resMsg}</div>}
                  {resErr && <div className="svc-alert" role="alert" style={{ marginBottom: 12 }}>{resErr}</div>}
                  {loadingData && reservations.length === 0 ? <div className="svc-empty"><p>Đang tải lịch đặt bàn…</p></div> : reservations.length === 0 ? (
                    <div className="svc-empty">
                      <span className="svc-empty-icon" aria-hidden="true"><CalendarDays size={20} /></span>
                      <h3>Chưa có lịch đặt bàn</h3>
                      <p>Đặt bàn trực tuyến để giữ chỗ đẹp và tự động tích điểm hội viên khi dùng bữa.</p>
                      <Link className="svc-btn svc-btn--primary" to="/dat-ban">Đặt bàn tại Savoris</Link>
                    </div>
                  ) : (
                    <div className="svc-list">
                      {reservations.map((r) => {
                        const tone = r.status === 'CONFIRMED' || r.status === 'CHECKED_IN' || r.status === 'SEATED' || r.status === 'COMPLETED'
                          ? 'ok'
                          : r.status === 'REJECTED' || r.status === 'CANCELLED' || r.status === 'EXPIRED' || r.status === 'NO_SHOW'
                            ? 'bad'
                            : 'warn'
                        const canCancel = r.status === 'PENDING' || r.status === 'CONFIRMED'
                        return (
                          <article key={r.id} className="svc-card">
                            <div className="svc-card-main">
                              <div className="svc-card-code">MÃ ĐẶT BÀN · DB-{r.id}{r.tableName ? ` · BÀN ${r.tableName}` : ''}</div>
                              <h3>{publicBranchDisplayName(r.branchName)}</h3>
                              <p>{formatDateTime(r.reservedAt)} · {r.guestCount} khách</p>
                              {r.status === 'PENDING' && r.holdExpiresAt && (
                                <p className="svc-card-note">Giữ chỗ đến: {formatDateTime(r.holdExpiresAt)}</p>
                              )}
                              {r.note && <p className="svc-card-note">Ghi chú: {r.note}</p>}
                              {r.statusReason && (
                                <p className="svc-card-reason">Lý do: {r.statusReason}</p>
                              )}
                            </div>
                            <div className="svc-card-right">
                              <span className={`svc-status svc-status--${tone}`}>{RESERVATION_STATUS_LABEL[r.status] ?? r.status}</span>
                              {canCancel && (
                                <button
                                  type="button"
                                  className="svc-cancel-btn"
                                  disabled={cancellingId === r.id}
                                  onClick={() => void handleCancelReservation(r)}
                                >
                                  <XCircle size={13} /> {cancellingId === r.id ? 'Đang hủy…' : 'Hủy đặt bàn'}
                                </button>
                              )}
                            </div>
                          </article>
                        )
                      })}
                    </div>
                  )}
                </>
              )}

              {tab === 'orders' && (
                <>
                  <div className="svc-section-bar">
                    <span className="svc-section-hint">
                      Bao gồm đơn dùng tại bàn và đơn đặt mang về liên kết với SĐT {customer.phone}.
                      {liveConnected && <span className="svc-live-pill">● Trực tiếp</span>}
                    </span>
                    <button type="button" className="svc-btn svc-btn--ghost svc-btn--sm" onClick={() => void loadMemberData()} disabled={loadingData}>
                      <RefreshCw size={13} /> Làm mới
                    </button>
                  </div>
                  {orderMsg && <div className="svc-alert svc-alert--ok" role="status" style={{ marginBottom: 12 }}>{orderMsg}</div>}
                  {orderErr && <div className="svc-alert" role="alert" style={{ marginBottom: 12 }}>{orderErr}</div>}
                  {loadingData && orders.length === 0 ? <div className="svc-empty"><p>Đang tải lịch sử đơn hàng…</p></div> : orders.length === 0 ? (
                    <div className="svc-empty">
                      <span className="svc-empty-icon" aria-hidden="true"><ReceiptText size={20} /></span>
                      <h3>Chưa có lịch sử đơn hàng</h3>
                      <p>Các đơn dùng bữa tại bàn và đặt mang về bằng số điện thoại này sẽ hiển thị tại đây.</p>
                      <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                        <Link className="svc-btn svc-btn--primary" to="/mang-ve"><ShoppingBag size={14} /> Đặt món mang về</Link>
                        <Link className="svc-btn svc-btn--outline" to="/#chi-nhanh">Khám phá chi nhánh</Link>
                      </div>
                    </div>
                  ) : (
                    <div className="svc-list">
                      {orders.map((o) => {
                        const stageText = o.takeawayStage ? (TAKEAWAY_STAGE_LABEL[o.takeawayStage] ?? o.takeawayStage) : (ORDER_STATUS_LABEL[o.status] ?? o.status)
                        const tone = o.status === 'COMPLETED' || o.takeawayStage === 'READY_FOR_PICKUP' ? 'ok' : o.status === 'CANCELLED' ? 'bad' : 'warn'
                        return (
                          <article key={o.id} className="svc-card">
                            <div className="svc-card-main">
                              <h3>Hóa đơn {o.code} · {publicBranchDisplayName(o.branchName)}</h3>
                              <p>
                                {ORDER_TYPE_LABEL[o.orderType] ?? o.orderType} · {formatDateTime(o.openedAt)}
                                {o.pickupAt ? ` · Nhận món: ${formatDateTime(o.pickupAt)}` : ''}
                              </p>
                              <p style={{ fontSize: 12.5, opacity: 0.85 }}>
                                Thanh toán: <strong>{o.paid ? 'Đã thanh toán' : 'Chưa thanh toán'}</strong>
                                {o.payMethod ? ` (${o.payMethod === 'BANK_TRANSFER' ? 'Chuyển khoản' : o.payMethod === 'CASH' ? 'Tiền mặt tại quầy' : o.payMethod})` : ''}
                              </p>
                              {o.cancelReason && <p className="svc-card-reason">Lý do: {o.cancelReason}</p>}
                              {o.items.length > 0 && (
                                <ul className="svc-card-items">
                                  {o.items.map((item, idx) => (
                                    <li key={`${o.id}-${idx}`}>
                                      {item.quantity} × {item.itemName}
                                      {item.notes ? ` (${item.notes})` : ''}
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                            <div className="svc-card-right">
                              <span className={`svc-status svc-status--${tone}`}>{stageText}</span>
                              <span className="svc-amount">{money(o.totalAmount)}</span>
                              {o.publicToken && (
                                <Link className="svc-btn svc-btn--outline svc-btn--sm" to={`/don-mang-ve/${o.publicToken}`}>
                                  <ExternalLink size={12} /> Theo dõi đơn
                                </Link>
                              )}
                              {o.canCancel && (
                                <button
                                  type="button"
                                  className="svc-cancel-btn"
                                  disabled={cancellingOrderId === o.id}
                                  onClick={() => void handleCancelOrder(o)}
                                >
                                  <XCircle size={13} /> {cancellingOrderId === o.id ? 'Đang hủy…' : 'Hủy đơn'}
                                </button>
                              )}
                            </div>
                          </article>
                        )
                      })}
                    </div>
                  )}
                </>
              )}

              {tab === 'profile' && (
                <div className="svc-profile-grid">
                  <form className="svc-box svc-form" onSubmit={saveProfile}>
                    <div className="svc-box-head">
                      <span className="svc-box-icon" aria-hidden="true"><User size={16} /></span>
                      <div>
                        <h2>Thông tin cá nhân</h2>
                        <p>Tên hiển thị trên thẻ hội viên và các đánh giá món ăn.</p>
                      </div>
                    </div>
                    {profileMsg && <div className="svc-alert svc-alert--ok" role="status">{profileMsg}</div>}
                    {profileErr && <div className="svc-alert" role="alert">{profileErr}</div>}
                    <label className="svc-field">
                      <span>Họ và tên</span>
                      <input required minLength={2} value={editName} onChange={(e) => setEditName(e.target.value)} />
                    </label>
                    <label className="svc-field">
                      <span>Email</span>
                      <input type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} placeholder="ban@email.com" />
                    </label>
                    <div className="svc-form-foot">
                      <button type="submit" className="svc-btn svc-btn--primary" disabled={profileBusy}>{profileBusy ? 'Đang lưu…' : 'Lưu thay đổi'}</button>
                    </div>
                  </form>

                  <form className="svc-box svc-form" onSubmit={savePassword} noValidate>
                    <div className="svc-box-head">
                      <span className="svc-box-icon" aria-hidden="true"><LockKeyhole size={16} /></span>
                      <div>
                        <h2>Đổi mật khẩu</h2>
                        <p>Mật khẩu mới tối thiểu 8 ký tự, bao gồm cả chữ và số.</p>
                      </div>
                    </div>
                    {passMsg && <div className="svc-alert svc-alert--ok" role="status">{passMsg}</div>}
                    {passErr && <div className="svc-alert" role="alert">{passErr}</div>}
                    <label className="svc-field">
                      <span>Mật khẩu hiện tại</span>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <input
                          required
                          type={showPass ? 'text' : 'password'}
                          maxLength={72}
                          autoComplete="current-password"
                          value={curPass}
                          onChange={(e) => setCurPass(e.target.value)}
                          placeholder="Nhập mật khẩu hiện tại"
                          style={{ flex: 1 }}
                        />
                        <button
                          type="button"
                          className="svc-btn svc-btn--ghost svc-btn--sm"
                          onClick={() => setShowPass((v) => !v)}
                          aria-label={showPass ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                        >
                          {showPass ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      </div>
                    </label>
                    <label className="svc-field">
                      <span>Mật khẩu mới</span>
                      <input
                        required
                        type={showPass ? 'text' : 'password'}
                        minLength={8}
                        maxLength={72}
                        autoComplete="new-password"
                        value={newPass}
                        onChange={(e) => setNewPass(e.target.value)}
                        placeholder="Ít nhất 8 ký tự, gồm chữ và số"
                      />
                    </label>
                    <label className="svc-field">
                      <span>Nhập lại mật khẩu mới</span>
                      <input
                        required
                        type={showPass ? 'text' : 'password'}
                        minLength={8}
                        maxLength={72}
                        autoComplete="new-password"
                        value={confirmPass}
                        onChange={(e) => setConfirmPass(e.target.value)}
                        placeholder="Nhập lại mật khẩu mới"
                      />
                    </label>
                    <div className="svc-form-foot">
                      <button type="submit" className="svc-btn svc-btn--outline" disabled={passBusy}>{passBusy ? 'Đang cập nhật…' : 'Cập nhật mật khẩu'}</button>
                    </div>
                  </form>
                </div>
              )}
            </>
          )}
        </div>
      </main>
      <WebsiteFooter />
    </div>
  )
}
