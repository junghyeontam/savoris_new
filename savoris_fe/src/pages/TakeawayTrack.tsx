import { ArrowLeft, BellRing, Check, Clock, Copy, ExternalLink, Landmark, MapPin, PartyPopper, ShoppingBag, Star, Wallet, XCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ApiError, get, post } from '../api/client'
import { subscribeCustomerEvents } from '../api/customer-events'
import { fetchMyReviews, getCustomerSession, onCustomerSessionChange, submitDishReview, type CustomerSession } from '../api/customer-client'
import { formatBranchAddress, mediaUrl, publicBranchDisplayName } from '../api/site'
import type { TakeawayStage, WebTakeawayResponse } from '../api/types'
import { DishThumb } from '../components/DishThumb'
import { Loading } from '../components/Feedback'
import { WebsiteFooter, WebsiteHeader } from '../components/site/RestaurantWebsite'
import { useToast } from '../components/Toast'
import { confirmDialog } from '../components/ui/Dialog'
import { chime, unlockSound } from '../lib/chime'
import { ITEM_STATUS_LABEL, money } from '../lib/format'
import { saveGuestOrder } from '../lib/guest-history'
import { initialPushState, subscribeToOrder, type PushState } from '../lib/push'
import { useData } from '../lib/useData'
import './takeaway-track.css'

const ITEM_PILL_CLASS: Record<string, string> = {
  PENDING: '',
  COOKING: 'trk-pill--info',
  READY: 'trk-pill--ok',
  SERVED: 'trk-pill--ok',
  CANCELLED: 'trk-pill--bad',
}

const STAGE_LABEL: Record<TakeawayStage, string> = {
  PENDING: 'Chờ chi nhánh xác nhận',
  CONFIRMED: 'Đang chế biến',
  PREPARING: 'Đang chế biến',
  PACKING: 'Sẵn sàng nhận món',
  READY_FOR_PICKUP: 'Sẵn sàng nhận món',
  HANDED_OVER: 'Đã bàn giao · chờ xác nhận nhận hàng',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
  REJECTED: 'Đã từ chối',
}

function stageStepIndex(o: WebTakeawayResponse): number {
  const stage = o.takeawayStage
  if (stage === 'COMPLETED' || o.status === 'COMPLETED') return 5
  if (stage === 'HANDED_OVER' || stage === 'READY_FOR_PICKUP' || stage === 'PACKING') return 3
  if (stage === 'PREPARING' || stage === 'CONFIRMED') return 2
  if (o.status === 'OPEN') {
    const live = (o.items ?? []).filter((i) => i.status !== 'CANCELLED')
    if (live.length > 0 && live.every((i) => i.status === 'READY' || i.status === 'SERVED')) return 3
    return 2
  }
  if (o.paid || o.payMethod === 'CASH') return 1
  return 0
}

