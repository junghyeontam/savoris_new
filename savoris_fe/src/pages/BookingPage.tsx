import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Calendar, Check, FileText, MapPin, User, Users } from 'lucide-react'
import { get, post, postWithHeaders, ApiError } from '../api/client'
import { getCustomerSession } from '../api/customer-client'
import type { PublicBranchResponse, ReservationResponse, SlotAvailability } from '../api/types'
import { branchLabel, formatBranchAddress, getBranches, type PublicBranch } from '../api/site'
import { findWebsiteBranch } from '../content/website'
import { ErrorNotice, Loading } from '../components/Feedback'
import { saveGuestReservation, useGuestHistory } from '../lib/guest-history'
import { VN_PHONE_ERROR, isValidVnPhone, normalizeVnPhone } from '../lib/phone'
import { readIntInput } from '../lib/number-input'
import './booking-page.css'

type Branch = PublicBranchResponse & PublicBranch & { slug?: string }
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
const nowTimeHm = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date())
const slugKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '')

function formatReservationMoment(iso?: string): { time: string; date: string } {
  if (!iso) return { time: '—', date: '—' }
  const timeMatch = iso.match(/T(\d{2}:\d{2})/)
  const dateMatch = iso.match(/^(\d{4})-(\d{2})-(\d{2})/)
  return {
    time: timeMatch ? timeMatch[1] : '—',
    date: dateMatch ? `${dateMatch[3]}/${dateMatch[2]}/${dateMatch[1]}` : iso,
  }
}

