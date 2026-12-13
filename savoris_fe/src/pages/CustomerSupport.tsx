import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  MessageSquarePlus,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { ApiError, get, post, getWithHeaders, postWithHeaders } from '../api/client'
import { branchLabel, resolvePublicBranches } from '../api/site'
import { VN_PHONE_ERROR, isValidVnPhone, normalizeVnPhone } from '../lib/phone'
import './customer-support.css'

type Ticket = { referenceCode: string; accessToken: string; status: string }
type Handoff = { question?: string; answer?: string }
type Branch = { id: number; name: string; code: string }
type SupportMessage = { id: number; senderType: 'CUSTOMER' | 'STAFF' | 'ASSISTANT'; body: string; createdAt: string }
const ACTIVE_TICKET_KEY = 'alibibee.support.active'

function readActiveTicket(): Ticket | null {
  try {
    return JSON.parse(sessionStorage.getItem(ACTIVE_TICKET_KEY) ?? 'null') as Ticket | null
  } catch {
    return null
  }
}

function statusMeta(status?: string): { label: string; tone: 'open' | 'progress' | 'resolved' } {
  if (status === 'IN_PROGRESS') return { label: 'Nhân viên đang hỗ trợ', tone: 'progress' }
  if (status === 'RESOLVED' || status === 'CLOSED') return { label: 'Đã giải quyết', tone: 'resolved' }
  return { label: 'Đã tiếp nhận', tone: 'open' }
}

function formatMessageTime(iso?: string) {
  if (!iso) return ''
  return new Date(iso).toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
  })
}

