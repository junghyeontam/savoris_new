import { ArrowLeft, BellRing, Check, Clock, Copy, ExternalLink, Landmark, PackageCheck, PartyPopper, Wallet, XCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ApiError, get, post } from '../api/client'
import { formatBranchAddress, mediaUrl, publicBranchDisplayName } from '../api/site'
import type { TakeawayStage, WebTakeawayResponse } from '../api/types'
import { Counter } from '../components/Counter'
import { DishThumb } from '../components/DishThumb'
import { Empty, Loading } from '../components/Feedback'
import { useToast } from '../components/Toast'
import { confirmDialog } from '../components/ui/Dialog'
import { chime, unlockSound } from '../lib/chime'
import { ITEM_STATUS_LABEL, money } from '../lib/format'
import { initialPushState, subscribeToOrder, type PushState } from '../lib/push'
import { useData } from '../lib/useData'

const STATE_CLASS: Record<string, string> = {
  PENDING: 'state-neutral', COOKING: 'state-info', READY: 'state-ok', SERVED: 'state-ok', CANCELLED: 'state-bad',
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

  if (order.loading) return <div className="guest"><Loading label="Đang mở đơn…" /></div>
  const o = order.data
  if (!o) {
    return (
      <div className="guest">
        <header className="guest-board"><Link to="/" className="guest-back"><ArrowLeft size={16} aria-hidden="true" /> Trang chủ</Link></header>
        <div className="guest-body">
          <Empty title="Không tìm thấy đơn">Đường link đơn không đúng hoặc đã hết hạn.</Empty>
          <Link to="/mang-ve" className="btn btn-primary btn-block">Đặt đơn mang về</Link>
        </div>
      </div>
    )
  }

  const step = stageStepIndex(o)
  const cancelled = o.status === 'CANCELLED' || o.takeawayStage === 'CANCELLED' || o.takeawayStage === 'REJECTED'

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

  return (
    <div className="guest">
      <header className="guest-board">
        <Link to="/thuc-don" className="guest-back"><ArrowLeft size={16} aria-hidden="true" /> Thực đơn</Link>
        <div className="guest-table">Đơn mang về</div>
        <div className="guest-code"><Counter value={o.code!.split('-').pop()!} label={`Mã đơn ${o.code}`} size="lg" /></div>
        <div className="guest-where">
          {o.code} · {publicBranchDisplayName(o.branchName)}
          {formatBranchAddress(o.branchAddress) ? ` · ${formatBranchAddress(o.branchAddress)}` : ''}
          {o.pickupAt && (
            <> · <Clock size={13} style={{ verticalAlign: '-2px' }} /> Hẹn nhận {new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(o.pickupAt))}</>
          )}
        </div>
      </header>

      <main className="guest-body">
        {cancelled ? (
          <div className="panel panel-pad">
            <Empty title={o.takeawayStage === 'REJECTED' ? 'Đơn bị từ chối' : 'Đơn đã hủy'}>
              {o.cancelReason ? `${o.cancelReason}. ` : ''}
              Nếu bạn đã chuyển khoản, vui lòng liên hệ quầy chi nhánh để được hỗ trợ hoàn tiền.
            </Empty>
            <Link to="/mang-ve" className="btn btn-primary btn-block">Đặt đơn mới</Link>
          </div>
        ) : (
          <>
            <div className="panel panel-pad" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <small className="muted">Trạng thái chế biến &amp; nhận món</small>
                <div style={{ fontWeight: 700, fontSize: 16 }}>
                  {o.takeawayStage ? STAGE_LABEL[o.takeawayStage] : o.status}
                </div>
              </div>
              <span className={`state ${o.paid ? 'state-ok' : 'state-warn'}`}>
                {o.paid ? 'Đã thanh toán' : o.payMethod === 'BANK_TRANSFER' ? 'Chưa thanh toán (Chuyển khoản)' : 'Chưa thanh toán (Trả tại quầy)'}
              </span>
            </div>

            <ol className="track-steps" aria-label="Tiến độ đơn">
              {steps.map((label, i) => (
                <li key={label} className={step > i ? 'done' : step === i ? 'now' : ''}>
                  <span className="dot">{step > i ? <Check size={14} aria-hidden="true" /> : i + 1}</span>{label}
                </li>
              ))}
            </ol>
          </>
        )}

        {!cancelled && !o.paid && o.payMethod === 'BANK_TRANSFER' && (
          <section className="panel pay-transfer">
            <h2><Landmark size={18} aria-hidden="true" /> Chuyển khoản VietQR</h2>
            {o.transferQrUrl
              ? <img src={mediaUrl(o.transferQrUrl) ?? o.transferQrUrl} alt="Mã QR chuyển khoản của quán" className="transfer-qr" />
              : <p className="muted">Quán chưa cài mã QR, vui lòng trả tiền mặt hoặc thẻ tại quầy.</p>}
            <div className="transfer-facts">
              {o.bankAccount && <>
                <div className="fact-text"><span>Ngân hàng</span><strong>{o.bankAccount.bank}</strong></div>
                <div className="fact-account"><span>Số tài khoản</span><strong className="num">{o.bankAccount.accountNumber}</strong>
                  <button className="btn btn-sm btn-ghost" onClick={() => copy(o.bankAccount!.accountNumber!)}><Copy size={14} aria-hidden="true" /> Chép</button></div>
                {o.bankAccount.accountName && <div className="fact-text"><span>Chủ tài khoản</span><strong>{o.bankAccount.accountName}</strong></div>}
              </>}
              <div><span>Số tiền</span><strong className="num">{money(o.totalAmount)}</strong>
                <button className="btn btn-sm btn-ghost" onClick={() => copy(String(o.totalAmount))}><Copy size={14} aria-hidden="true" /> Chép</button></div>
              <div><span>Nội dung</span><strong className="num">{o.code}</strong>
                <button className="btn btn-sm btn-ghost" onClick={() => copy(o.code!)}><Copy size={14} aria-hidden="true" /> Chép</button></div>
            </div>
            {o.transferQrUrl && (
              <a className="btn btn-block" href={mediaUrl(o.transferQrUrl) ?? o.transferQrUrl} target="_blank" rel="noreferrer">
                <ExternalLink size={16} aria-hidden="true" /> Mở ảnh mã QR để lưu / quét
              </a>
            )}
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              Ghi đúng nội dung <strong>{o.code}</strong>.{' '}
              {o.autoConfirm
                ? 'Khi giao dịch thành công, hệ thống tự xác nhận thanh toán và cập nhật trực tiếp tại đây.'
                : 'Thu ngân kiểm tra tiền về sẽ xác nhận thanh toán trên hệ thống.'}
            </p>
            {o.transferClaimed
              ? <div className="notice notice-ok" style={{ width: '100%' }}><Check size={18} aria-hidden="true" /> Đã báo quầy bạn chuyển khoản. Thu ngân đang kiểm tra tiền về.</div>
              : <button className={`btn btn-block${o.autoConfirm ? '' : ' btn-primary'}`} disabled={claiming} onClick={claimTransfer}>
                  {claiming && <span className="spinner" aria-hidden="true" />} {o.autoConfirm ? 'Chuyển rồi mà chưa cập nhật? Báo quầy' : 'Tôi đã chuyển khoản'}
                </button>}
          </section>
        )}

        {!cancelled && !o.paid && o.payMethod === 'CASH' && (
          <section className="panel panel-pad pay-cash">
            <Wallet size={28} aria-hidden="true" />
            <div>
              <strong>Thanh toán tại quầy {o.branchName}</strong>
              <p>Đọc mã đơn <strong className="num">{o.code}</strong> và thanh toán <strong className="num">{money(o.totalAmount)}</strong> khi đến nhận món.</p>
            </div>
          </section>
        )}

        {step < 4 && !cancelled && push !== 'unsupported' && (
          <section className="push-ask">
            <BellRing size={20} aria-hidden="true" />
            {push === 'on'
              ? <span>Bạn sẽ nhận thông báo khi món sẵn sàng, kể cả khi đã đóng trang này.</span>
              : push === 'denied'
                ? <span>Trình duyệt đang chặn thông báo. Cứ giữ trang này mở, món xong sẽ báo chuông.</span>
                : <>
                    <span>Món sẵn sàng sẽ báo cho bạn ngay lập tức.</span>
                    <button className="btn btn-sm btn-primary" disabled={push === 'asking'} onClick={turnOnPush}>
                      {push === 'asking' && <span className="spinner" aria-hidden="true" />} Báo cho tôi khi món xong
                    </button>
                  </>}
          </section>
        )}

        {step === 3 && !cancelled && (
          <section className="ready-banner"><PackageCheck size={24} aria-hidden="true" /><div><strong>Đang đóng gói!</strong> Nhân viên đang hoàn tất đóng gói cho đơn <span className="num">{o.code}</span>.</div></section>
        )}
        {step === 4 && !cancelled && (
          <section className="ready-banner"><PartyPopper size={26} aria-hidden="true" /><div><strong>Món đã sẵn sàng nhận!</strong> Mời {o.guestName} nhận tại quầy {o.branchName}, đọc mã <span className="num">{o.code}</span>.</div></section>
        )}
        {step === 5 && !cancelled && (
          <section className="ready-banner"><Check size={26} aria-hidden="true" /><div><strong>Đã bàn giao &amp; hoàn thành.</strong> Cảm ơn {o.guestName}, chúc ngon miệng!</div></section>
        )}

        <section className="panel">
          <div className="panel-head">
            <h2>Món của bạn</h2>
            {o.paid && <span className="state state-ok"><Check size={14} aria-hidden="true" /> Đã thanh toán</span>}
          </div>
          <div style={{ padding: '4px 18px' }}>
            {(o.items ?? []).map((i, n) => (
              <div key={n} className={`line${i.status === 'CANCELLED' ? ' cancelled' : ''}`}>
                <span className="lname with-thumb">
                  <DishThumb src={i.imageUrl} name={i.itemName} size="sm" />
                  <span>
                    {i.quantity} × {i.itemName}
                    {i.notes && <small className="muted" style={{ display: 'block' }}>Ghi chú: {i.notes}</small>}
                  </span>
                </span>
                <span className="lamt">{money(i.amount)}</span>
                {o.status !== 'AWAITING_PAYMENT' && (
                  <span className="lsub"><span className={`state ${STATE_CLASS[i.status ?? ''] ?? 'state-neutral'}`}>{i.status === 'READY' ? 'Xong' : ITEM_STATUS_LABEL[i.status ?? '']}</span></span>
                )}
              </div>
            ))}
          </div>
          {o.notes && <p className="muted" style={{ padding: '0 18px 8px', margin: 0, fontSize: 13 }}>Ghi chú đơn: {o.notes}</p>}
          <div className="money-proof">
            <div className="mrow"><span>Tạm tính</span><span>{money(o.subtotal)}</span></div>
            {!!o.discountAmount && <div className="mrow"><span>Khuyến mãi</span><span>−{money(o.discountAmount)}</span></div>}
            {!!o.pointsDiscount && <div className="mrow"><span>Điểm thưởng ({o.pointsUsed} điểm)</span><span>−{money(o.pointsDiscount)}</span></div>}
            {!!o.vatAmount && <div className="mrow"><span>VAT</span><span>{money(o.vatAmount)}</span></div>}
            <div className="total"><span>Tổng cộng</span><strong className="num">{money(o.totalAmount)}</strong></div>
          </div>
        </section>

        {o.canCancel && (
          <button type="button" className="btn btn-block" disabled={cancelling} onClick={() => void cancelSelf()}>
            <XCircle size={16} aria-hidden="true" /> {cancelling ? 'Đang hủy đơn…' : 'Hủy đơn hàng này'}
          </button>
        )}
      </main>
    </div>
  )
}
