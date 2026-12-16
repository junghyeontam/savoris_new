import { ArrowLeft, BellRing, Check, Clock, Copy, ExternalLink, Landmark, MapPin, PackageCheck, PartyPopper, ShoppingBag, Wallet, XCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ApiError, get, post } from '../api/client'
import { formatBranchAddress, mediaUrl, publicBranchDisplayName } from '../api/site'
import type { TakeawayStage, WebTakeawayResponse } from '../api/types'
import { DishThumb } from '../components/DishThumb'
import { Loading } from '../components/Feedback'
import { WebsiteFooter, WebsiteHeader } from '../components/site/RestaurantWebsite'
import { useToast } from '../components/Toast'
import { confirmDialog } from '../components/ui/Dialog'
import { chime, unlockSound } from '../lib/chime'
import { ITEM_STATUS_LABEL, money } from '../lib/format'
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
  CONFIRMED: 'Đã xác nhận · chờ bếp',
  PREPARING: 'Bếp đang chế biến',
  PACKING: 'Đang đóng gói',
  READY_FOR_PICKUP: 'Sẵn sàng nhận món',
  COMPLETED: 'Đã bàn giao & hoàn thành',
  CANCELLED: 'Đã hủy',
  REJECTED: 'Đã từ chối',
}

function stageStepIndex(o: WebTakeawayResponse): number {
  const stage = o.takeawayStage
  if (stage === 'COMPLETED' || o.status === 'COMPLETED') return 5
  if (stage === 'READY_FOR_PICKUP') return 4
  if (stage === 'PACKING') return 3
  if (stage === 'PREPARING') return 2
  if (stage === 'CONFIRMED') return 1
  if (o.status === 'OPEN') {
    const live = (o.items ?? []).filter((i) => i.status !== 'CANCELLED')
    if (live.length > 0 && live.every((i) => i.status === 'READY' || i.status === 'SERVED')) return 4
    if (live.some((i) => i.status === 'COOKING' || i.status === 'READY')) return 2
    return 1
  }
  return 0
}

export function TakeawayTrack() {
  const { token = '' } = useParams()
  const toast = useToast()
  const order = useData(() => get<WebTakeawayResponse>(`/public/takeaway-orders/${token}`), [token], 5000)
  const [push, setPush] = useState<PushState>(initialPushState)
  const [claiming, setClaiming] = useState(false)
  const [cancelling, setCancelling] = useState(false)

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

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      toast('Đã chép')
    } catch {
      // clipboard blocked
    }
  }

  const steps = ['Chờ xác nhận', 'Đã xác nhận', 'Đang chế biến', 'Đóng gói', 'Sẵn sàng nhận']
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
                <Link to="/thuc-don" className="trk-btn"><ArrowLeft size={14} aria-hidden="true" /> Thực đơn</Link>
                <Link to="/mang-ve" className="trk-btn"><ShoppingBag size={14} aria-hidden="true" /> Đặt thêm đơn</Link>
              </div>
            </div>
          </header>

          <div className="trk-grid">
            {/* Left Column: Live Progress, Payment & Notifications */}
            <div className="trk-col">
              {cancelled ? (
                <section className="trk-card">
                  <div className="trk-card-head">
                    <div>
                      <small>Trạng thái đơn hàng</small>
                      <div className="trk-stage-title">{o.takeawayStage === 'REJECTED' ? 'Đơn bị từ chối' : 'Đơn đã hủy'}</div>
                    </div>
                    <span className="trk-pill trk-pill--bad">{o.takeawayStage === 'REJECTED' ? 'Đã từ chối' : 'Đã hủy'}</span>
                  </div>
                  <p className="trk-transfer-note" style={{ marginBottom: 16 }}>
                    {o.cancelReason ? `${o.cancelReason}. ` : 'Đơn hàng đã được hủy. '}
                    {o.payMethod === 'BANK_TRANSFER' && (
                      <>Nếu bạn đã chuyển khoản, vui lòng liên hệ quầy chi nhánh {branchDisplay} để được hỗ trợ hoàn tiền.</>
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
                        {o.takeawayStage ? STAGE_LABEL[o.takeawayStage] : o.status}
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

              {step === 3 && !cancelled && (
                <section className="trk-banner">
                  <PackageCheck size={22} aria-hidden="true" />
                  <div>
                    <strong>Đang đóng gói!</strong>
                    Nhân viên đang hoàn tất đóng gói cho đơn <span>{o.code}</span>.
                  </div>
                </section>
              )}
              {step === 4 && !cancelled && (
                <section className="trk-banner">
                  <PartyPopper size={22} aria-hidden="true" />
                  <div>
                    <strong>Món đã sẵn sàng nhận!</strong>
                    Mời {o.guestName} nhận tại quầy {branchDisplay}, đọc mã <span>{o.code}</span>.
                  </div>
                </section>
              )}
              {step === 5 && !cancelled && (
                <section className="trk-banner">
                  <Check size={22} aria-hidden="true" />
                  <div>
                    <strong>Đã bàn giao &amp; hoàn thành.</strong>
                    Cảm ơn {o.guestName}, chúc ngon miệng!
                  </div>
                </section>
              )}

              {!cancelled && !o.paid && o.payMethod === 'BANK_TRANSFER' && (
                <section className="trk-card trk-transfer">
                  <div className="trk-card-head" style={{ marginBottom: 0 }}>
                    <h2><Landmark size={17} aria-hidden="true" /> Chuyển khoản VietQR</h2>
                  </div>
                  {o.transferQrUrl ? (
                    <div className="trk-qr-frame">
                      <img src={mediaUrl(o.transferQrUrl) ?? o.transferQrUrl} alt="Mã QR chuyển khoản của quán" />
                    </div>
                  ) : (
                    <p className="trk-transfer-note">Quán chưa cài mã QR, vui lòng trả tiền mặt hoặc thẻ tại quầy.</p>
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
                  {(o.items ?? []).map((i, n) => (
                    <div key={n} className={`trk-item${i.status === 'CANCELLED' ? ' is-cancelled' : ''}`}>
                      <DishThumb src={i.imageUrl} name={i.itemName} size="sm" />
                      <div className="trk-item-info">
                        <span className="trk-item-name">{i.quantity} × {i.itemName}</span>
                        {i.notes && <span className="trk-item-note">Ghi chú: {i.notes}</span>}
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
                  ))}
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