export function BookingPage() {
  const [params] = useSearchParams()
  const requestedBranch = params.get('chi-nhanh') ?? ''
  const customerSession = getCustomerSession()
  const guestHistory = useGuestHistory()
  const [branches, setBranches] = useState<Branch[]>([])
  const [branchId, setBranchId] = useState<number | null>(null)
  const [date, setDate] = useState(today)
  const [slots, setSlots] = useState<SlotAvailability[]>([])
  const [slot, setSlot] = useState('')
  const [customTimeOpen, setCustomTimeOpen] = useState(false)
  const [customTime, setCustomTime] = useState('')
  const [guests, setGuests] = useState('2')
  const [guestName, setGuestName] = useState(() => customerSession?.customer.fullName ?? '')
  const [guestPhone, setGuestPhone] = useState(() => customerSession?.customer.phone ?? '')
  const [notes, setNotes] = useState('')
  const [loading, setLoading] = useState(true)
  const [slotsLoading, setSlotsLoading] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [confirmed, setConfirmed] = useState<ReservationResponse | null>(null)
  const slotsCacheRef = useRef<Map<string, SlotAvailability[]>>(new Map())

  useEffect(() => {
    // Resolve live branch IDs, hours, slot step and online booking toggle from backend.
    getBranches().then((rows) => {
      setBranches(rows)
      const requestedCode = findWebsiteBranch(requestedBranch)?.code
      const match = rows.find((b) => b.code === requestedCode || slugKey(b.slug ?? '') === slugKey(requestedBranch) || slugKey(b.code ?? '') === slugKey(requestedBranch))
      setBranchId(match?.id ?? rows[0]?.id ?? null)
    }).catch((e) => setError(e instanceof ApiError ? e.message : 'Không tải được danh sách chi nhánh'))
      .finally(() => setLoading(false))
  }, [requestedBranch])

  const branch = useMemo(() => branches.find((b) => b.id === branchId), [branches, branchId])
  const onlineOpen = branch?.onlineBookingEnabled !== false
  const slotStepMinutes = branch?.reservationSlotMinutes && branch.reservationSlotMinutes > 0 ? branch.reservationSlotMinutes : 30

  useEffect(() => {
    if (!branchId || !date) { setSlots([]); setSlotsLoading(false); return }
    let active = true
    setCustomTimeOpen(false)
    setCustomTime('')
    const key = `${branchId}:${date}`
    const cached = slotsCacheRef.current.get(key)
    if (cached) {
      setSlots(cached)
      setSlot((prev) => (prev && cached.some((s) => s.available && s.slotTime === prev) ? prev : ''))
      if (cached.length === 0) {
        setCustomTimeOpen(false)
        setCustomTime('')
      }
      setSlotsLoading(false)
    } else {
      setSlotsLoading(true)
    }
    setError('')
    get<SlotAvailability[]>(`/reservations/guest/slots?branchId=${branchId}&date=${date}`)
      .then((rows) => {
        if (!active) return
        const next = Array.isArray(rows) ? rows : []
        slotsCacheRef.current.set(key, next)
        setSlots(next)
        setSlot((prev) => (prev && next.some((s) => s.available && s.slotTime === prev) ? prev : ''))
        if (next.length === 0) {
          setCustomTimeOpen(false)
          setCustomTime('')
        }
      })
      .catch((e) => { if (active) setError(e instanceof ApiError ? e.message : 'Không tải được giờ đặt bàn') })
      .finally(() => { if (active) setSlotsLoading(false) })
    return () => { active = false }
  }, [branchId, date])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!branchId || !slot || !onlineOpen || sending) return
    const guestCount = Number(guests)
    if (!Number.isInteger(guestCount) || guestCount < 1 || guestCount > 40) {
      setError('Số khách phải từ 1 đến 40 người.')
      return
    }
    if (!isValidVnPhone(guestPhone)) {
      setError(VN_PHONE_ERROR)
      return
    }
    setSending(true); setError('')
    const payload = {
      branchId,
      guestName: guestName.trim(),
      guestPhone: normalizeVnPhone(guestPhone),
      reservationDate: slot,
      numberOfGuests: guestCount,
      notes: notes.trim() || undefined,
    }
    try {
      const liveCustomer = getCustomerSession()
      const result = liveCustomer?.accessToken && typeof postWithHeaders === 'function'
        ? await postWithHeaders<ReservationResponse>('/reservations/guest', payload, { Authorization: `Bearer ${liveCustomer.accessToken}` })
        : await post<ReservationResponse>('/reservations/guest', payload)
      if (!liveCustomer) {
        saveGuestReservation(result, {
          branchName: branch ? branchLabel(branch) : undefined,
          branchAddress: branch?.address ? formatBranchAddress(branch.address, branch.city) : undefined,
          fallbackDate: slot,
          fallbackGuests: guestCount,
          fallbackName: guestName.trim(),
          fallbackPhone: normalizeVnPhone(guestPhone),
          fallbackNotes: notes.trim() || undefined,
        })
      }
      setConfirmed(result)
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Chưa gửi được yêu cầu đặt bàn') }
    finally { setSending(false) }
  }

  if (loading) return <main className="venue-booking"><Loading label="Đang tải chi nhánh…" /></main>
  if (confirmed) {
    const moment = formatReservationMoment(confirmed.reservationDate ?? slot)
    const confirmedBranch = branch ? branchLabel(branch) : `Chi nhánh #${confirmed.branchId ?? branchId ?? ''}`
    const confirmedGuests = confirmed.numberOfGuests ?? Number(guests || 2)
    const confirmedName = confirmed.customerName ?? guestName.trim()
    const confirmedPhone = confirmed.customerPhone ?? normalizeVnPhone(guestPhone)
    const confirmedNote = (confirmed.notes ?? notes).trim()
    const hasSession = Boolean(getCustomerSession())

    return (
      <main className="venue-booking">
        <header>
          <div className="booking-header-inner">
            <Link to="/" className="venue-brand">SAVORIS</Link>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              {!hasSession && guestHistory.totalCount > 0 && (
                <Link to="/tai-khoan#lich-su-thiet-bi" className="booking-back">
                  Lịch sử đã đặt ({guestHistory.totalCount})
                </Link>
              )}
              <Link to="/" className="booking-back">← Trang chủ</Link>
            </div>
          </div>
        </header>
        <section className="booking-confirm-shell" aria-labelledby="booking-confirm-title">
          <div className="booking-confirm-card">
            <div className="booking-confirm-head">
              <div className="booking-confirm-icon" aria-hidden="true">
                <Check size={22} strokeWidth={2.2} />
              </div>
              <span className="booking-confirm-eyebrow">ĐÃ GỬI YÊU CẦU ĐẶT BÀN</span>
              <h1 id="booking-confirm-title">Hẹn gặp bạn tại Savoris</h1>
              <p className="booking-confirm-sub">
                Cảm ơn bạn đã chọn Savoris. Chi nhánh sẽ liên hệ xác nhận lịch hẹn trong thời gian sớm nhất.
              </p>
            </div>

            <div className="booking-confirm-code" role="status">
              <div className="booking-confirm-code-copy">
                <span>Mã đặt bàn</span>
                <strong>DB-{confirmed.id}</strong>
              </div>
              <span className="booking-confirm-badge">Chờ xác nhận</span>
            </div>

            <dl className="booking-confirm-grid">
              <div className="booking-confirm-item">
                <dt><MapPin size={14} aria-hidden="true" /> Chi nhánh</dt>
                <dd>
                  <strong>{confirmedBranch}</strong>
                  {branch?.address && <small>{formatBranchAddress(branch.address, branch.city)}</small>}
                </dd>
              </div>
              <div className="booking-confirm-item">
                <dt><Calendar size={14} aria-hidden="true" /> Thời gian</dt>
                <dd>
                  <strong>{moment.time} · {moment.date}</strong>
                  <small>Giữ bàn theo khung giờ đã chọn</small>
                </dd>
              </div>
              <div className="booking-confirm-item">
                <dt><Users size={14} aria-hidden="true" /> Số khách</dt>
                <dd><strong>{confirmedGuests} khách</strong></dd>
              </div>
              <div className="booking-confirm-item">
                <dt><User size={14} aria-hidden="true" /> Thông tin liên hệ</dt>
                <dd>
                  <strong>{confirmedName || 'Khách hàng'}</strong>
                  <small>{confirmedPhone}</small>
                </dd>
              </div>
              {confirmedNote && (
                <div className="booking-confirm-item booking-confirm-item--full">
                  <dt><FileText size={14} aria-hidden="true" /> Ghi chú</dt>
                  <dd>{confirmedNote}</dd>
                </div>
              )}
            </dl>

            <div className="booking-confirm-actions">
              {hasSession ? (
                <>
                  <Link className="venue-button" to="/tai-khoan">Xem lịch đặt của tôi</Link>
                  <Link className="venue-button venue-button--ghost" to="/">Về trang chủ</Link>
                </>
              ) : (
                <>
                  <Link className="venue-button" to="/tai-khoan#lich-su-thiet-bi">Xem lịch sử đặt của tôi</Link>
                  <Link className="venue-button venue-button--ghost" to="/">Về trang chủ</Link>
                </>
              )}
              <button
                type="button"
                className="venue-button venue-button--ghost"
                onClick={() => {
                  setConfirmed(null)
                  setSlot('')
                  setCustomTimeOpen(false)
                  setCustomTime('')
                  setNotes('')
                  setError('')
                }}
              >
                Đặt bàn khác
              </button>
            </div>
          </div>
        </section>
      </main>
    )
  }

  return <main className="venue-booking">
    <header>
      <div className="booking-header-inner">
        <Link to="/" className="venue-brand">SAVORIS</Link>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          {!customerSession && guestHistory.totalCount > 0 && (
            <Link to="/tai-khoan#lich-su-thiet-bi" className="booking-back">
              Lịch sử đã đặt ({guestHistory.totalCount})
            </Link>
          )}
          <Link to="/" className="booking-back">← Trang chủ</Link>
        </div>
      </div>
    </header>
    <div className="booking-layout">
      <div className="booking-side-image" role="img" aria-label="Không gian nhà hàng Savoris">
        <div className="booking-side-caption">
          <span>SAVORIS · ĐẶT BÀN TRỰC TUYẾN</span>
          <h2>Hẹn một bữa ăn đáng nhớ.</h2>
          <p>Chọn chi nhánh và khung giờ phù hợp — đội ngũ Savoris sẽ liên hệ xác nhận nhanh chóng.</p>
        </div>
      </div>
      <form className="booking-form" onSubmit={submit}>
        <div className="booking-form-head">
          <h2>Đặt bàn tại Savoris</h2>
          <p>Điền thông tin bên dưới để giữ chỗ ngay.</p>
        </div>
        {error && <ErrorNotice message={error} />}
        <label>Chi nhánh<select value={branchId ?? ''} onChange={(e) => setBranchId(Number(e.target.value))} required>{branches.map((b) => <option key={b.id} value={b.id}>{branchLabel(b)}</option>)}</select></label>
        {(branch?.address || (branch?.hours && branch.hours.length > 0)) && (
          <div className="booking-branch-meta">
            {branch?.address && <p className="booking-address">{formatBranchAddress(branch.address, branch.city)}</p>}
            {branch?.hours && branch.hours.length > 0 && (
              <p className="booking-address">
                Giờ mở cửa: {branch.hours.map((h) => `${h.days} (${h.time})`).join(' · ')}
              </p>
            )}
          </div>
        )}
        {!onlineOpen && (
          <ErrorNotice message={`Chi nhánh ${branch?.name ?? ''} hiện tạm ngưng nhận đặt bàn trực tuyến. Vui lòng chọn chi nhánh khác hoặc liên hệ trực tiếp.`} />
        )}
        <div className="booking-row-2">
          <label>Ngày<input type="date" min={today()} value={date} onChange={(e) => setDate(e.target.value)} required disabled={!onlineOpen} /></label>
          <label>Số khách<input type="number" min="1" max="40" value={guests} onChange={(e) => setGuests(readIntInput(e, { max: 40 }))} required disabled={!onlineOpen} /></label>
        </div>
        <fieldset disabled={!onlineOpen}>
          <legend>Giờ · chọn một khung {slotStepMinutes} phút</legend>
          <div className="booking-slots-box">
            {slotsLoading && slots.length === 0 ? <p className="booking-address" role="status">Đang tìm khung giờ…</p> : <>
              <div className={`booking-slots${slotsLoading ? ' is-refreshing' : ''}`}>
                {slots.filter((s) => s.available).map((s) => <button type="button" key={s.slotTime}
                  className={!customTimeOpen && slot === s.slotTime ? 'is-selected' : ''}
                  onClick={() => { setCustomTimeOpen(false); setCustomTime(''); setSlot(s.slotTime ?? '') }}>
                  {s.slotTime?.slice(11, 16)}
                </button>)}
                {slots.length > 0 && (
                  <button type="button" className={customTimeOpen ? 'is-selected' : ''} aria-expanded={customTimeOpen}
                    onClick={() => { setCustomTimeOpen((open) => !open); setSlot(''); setCustomTime('') }}>Khác</button>
                )}
              </div>
              {customTimeOpen && slots.length > 0 && <label className="booking-time-field">Giờ khác
                <input type="time" min={date === today() ? nowTimeHm() : undefined} value={customTime} step={60}
                  onChange={(e) => { const value = e.target.value; setCustomTime(value); setSlot(value ? `${date}T${value}:00` : '') }}
                  required aria-label="Nhập giờ đặt bàn" />
              </label>}
              {!slotsLoading && slots.length === 0 && <p className="booking-address">Chi nhánh tạm nghỉ hoặc không mở cửa vào ngày này. Vui lòng chọn ngày khác.</p>}
              {!slotsLoading && slots.length > 0 && !slots.some((s) => s.available) && <p className="booking-address">{date === today() ? 'Hôm nay không còn khung giờ phù hợp. Vui lòng chọn ngày khác.' : 'Chưa còn khung giờ trống cho ngày này. Hãy chọn ngày khác.'}</p>}
            </>}
          </div>
        </fieldset>
        <div className="booking-row-2">
          <label>Họ tên<input name="guestName" autoComplete="name" required maxLength={100} value={guestName} onChange={(e) => setGuestName(e.target.value)} disabled={!onlineOpen} /></label>
          <label>Số điện thoại<input name="guestPhone" type="tel" autoComplete="tel" inputMode="tel" maxLength={15} placeholder="Nhập số điện thoại" required value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} disabled={!onlineOpen} /></label>
        </div>
        <label>Ghi chú<textarea name="notes" rows={2} maxLength={500} placeholder="Dị ứng, dịp đặc biệt…" value={notes} onChange={(e) => setNotes(e.target.value)} disabled={!onlineOpen} /></label>
        <button className="venue-button" disabled={sending || !slot || !onlineOpen}>{sending ? 'Đang gửi…' : 'Gửi yêu cầu đặt bàn'}</button>
      </form>
    </div>
  </main>
}