export function CustomerSupport() {
  const { state } = useLocation()
  const handoff = (state ?? {}) as Handoff
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [branchId, setBranchId] = useState('')
  const [issue, setIssue] = useState(handoff.question ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [branches, setBranches] = useState<Branch[]>([])
  const [activeTicket, setActiveTicket] = useState<Ticket | null>(readActiveTicket)
  const [messages, setMessages] = useState<SupportMessage[]>([])
  const [chatDraft, setChatDraft] = useState('')
  const [chatBusy, setChatBusy] = useState(false)
  const [copiedCode, setCopiedCode] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement | null>(null)
  const prevMsgCountRef = useRef(0)

  useEffect(() => {
    void get<Branch[]>('/public/branches')
      .then((rows) => setBranches(resolvePublicBranches(Array.isArray(rows) ? rows : [])))
      .catch(() => setBranches([]))
  }, [])

  useEffect(() => {
    if (!activeTicket) return
    let live = true
    const refresh = async () => {
      try {
        const result = await getWithHeaders<SupportMessage[]>(
          `/public/support-tickets/${activeTicket.referenceCode}/messages`,
          { 'X-Support-Token': activeTicket.accessToken },
        )
        if (live) {
          setMessages(result)
          setError('')
        }
      } catch {
        if (live) setError('Mình đang thử kết nối lại với nhân viên hỗ trợ…')
      }
    }
    void refresh()
    const timer = window.setInterval(() => {
      void refresh()
    }, 4000)
    return () => {
      live = false
      window.clearInterval(timer)
    }
  }, [activeTicket])

  useEffect(() => {
    if (messages.length > prevMsgCountRef.current) {
      messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' })
    }
    prevMsgCountRef.current = messages.length
  }, [messages])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!isValidVnPhone(phone)) {
      setError(VN_PHONE_ERROR)
      return
    }
    setBusy(true)
    setError('')
    try {
      const result = await post<Ticket>('/public/support-tickets', {
        customerName: name.trim(),
        customerPhone: normalizeVnPhone(phone),
        branchId: branchId ? Number(branchId) : null,
        issue,
        conversationContext: handoff.answer ? `Trả lời của trợ lý: ${handoff.answer}` : null,
      })
      sessionStorage.setItem(ACTIVE_TICKET_KEY, JSON.stringify(result))
      prevMsgCountRef.current = 0
      setActiveTicket(result)
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Không gửi được yêu cầu, vui lòng thử lại.')
    } finally {
      setBusy(false)
    }
  }

  async function sendMessageBody() {
    const body = chatDraft.trim()
    if (!activeTicket || !body || chatBusy) return
    setChatBusy(true)
    setError('')
    try {
      const result = await postWithHeaders<SupportMessage[]>(
        `/public/support-tickets/${activeTicket.referenceCode}/messages`,
        { body },
        { 'X-Support-Token': activeTicket.accessToken },
      )
      setMessages(result)
      setChatDraft('')
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Chưa gửi được tin nhắn. Bạn thử lại nhé.')
    } finally {
      setChatBusy(false)
    }
  }

  function sendChatMessage(event: FormEvent) {
    event.preventDefault()
    void sendMessageBody()
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void sendMessageBody()
    }
  }

  function startNewTicket() {
    sessionStorage.removeItem(ACTIVE_TICKET_KEY)
    prevMsgCountRef.current = 0
    setActiveTicket(null)
    setMessages([])
    setChatDraft('')
    setError('')
  }

  async function copyReferenceCode() {
    if (!activeTicket) return
    try {
      await navigator.clipboard?.writeText(activeTicket.referenceCode)
      setCopiedCode(true)
      window.setTimeout(() => setCopiedCode(false), 1800)
    } catch {
      // Clipboard may be unavailable in non-HTTPS contexts
    }
  }

  function senderName(senderType: SupportMessage['senderType']) {
    return senderType === 'CUSTOMER' ? 'Bạn' : senderType === 'STAFF' ? 'Nhân viên Savoris' : 'Trợ lí alibibee'
  }

  const hasStaffReply = messages.some(m => m.senderType === 'STAFF')
  const badge = statusMeta(hasStaffReply && activeTicket?.status === 'OPEN' ? 'IN_PROGRESS' : activeTicket?.status)

  return (
    <div className="cs-page">
      <nav className="cs-topbar" aria-label="Điều hướng hỗ trợ">
        <div className="cs-topbar__inner">
          <Link to="/" className="cs-back">
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Trang chủ</span>
          </Link>

          <Link to="/" className="cs-brand">
            <span className="cs-brand__name">SAVORIS</span>
            <span className="cs-brand__sub">VIETNAMESE CUISINE</span>
          </Link>

          <div className="cs-topbar__links">
            <Link to="/thuc-don" className="cs-topbar__link">Thực đơn</Link>
            <Link to="/dat-ban" className="cs-topbar__cta">Đặt bàn</Link>
          </div>
        </div>
      </nav>

      <main className="customer-support">
        <header className="customer-support__hero">
          <p className="customer-support__eyebrow">CHĂM SÓC KHÁCH HÀNG</p>
          <h1>{activeTicket ? 'Cuộc trò chuyện của bạn' : 'Chúng tôi luôn sẵn sàng lắng nghe'}</h1>
          <p className="customer-support__subtitle">
            {activeTicket
              ? 'Nhân viên Savoris sẽ trực tiếp đồng hành và giải đáp yêu cầu của bạn trong khung trò chuyện này.'
              : 'Gửi yêu cầu đến đội ngũ Savoris. Cuộc trò chuyện được lưu tự động trong phiên trình duyệt này.'}
          </p>
        </header>

        {activeTicket ? (
          <div className="cs-layout cs-layout--chat">
            <aside className="cs-rail" aria-label="Thông tin yêu cầu">
              <div className="cs-card cs-ticket-card">
                <span className="customer-support__eyebrow">YÊU CẦU CỦA BẠN</span>

                <div className="cs-ticket-code">
                  <strong>{activeTicket.referenceCode}</strong>
                  <button
                    type="button"
                    className="cs-icon-btn"
                    onClick={copyReferenceCode}
                    title="Sao chép mã yêu cầu"
                    aria-label="Sao chép mã yêu cầu"
                  >
                    {copiedCode ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                  </button>
                </div>

                <p className="cs-ticket-card__note">
                  Trợ lí alibibee đã chuyển yêu cầu đến nhân viên Savoris.
                </p>
              </div>

              <div className="cs-card cs-info-card">
                <div className="cs-info-item">
                  <Clock size={15} className="cs-info-item__icon" aria-hidden="true" />
                  <div>
                    <span className="cs-info-item__label">Thời gian hỗ trợ</span>
                    <p>10:00 – 22:00 hằng ngày · Phản hồi thường trong 2–5 phút</p>
                  </div>
                </div>
                <div className="cs-info-item">
                  <ShieldCheck size={15} className="cs-info-item__icon" aria-hidden="true" />
                  <div>
                    <span className="cs-info-item__label">Phiên trò chuyện riêng tư</span>
                    <p>Nội dung tự động đồng bộ mỗi 4 giây trong phiên trình duyệt này.</p>
                  </div>
                </div>
              </div>

              <button type="button" className="cs-secondary-btn" onClick={startNewTicket}>
                <MessageSquarePlus size={15} aria-hidden="true" />
                <span>Tạo yêu cầu hỗ trợ mới</span>
              </button>
            </aside>

            <section className="support-chat" aria-label={`Cuộc trò chuyện ${activeTicket.referenceCode}`}>
              <header className="support-chat__header">
                <div className="support-chat__agent">
                  <div className="support-chat__avatar" aria-hidden="true">
                    SV
                    <span className="support-chat__online-dot" />
                  </div>
                  <div className="support-chat__agent-info">
                    <h2>Nhân viên Savoris</h2>
                    <span>Chăm sóc khách hàng · Trực tuyến</span>
                  </div>
                </div>
                <span className={`cs-status cs-status--${badge.tone}`}>
                  <span className="cs-status__dot" aria-hidden="true" />
                  {badge.label}
                </span>
              </header>

              <div className="support-chat__messages" aria-live="polite">
                {messages.length === 0 ? (
                  <div className="support-chat__waiting">
                    <Sparkles size={18} aria-hidden="true" />
                    <p>Đang kết nối với nhân viên hỗ trợ…</p>
                  </div>
                ) : (
                  messages.map(message => {
                    const role = message.senderType.toLowerCase()
                    const isCustomer = message.senderType === 'CUSTOMER'
                    return (
                      <div key={message.id} className={`support-chat__row support-chat__row--${role}`}>
                        {!isCustomer && (
                          <div
                            className={`support-chat__msg-avatar support-chat__msg-avatar--${role}`}
                            aria-hidden="true"
                          >
                            {message.senderType === 'ASSISTANT' ? <Sparkles size={13} /> : 'SV'}
                          </div>
                        )}
                        <article className={`support-chat__message support-chat__message--${role}`}>
                          <header className="support-chat__meta">
                            <span className="support-chat__sender">{senderName(message.senderType)}</span>
                            {message.createdAt && <time>{formatMessageTime(message.createdAt)}</time>}
                          </header>
                          <p>{message.body}</p>
                        </article>
                      </div>
                    )
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {error && (
                <p className="support-chat__alert" role="status">
                  {error}
                </p>
              )}

              <form className="support-chat__form" onSubmit={sendChatMessage}>
                <label className="sr-only" htmlFor="support-chat-message">
                  Tin nhắn cho nhân viên
                </label>
                <div className="support-chat__composer">
                  <textarea
                    id="support-chat-message"
                    aria-label="Tin nhắn cho nhân viên"
                    rows={1}
                    maxLength={2000}
                    placeholder="Nhập tin nhắn… (Enter để gửi)"
                    value={chatDraft}
                    onChange={event => setChatDraft(event.target.value)}
                    onKeyDown={handleComposerKeyDown}
                  />
                  <button type="submit" className="support-chat__send" disabled={!chatDraft.trim() || chatBusy}>
                    <Send size={14} aria-hidden="true" />
                    <span>{chatBusy ? 'Đang gửi…' : 'Gửi'}</span>
                  </button>
                </div>
              </form>
            </section>
          </div>
        ) : (
          <div className="cs-layout cs-layout--intake">
            <aside className="cs-rail">
              <div className="cs-card support-chat__intro">
                <div className="cs-intro-head">
                  <span className="cs-intro-badge" aria-hidden="true">
                    <Sparkles size={14} />
                  </span>
                  <strong>Trợ lí alibibee</strong>
                </div>
                <p>
                  Xin chào, tôi sẽ chuyển cuộc trò chuyện này cho nhân viên Savoris. Cho tôi xin tên và số điện thoại để
                  nhân viên hỗ trợ bạn nhé.
                </p>
              </div>

              <div className="cs-card cs-info-card">
                <span className="customer-support__eyebrow">CHÚNG TÔI CÓ THỂ HỖ TRỢ</span>
                <ul className="cs-topics">
                  <li>Đặt bàn tiệc, phòng riêng hoặc đoàn đông người</li>
                  <li>Đặt món mang về và theo dõi đơn hàng</li>
                  <li>Tư vấn thành phần món ăn &amp; yêu cầu dị ứng</li>
                  <li>Hóa đơn, ưu đãi thành viên và góp ý dịch vụ</li>
                </ul>
              </div>

              {handoff.answer && (
                <details className="customer-support__context">
                  <summary>Ngữ cảnh từ trợ lý</summary>
                  <p>{handoff.answer}</p>
                </details>
              )}
            </aside>

            <form className="customer-support__form" onSubmit={submit}>
              <div className="cs-form-grid">
                <label>
                  <span>Họ và tên</span>
                  <input
                    required
                    maxLength={100}
                    placeholder="Ví dụ: Nguyễn Minh An"
                    value={name}
                    onChange={e => setName(e.target.value)}
                  />
                </label>
                <label>
                  <span>Số điện thoại</span>
                  <input
                    required
                    type="tel"
                    inputMode="tel"
                    maxLength={15}
                    placeholder="Ví dụ: 0912345678"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                  />
                </label>
              </div>

              <label>
                <span>Chi nhánh liên quan (nếu có)</span>
                <select value={branchId} onChange={e => setBranchId(e.target.value)}>
                  <option value="">Chưa chọn</option>
                  {branches.map(branch => (
                    <option key={branch.id} value={branch.id}>
                      {branchLabel(branch)}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                <span>Bạn cần hỗ trợ gì?</span>
                <textarea
                  required
                  maxLength={2000}
                  rows={5}
                  placeholder="Mô tả ngắn gọn yêu cầu của bạn để nhân viên hỗ trợ nhanh nhất…"
                  value={issue}
                  onChange={e => setIssue(e.target.value)}
                />
              </label>

              {error && (
                <p className="cs-form-error" role="alert">
                  {error}
                </p>
              )}

              <button type="submit" className="cs-submit-btn" disabled={busy}>
                {busy ? 'Đang gửi…' : 'Gửi yêu cầu hỗ trợ'}
              </button>
            </form>
          </div>
        )}
      </main>
    </div>
  )
}