export function TakeawayTrack() {
  const { token = '' } = useParams()
  const toast = useToast()
  const order = useData(() => get<WebTakeawayResponse>(`/public/takeaway-orders/${token}`), [token], 15000)

  useEffect(() => {
    if (!token || typeof subscribeCustomerEvents !== 'function') return
    return subscribeCustomerEvents(`/public/takeaway-orders/${encodeURIComponent(token)}/events`, () => {
      order.reload()
    })
  }, [token, order.reload])
  const [push, setPush] = useState<PushState>(initialPushState)
  const [claiming, setClaiming] = useState(false)
  const [confirmingReceived, setConfirmingReceived] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [customerSession, setCustomerSession] = useState<CustomerSession | null>(getCustomerSession)
  const [reviewingDishId, setReviewingDishId] = useState<number | null>(null)
  const [reviewRating, setReviewRating] = useState(5)
  const [reviewComment, setReviewComment] = useState('')
  const [reviewBusy, setReviewBusy] = useState(false)
  const [notifiedRejectCode, setNotifiedRejectCode] = useState<string | null>(null)

  useEffect(() => {
    const o = order.data
    const code = o?.code ?? token
    if (o && o.takeawayStage === 'REJECTED' && code && notifiedRejectCode !== code) {
      setNotifiedRejectCode(code)
      toast(
        o.cancelReason
          ? `Đơn ${code} đã bị từ chối: ${o.cancelReason}`
          : `Đơn ${code} đã bị từ chối bởi chi nhánh.`,
        true,
      )
    }
  }, [order.data, notifiedRejectCode, toast])
  const [reviewedDishes, setReviewedDishes] = useState<Record<number, { rating: number; comment?: string | null }>>({})
  const [remainingSec, setRemainingSec] = useState<number | null>(null)
  const expiredReloadedRef = useRef(false)
  useEffect(() => onCustomerSessionChange(setCustomerSession), [])

  useEffect(() => {
    if (!customerSession && order.data?.token) {
      saveGuestOrder(order.data)
    }
  }, [customerSession, order.data])

  const isCompletedOrder = order.data?.status === 'COMPLETED' || order.data?.takeawayStage === 'COMPLETED'
  useEffect(() => {
    let active = true
    if (!customerSession || !isCompletedOrder) {
      setReviewedDishes({})
      return
    }
    fetchMyReviews()
      .then((rows) => {
        if (!active) return
        const map: Record<number, { rating: number; comment?: string | null }> = {}
        for (const r of rows ?? []) {
          if (r.menuItemId != null) {
            map[r.menuItemId] = { rating: r.rating, comment: r.comment }
          }
        }
        setReviewedDishes(map)
      })
      .catch(() => { /* keep current state on transient error */ })
    return () => { active = false }
  }, [customerSession, isCompletedOrder])

  const expiresIso = order.data?.paymentExpiresAt
    ?? (order.data?.status === 'AWAITING_PAYMENT' && order.data?.createdAt
      ? new Date(Date.parse(order.data.createdAt) + 15 * 60_000).toISOString()
      : null)
  const needsCountdown = Boolean(
    order.data && order.data.status === 'AWAITING_PAYMENT' && !order.data.paid
    && order.data.payMethod === 'BANK_TRANSFER' && expiresIso,
  )

  useEffect(() => {
    expiredReloadedRef.current = false
    if (!needsCountdown || !expiresIso) {
      setRemainingSec(null)
      return
    }
    const deadlineMs = Date.parse(expiresIso)
    if (!Number.isFinite(deadlineMs)) {
      setRemainingSec(null)
      return
    }
    const tick = () => {
      const secs = Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000))
      setRemainingSec(secs)
      if (secs === 0 && !expiredReloadedRef.current) {
        expiredReloadedRef.current = true
        void order.reload()
      }
    }
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [needsCountdown, expiresIso, order.reload])

  const liveItems = (order.data?.items ?? []).filter((i) => i.status !== 'CANCELLED')
  const ready =
    order.data?.status === 'OPEN' &&
    (order.data?.takeawayStage
      ? order.data.takeawayStage === 'READY_FOR_PICKUP'
      : liveItems.length > 0 && liveItems.every((i) => i.status === 'READY' || i.status === 'SERVED'))
  const wasReady = useRef<boolean | null>(null)
  useEffect(() => unlockSound(), [])
  useEffect(() => {
    if (!order.data) return
    if (wasReady.current === false && ready) {
      chime(3)
      navigator.vibrate?.([300, 120, 300, 120, 500])
    }
    wasReady.current = ready
    document.title = ready ? '🔔 Món đã sẵn sàng · Savoris' : 'Theo dõi đơn mang về · Savoris'
  }, [ready, order.data])

  if (order.loading) {
    return (
      <div className="sv-site trk-page">
        <WebsiteHeader />
        <main className="trk-main">
          <div className="trk-shell">
            <div className="trk-empty-card">
              <Loading label="Đang mở đơn…" />
            </div>
          </div>
        </main>
        <WebsiteFooter />
      </div>
    )
  }

  const o = order.data
  if (!o) {
    return (
      <div className="sv-site trk-page">
        <WebsiteHeader />
        <main className="trk-main">
          <div className="trk-shell">
            <div className="trk-empty-card">
              <h2>Không tìm thấy đơn hàng</h2>
              <p>Đường dẫn theo dõi đơn không đúng hoặc đã hết hạn.</p>
              <div className="trk-hero-actions">
                <Link to="/" className="trk-btn"><ArrowLeft size={15} aria-hidden="true" /> Trang chủ</Link>
                <Link to="/mang-ve" className="trk-btn trk-btn--gold">Đặt đơn mang về</Link>
              </div>
            </div>
          </div>
        </main>
        <WebsiteFooter />
      </div>
    )
  }

  const step = stageStepIndex(o)
  const cancelled = o.status === 'CANCELLED' || o.takeawayStage === 'CANCELLED' || o.takeawayStage === 'REJECTED'
  const branchDisplay = publicBranchDisplayName(o.branchName)
  const rawAddr = formatBranchAddress(o.branchAddress)
  const branchAddr =
    rawAddr && rawAddr.trim().toLowerCase() !== branchDisplay.trim().toLowerCase()
      ? rawAddr
      : ''
  const pickupDigits = (o.code ?? '').split('-').pop() ?? ''

  async function claimTransfer() {
    setClaiming(true)
    try {
      await post(`/public/takeaway-orders/${token}/transferred`)
      await order.reload()
      toast('Đã báo quầy, thu ngân sẽ kiểm tra tiền về')
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Chưa báo được, thử lại', true)
    } finally {
      setClaiming(false)
    }
  }

  async function confirmReceived() {
    setConfirmingReceived(true)
    try {
      await post(`/public/takeaway-orders/${token}/confirm-received`)
      await order.reload()
      toast('Đã xác nhận nhận hàng! Cảm ơn bạn đã ủng hộ Savoris.')
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Chưa xác nhận được, vui lòng thử lại', true)
    } finally {
      setConfirmingReceived(false)
    }
  }

  async function cancelSelf() {
    const ok = await confirmDialog({
      title: `Hủy đơn mang về ${o?.code}?`,
      message: 'Đơn chưa được tiếp nhận/thanh toán sẽ bị hủy ngay và hoàn lại mã khuyến mãi hoặc điểm đã dùng (nếu có).',
      confirmLabel: 'Xác nhận hủy đơn',
    })
    if (!ok) return
    setCancelling(true)
    try {
      await post(`/public/takeaway-orders/${token}/cancel`, { reason: 'Khách tự hủy trên trang theo dõi' })
      await order.reload()
      toast('Đã hủy đơn hàng')
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không thể hủy đơn lúc này', true)
    } finally {
      setCancelling(false)
    }
  }

  async function turnOnPush() {
    setPush('asking')
    try {
      setPush(await subscribeToOrder(token))
    } catch {
      setPush('idle')
      toast('Chưa bật được thông báo trên trình duyệt này', true)
    }
  }

  async function sendDishReview(menuItemId: number) {
    setReviewBusy(true)
    try {
      const saved = await submitDishReview({ menuItemId, rating: reviewRating, comment: reviewComment.trim() || undefined })
      setReviewedDishes((prev) => ({
        ...prev,
        [menuItemId]: { rating: saved?.rating ?? reviewRating, comment: saved?.comment ?? (reviewComment.trim() || null) },
      }))
      setReviewingDishId(null)
      setReviewRating(5)
      setReviewComment('')
      toast('Cảm ơn bạn đã đánh giá món ăn!')
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Chưa gửi được đánh giá', true)
    } finally {
      setReviewBusy(false)
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      toast('Đã chép')
    } catch {
      // clipboard blocked
    }
  }

  const isLegacyCash = o.payMethod === 'CASH'
  const steps = ['Chờ thanh toán', 'Chờ xác nhận', 'Đang chế biến', 'Sẵn sàng nhận món', 'Hoàn thành']
  const totalCount = liveItems.reduce((sum, i) => sum + (i.quantity ?? 0), 0)

  return (
    <div className="sv-site trk-page">
      <WebsiteHeader />

      <main className="trk-main">
        <div className="trk-shell">
          <header className="trk-hero">
            <div className="trk-hero-copy">
              <span className="trk-kicker">SAVORIS — THEO DÕI ĐƠN HÀNG</span>
              <h1>Đơn <em>mang về.</em></h1>
              <div className="trk-meta-row">
                <span className="trk-meta-item trk-meta-code">{o.code}</span>
                <span className="trk-meta-item">
                  <MapPin size={14} aria-hidden="true" />
                  {branchDisplay}{branchAddr ? ` · ${branchAddr}` : ''}
                </span>
                {o.pickupAt && (
                  <span className="trk-meta-item">
                    <Clock size={14} aria-hidden="true" />
                    Hẹn nhận {new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(o.pickupAt))}
                  </span>
                )}
              </div>
            </div>

            <div className="trk-hero-right">
              <div className="trk-pickup-box" aria-label={`Mã nhận món ${o.code}`}>
                <div className="trk-pickup-label">
                  <span>Mã nhận món</span>
                  <small>Đọc tại quầy</small>
                </div>
                <div className="trk-pickup-digits">
                  {pickupDigits.split('').map((ch, idx) => (
                    <span key={idx} className="trk-digit">{ch}</span>
                  ))}
                </div>
              </div>
              <div className="trk-hero-actions">
                <Link to="/#chi-nhanh" className="trk-btn"><ArrowLeft size={14} aria-hidden="true" /> Chọn chi nhánh</Link>
                <Link to="/mang-ve" className="trk-btn"><ShoppingBag size={14} aria-hidden="true" /> Đặt thêm đơn</Link>
              </div>
            </div>
          </header>

          <div className="trk-grid">
            {/* Left Column: Live Progress, Payment & Notifications */}
            <div className="trk-col">
              {cancelled ? (
                <section className="trk-card" role="alert">
                  <div className="trk-card-head">
                    <div>
                      <small>Thông báo từ chi nhánh {branchDisplay}</small>
                      <div className="trk-stage-title">{o.takeawayStage === 'REJECTED' ? 'Đơn mang về đã bị từ chối' : 'Đơn đã hủy'}</div>
                    </div>
                    <span className="trk-pill trk-pill--bad">{o.takeawayStage === 'REJECTED' ? 'Đã từ chối' : 'Đã hủy'}</span>
                  </div>
                  {o.takeawayStage === 'REJECTED' && (
                    <div
                      style={{
                        background: 'rgba(239, 68, 68, 0.12)',
                        border: '1px solid rgba(239, 68, 68, 0.35)',
                        borderRadius: 10,
                        padding: '12px 14px',
                        marginBottom: 14,
                        fontSize: 14,
                      }}
                    >
                      <strong>Lý do từ chối:</strong> {o.cancelReason || 'Chi nhánh tạm không thể tiếp nhận đơn này.'}
                    </div>
                  )}
                  <p className="trk-transfer-note" style={{ marginBottom: 16 }}>
                    {o.takeawayStage !== 'REJECTED' && (o.cancelReason ? `${o.cancelReason}. ` : 'Đơn hàng đã được hủy. ')}
                    {o.payMethod === 'BANK_TRANSFER' && (
                      <>Nếu bạn đã chuyển khoản, chi nhánh {branchDisplay} sẽ hỗ trợ hoàn tiền — vui lòng liên hệ quầy kèm mã đơn <strong>{o.code}</strong>.</>
                    )}
                  </p>
                  <Link to="/mang-ve" className="trk-btn trk-btn--gold trk-btn--block">Đặt đơn mới</Link>
                </section>
              ) : (
                <section className="trk-card">
                  <div className="trk-card-head">
                    <div>
                      <small>Trạng thái chế biến &amp; nhận món</small>
                      <div className="trk-stage-title">
                        {o.takeawayStage === 'PENDING' && !o.paid && !isLegacyCash
                          ? 'Chờ thanh toán'
                          : o.takeawayStage ? STAGE_LABEL[o.takeawayStage] : o.status}
                      </div>
                    </div>
                    <span className={`trk-pill ${o.paid ? 'trk-pill--ok' : 'trk-pill--warn'}`}>
                      {o.paid ? 'Đã thanh toán' : o.payMethod === 'BANK_TRANSFER' ? 'Chưa thanh toán · Chuyển khoản' : 'Chưa thanh toán · Trả tại quầy'}
                    </span>
                  </div>

                  <ol className="trk-steps" aria-label="Tiến độ đơn">
                    {steps.map((label, i) => (
                      <li key={label} className={`trk-step${step > i ? ' is-done' : step === i ? ' is-now' : ''}`}>
                        <span className="trk-step-dot">{step > i ? <Check size={14} aria-hidden="true" /> : i + 1}</span>
                        <span className="trk-step-label">{label}</span>
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              {step === 3 && o.takeawayStage !== 'HANDED_OVER' && !cancelled && (
                <section className="trk-banner">
                  <PartyPopper size={22} aria-hidden="true" />
                  <div>
                    <strong>Món đã sẵn sàng!</strong>
                    Bạn có thể đến quầy {branchDisplay} nhận bằng mã <span>{o.code}</span> hoặc chờ quán bàn giao cho shipper.
                  </div>
                </section>
              )}
              {o.takeawayStage === 'HANDED_OVER' && !cancelled && (
                <section className="trk-banner" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                    <ShoppingBag size={22} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                    <div>
                      <strong>Đơn đã được quán bàn giao{o.handedOverAt ? ` lúc ${new Intl.DateTimeFormat('vi-VN', { timeStyle: 'short' }).format(new Date(o.handedOverAt))}` : ''}.</strong>
                      {' '}Khi bạn đã nhận đủ món, vui lòng bấm xác nhận bên dưới để hoàn tất đơn hàng và đánh giá món ăn.
                      {o.autoCompleteAt && (
                        <> (Hệ thống sẽ tự động hoàn tất lúc {new Intl.DateTimeFormat('vi-VN', { timeStyle: 'short' }).format(new Date(o.autoCompleteAt))} nếu không có phản hồi.)</>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="trk-btn trk-btn--gold trk-btn--block"
                    disabled={confirmingReceived}
                    onClick={() => void confirmReceived()}
                  >
                    <Check size={15} aria-hidden="true" />
                    {confirmingReceived ? 'Đang xác nhận…' : 'Tôi đã nhận được hàng'}
                  </button>
                </section>
              )}
              {step === 5 && !cancelled && (
                <section className="trk-banner">
                  <Check size={22} aria-hidden="true" />
                  <div>
                    <strong>Đã hoàn thành.</strong>
                    Cảm ơn {o.guestName}, chúc ngon miệng!
                  </div>
                </section>
              )}

              {!cancelled && !o.paid && o.payMethod === 'BANK_TRANSFER' && (
                <section className="trk-card trk-transfer">
                  <div className="trk-card-head" style={{ marginBottom: 0 }}>
                    <h2><Landmark size={17} aria-hidden="true" /> Chuyển khoản VietQR</h2>
                    {remainingSec !== null && (
                      <span
                        role="timer"
                        aria-label="Thời gian chuyển khoản còn lại"
                        className={`trk-pill ${remainingSec <= 180 ? 'trk-pill--bad' : 'trk-pill--warn'}`}
                        style={{ fontVariantNumeric: 'tabular-nums' }}
                      >
                        <Clock size={12} aria-hidden="true" />{' '}
                        {remainingSec > 0
                          ? `Còn ${String(Math.floor(remainingSec / 60)).padStart(2, '0')}:${String(remainingSec % 60).padStart(2, '0')}`
                          : o.transferClaimed ? 'Đang chờ quầy kiểm tra' : 'Đã hết hạn 15 phút'}
                      </span>
                    )}
                  </div>
                  {o.transferQrUrl ? (
                    <div className="trk-qr-frame">
                      <img src={mediaUrl(o.transferQrUrl) ?? o.transferQrUrl} alt="Mã QR chuyển khoản của quán" />
                    </div>
                  ) : (
                    <p className="trk-transfer-note">Chi nhánh chưa cập nhật ảnh mã QR, vui lòng chuyển khoản theo thông tin tài khoản bên dưới hoặc liên hệ chi nhánh.</p>
                  )}
                  <div className="trk-facts">
                    {o.bankAccount && (
                      <>
                        <div className="trk-fact-row">
                          <span>Ngân hàng</span>
                          <span className="trk-fact-val"><strong>{o.bankAccount.bank}</strong></span>
                        </div>
                        <div className="trk-fact-row">
                          <span>Số tài khoản</span>
                          <span className="trk-fact-val">
                            <strong>{o.bankAccount.accountNumber}</strong>
                            <button type="button" className="trk-btn trk-btn--sm" onClick={() => copy(o.bankAccount!.accountNumber!)}>
                              <Copy size={13} aria-hidden="true" /> Chép
                            </button>
                          </span>
                        </div>
                        {o.bankAccount.accountName && (
                          <div className="trk-fact-row">
                            <span>Chủ tài khoản</span>
                            <span className="trk-fact-val"><strong>{o.bankAccount.accountName}</strong></span>
                          </div>
                        )}
                      </>
                    )}
                    <div className="trk-fact-row">
                      <span>Số tiền</span>
                      <span className="trk-fact-val">
                        <strong>{money(o.totalAmount)}</strong>
                        <button type="button" className="trk-btn trk-btn--sm" onClick={() => copy(String(o.totalAmount))}>
                          <Copy size={13} aria-hidden="true" /> Chép
                        </button>
                      </span>
                    </div>
                    <div className="trk-fact-row">
                      <span>Nội dung</span>
                      <span className="trk-fact-val">
                        <strong>{o.code}</strong>
                        <button type="button" className="trk-btn trk-btn--sm" onClick={() => copy(o.code!)}>
                          <Copy size={13} aria-hidden="true" /> Chép
                        </button>
                      </span>
                    </div>
                  </div>

                  {o.transferQrUrl && (
                    <a className="trk-btn trk-btn--block" href={mediaUrl(o.transferQrUrl) ?? o.transferQrUrl} target="_blank" rel="noreferrer">
                      <ExternalLink size={15} aria-hidden="true" /> Mở ảnh mã QR để lưu / quét
                    </a>
                  )}

                  <p className="trk-transfer-note">
                    Ghi đúng nội dung <strong>{o.code}</strong>.{' '}
                    {o.autoConfirm
                      ? 'Khi giao dịch thành công, hệ thống tự xác nhận thanh toán và cập nhật trực tiếp tại đây.'
                      : 'Thu ngân kiểm tra tiền về sẽ xác nhận thanh toán trên hệ thống.'}
                  </p>

                  {o.transferClaimed ? (
                    <div className="trk-claimed">
                      <Check size={17} aria-hidden="true" />
                      <span>Đã báo quầy bạn chuyển khoản. Thu ngân đang kiểm tra tiền về.</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className={`trk-btn trk-btn--block${o.autoConfirm ? '' : ' trk-btn--gold'}`}
                      disabled={claiming}
                      onClick={claimTransfer}
                    >
                      {claiming && <span className="spinner" aria-hidden="true" />}
                      {o.autoConfirm ? 'Chuyển rồi mà chưa cập nhật? Báo quầy' : 'Tôi đã chuyển khoản'}
                    </button>
                  )}
                </section>
              )}

              {!cancelled && !o.paid && o.payMethod === 'CASH' && (
                <section className="trk-pay-cash">
                  <span className="trk-pay-cash-icon"><Wallet size={18} aria-hidden="true" /></span>
                  <div>
                    <strong>Thanh toán tại quầy {branchDisplay}</strong>
                    <p>Đọc mã đơn <strong>{o.code}</strong> và thanh toán <strong>{money(o.totalAmount)}</strong> khi đến nhận món.</p>
                  </div>
                </section>
              )}

              {step < 4 && !cancelled && push !== 'unsupported' && (
                <section className="trk-push">
                  <div className="trk-push-copy">
                    <BellRing size={18} aria-hidden="true" />
                    {push === 'on'
                      ? <span>Bạn sẽ nhận thông báo khi món sẵn sàng, kể cả khi đã đóng trang này.</span>
                      : push === 'denied'
                        ? <span>Trình duyệt đang chặn thông báo. Cứ giữ trang này mở, món xong sẽ báo chuông.</span>
                        : <span>Món sẵn sàng sẽ báo cho bạn ngay lập tức.</span>}
                  </div>
                  {push !== 'on' && push !== 'denied' && (
                    <button type="button" className="trk-btn trk-btn--gold" disabled={push === 'asking'} onClick={turnOnPush}>
                      {push === 'asking' && <span className="spinner" aria-hidden="true" />} Báo cho tôi khi món xong
                    </button>
                  )}
                </section>
              )}
            </div>

            {/* Right Column: Order Summary & Cancel */}
            <aside className="trk-col">
              <section className="trk-card trk-card--sticky">
                <div className="trk-card-head">
                  <h2>Món của bạn ({totalCount})</h2>
                  {o.paid && <span className="trk-pill trk-pill--ok"><Check size={13} aria-hidden="true" /> Đã thanh toán</span>}
                </div>

                <div className="trk-items">
                  {(o.items ?? []).map((i, n) => {
                    const canRateDish = step === 5 && !cancelled && i.status !== 'CANCELLED' && Boolean(i.menuItemId) && Boolean(customerSession)
                    const myReview = i.menuItemId ? reviewedDishes[i.menuItemId] : undefined
                    const isReviewing = i.menuItemId != null && reviewingDishId === i.menuItemId
                    return (
                      <div key={n} style={{ display: 'grid', gap: 8 }}>
                        <div className={`trk-item${i.status === 'CANCELLED' ? ' is-cancelled' : ''}`}>
                          <DishThumb src={i.imageUrl} name={i.itemName} size="sm" />
                          <div className="trk-item-info">
                            <span className="trk-item-name">{i.quantity} × {i.itemName}</span>
                            {i.notes && <span className="trk-item-note">Ghi chú: {i.notes}</span>}
                            {canRateDish && (
                              <div style={{ marginTop: 6, display: 'grid', gap: 4 }}>
                                {myReview ? (
                                  <>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                      <span className="trk-pill trk-pill--ok"><Star size={12} fill="currentColor" aria-hidden="true" /> Đã đánh giá {myReview.rating}★</span>
                                      <button
                                        type="button"
                                        className="trk-btn"
                                        style={{ padding: '2px 8px', fontSize: 11.5 }}
                                        onClick={() => {
                                          if (isReviewing) {
                                            setReviewingDishId(null)
                                          } else {
                                            setReviewingDishId(i.menuItemId!)
                                            setReviewRating(myReview.rating)
                                            setReviewComment(myReview.comment ?? '')
                                          }
                                        }}
                                      >
                                        {isReviewing ? 'Đóng' : 'Sửa'}
                                      </button>
                                    </div>
                                    {myReview.comment && (
                                      <span className="trk-item-note" style={{ color: '#e2c899' }}>“{myReview.comment}”</span>
                                    )}
                                  </>
                                ) : (
                                  <div>
                                    <button
                                      type="button"
                                      className="trk-btn"
                                      style={{ padding: '4px 10px', fontSize: 12 }}
                                      onClick={() => { setReviewingDishId(isReviewing ? null : i.menuItemId!); setReviewRating(5); setReviewComment('') }}
                                    >
                                      <Star size={12} aria-hidden="true" /> {isReviewing ? 'Đóng' : 'Đánh giá món'}
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                          <div className="trk-item-right">
                            <span className="trk-item-price">{money(i.amount)}</span>
                            {o.status !== 'AWAITING_PAYMENT' && i.status && (
                              <span className={`trk-pill ${ITEM_PILL_CLASS[i.status] ?? ''}`}>
                                {i.status === 'READY' ? 'Xong' : ITEM_STATUS_LABEL[i.status]}
                              </span>
                            )}
                          </div>
                        </div>
                        {isReviewing && i.menuItemId && (
                          <form
                            style={{ display: 'grid', gap: 8, padding: '10px 12px', borderRadius: 10, border: '1px solid rgba(212, 175, 55, 0.25)', background: 'rgba(255,255,255,0.03)' }}
                            onSubmit={(e) => { e.preventDefault(); void sendDishReview(i.menuItemId!) }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }} role="radiogroup" aria-label={`Đánh giá ${i.itemName}`}>
                              {[1, 2, 3, 4, 5].map((star) => (
                                <button
                                  key={star}
                                  type="button"
                                  role="radio"
                                  aria-checked={reviewRating === star}
                                  aria-label={`${star} sao`}
                                  style={{ background: 'none', border: 0, cursor: 'pointer', color: star <= reviewRating ? '#d4af37' : '#64748b', padding: 2 }}
                                  onClick={() => setReviewRating(star)}
                                >
                                  <Star size={18} fill={star <= reviewRating ? 'currentColor' : 'none'} />
                                </button>
                              ))}
                            </div>
                            <textarea
                              rows={2}
                              maxLength={1000}
                              value={reviewComment}
                              onChange={(e) => setReviewComment(e.target.value)}
                              placeholder="Chia sẻ cảm nhận của bạn về món ăn…"
                              style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(0,0,0,0.28)', color: 'inherit', fontSize: 13 }}
                            />
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                              <button type="button" className="trk-btn" disabled={reviewBusy} onClick={() => setReviewingDishId(null)}>Hủy</button>
                              <button type="submit" className="trk-btn trk-btn--gold" disabled={reviewBusy}>
                                {reviewBusy ? 'Đang gửi…' : 'Gửi đánh giá'}
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    )
                  })}
                </div>

                {o.notes && <p className="trk-order-note">Ghi chú đơn: {o.notes}</p>}

                <div className="trk-totals">
                  <div className="trk-total-row"><span>Tạm tính</span><span>{money(o.subtotal)}</span></div>
                  {!!o.discountAmount && <div className="trk-total-row"><span>Khuyến mãi</span><span>−{money(o.discountAmount)}</span></div>}
                  {!!o.pointsDiscount && <div className="trk-total-row"><span>Điểm thưởng ({o.pointsUsed} điểm)</span><span>−{money(o.pointsDiscount)}</span></div>}
                  {!!o.vatAmount && <div className="trk-total-row"><span>VAT</span><span>{money(o.vatAmount)}</span></div>}
                  <div className="trk-total-grand"><span>Tổng cộng</span><strong>{money(o.totalAmount)}</strong></div>
                </div>

                {o.canCancel && (
                  <div className="trk-cancel-wrap">
                    <button type="button" className="trk-btn trk-btn--danger trk-btn--block" disabled={cancelling} onClick={() => void cancelSelf()}>
                      <XCircle size={15} aria-hidden="true" /> {cancelling ? 'Đang hủy đơn…' : 'Hủy đơn hàng này'}
                    </button>
                  </div>
                )}
              </section>
            </aside>
          </div>
        </div>
      </main>

      <WebsiteFooter />
    </div>
  )
}
