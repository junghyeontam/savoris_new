import { ArrowUpRight, LoaderCircle, Send, Sparkles, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { matchWebsiteBranch } from '../../api/site'
import { websiteBranches, type WebsiteBranch } from '../../content/website'
import { answerQuestion, assistantFallback, mentionedBranch, type AssistantAnswer } from './assistant-knowledge'
import { AssistantUnavailable, requestAssistant } from './assistant-api'
import './site-assistant.css'

type Turn = AssistantAnswer & { role: 'user' | 'assistant'; source?: 'guide' | 'ai'; feedback?: boolean }
const TOPICS = [
  { label: 'Đặt bàn', message: 'Cách đặt bàn như thế nào?' },
  { label: 'Thực đơn', message: 'Cho tôi xem thực đơn' },
  { label: 'Chi nhánh & giờ mở cửa', message: 'Thông tin chi nhánh và giờ mở cửa' },
  { label: 'Mang về & thanh toán', message: 'Cách đặt món mang về và thanh toán' },
]

export function SiteAssistant({ branches, currentBranch }: { branches?: WebsiteBranch[]; currentBranch?: WebsiteBranch } = {}) {
  const branchList = branches && branches.length > 0 ? branches : websiteBranches
  const [open, setOpen] = useState(false)
  const [turns, setTurns] = useState<Turn[]>([{ role: 'assistant', content: 'Xin chào, mình là alibibee. Bạn đang tìm một bàn ăn, một món ngon hay một chi nhánh gần mình?' }])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [showTopics, setShowTopics] = useState(true)
  const location = useLocation()
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const launcherRef = useRef<HTMLButtonElement>(null)
  const messagesRef = useRef<HTMLDivElement>(null)
  const requestRef = useRef<AbortController | null>(null)
  const unavailable = useRef(false)
  const branchRef = useRef<WebsiteBranch | undefined>(undefined)
  const topicRef = useRef<AssistantAnswer['topic']>(undefined)

  useEffect(() => {
    branchRef.current = currentBranch ?? matchWebsiteBranch(branchList, location.pathname.split('/chi-nhanh/')[1]?.split('/')[0] ?? '')
    topicRef.current = undefined
  }, [location.pathname, currentBranch, branchList])
  useEffect(() => () => requestRef.current?.abort(), [])
  useEffect(() => { if (open) closeRef.current?.focus({ preventScroll: true }) }, [open])
  useEffect(() => {
    const list = messagesRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [turns, busy, open])

  function close() { setOpen(false); requestAnimationFrame(() => launcherRef.current?.focus({ preventScroll: true })) }

  async function sendMessage(text: string) {
    const message = text.trim().slice(0, 1500)
    if (!message || requestRef.current) return
    setDraft(''); setShowTopics(false)
    const branch = mentionedBranch(message, branchList) ?? branchRef.current
    branchRef.current = branch
    const local = answerQuestion(message, branch, topicRef.current, branchList)
    setTurns(current => [...current, { role: 'user', content: message }])
    if (local) {
      topicRef.current = local.topic ?? topicRef.current
      setTurns(current => [...current, { ...local, role: 'assistant', source: 'guide' }])
      return
    }
    if (unavailable.current) {
      setTurns(current => [...current, { ...assistantFallback, role: 'assistant', source: 'guide' }])
      return
    }
    const controller = new AbortController()
    requestRef.current = controller
    const timer = window.setTimeout(() => controller.abort(), 8000)
    setBusy(true)
    try {
      const reply = await requestAssistant(message, turns.slice(-10).map(({ role, content }) => ({ role, content })), controller.signal)
      setTurns(current => [...current, { role: 'assistant', content: reply, source: 'ai' }])
    } catch (cause) {
      if (cause instanceof AssistantUnavailable) unavailable.current = true
      setTurns(current => [...current, { ...assistantFallback, role: 'assistant', source: 'guide' }])
    } finally {
      clearTimeout(timer); requestRef.current = null; setBusy(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); void sendMessage(draft) }

  return <div className="site-assistant">
    {open && <section id="site-assistant-panel" className="site-assistant__panel" role="dialog" aria-labelledby="site-assistant-title" onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); close() } }}>
      <header className="site-assistant__head">
        <img className="site-assistant__mark" src="/images/alibibee-chat-avatar.jpg" alt="" />
        <div><span className="site-assistant__eyebrow">SAVORIS CONCIERGE</span><strong id="site-assistant-title">Trợ lí alibibee</strong><span>Hướng dẫn cho bữa hẹn của bạn</span></div>
        <button ref={closeRef} className="site-assistant__close" type="button" aria-label="Đóng trợ lý" onClick={close}><X aria-hidden="true" /></button>
      </header>
      <div ref={messagesRef} className="site-assistant__messages" role="log" aria-label="Cuộc trò chuyện" aria-live="polite" aria-relevant="additions text">
        {turns.map((turn, index) => <div className={'site-assistant__turn site-assistant__turn--' + turn.role} key={index}>
          <span className="site-assistant__sender">{turn.role === 'user' ? 'Bạn' : turn.source === 'ai' ? 'alibibee · AI' : 'alibibee · Hướng dẫn Savoris'}</span>
          <p className={'site-assistant__bubble site-assistant__bubble--' + turn.role}>{turn.content}</p>
          {turn.actions && <div className="site-assistant__actions">{turn.actions.map(action => <Link key={action.to} to={action.to} onClick={() => setOpen(false)}>{action.label}<ArrowUpRight aria-hidden="true"/></Link>)}</div>}
          {index === turns.length - 1 && index > 0 && turn.role === 'assistant' && <div className="site-assistant__resolution">
            {turn.feedback ? <span>Cảm ơn bạn! Mình luôn sẵn sàng hướng dẫn thêm.</span> : <><span>Thông tin này có hữu ích không?</span><button type="button" onClick={() => setTurns(current => current.map((item, i) => i === index ? { ...item, feedback: true } : item))}>Có, cảm ơn</button><button type="button" onClick={() => { setShowTopics(true); inputRef.current?.focus({ preventScroll: true }) }}>Mình cần hỏi thêm</button></>}
          </div>}
        </div>)}
        {busy && <p className="site-assistant__typing" role="status"><LoaderCircle aria-hidden="true"/>Đang tìm thông tin…</p>}
      </div>
      <div className="site-assistant__suggestions">
        <button type="button" className="site-assistant__topics-toggle" aria-expanded={showTopics} aria-controls="site-assistant-topics" onClick={() => setShowTopics(value => !value)}><Sparkles aria-hidden="true"/>Gợi ý câu hỏi <span>{showTopics ? '−' : '+'}</span></button>
        {showTopics && <div id="site-assistant-topics" className="site-assistant__topics">{TOPICS.map(topic => <button key={topic.label} type="button" disabled={busy} onClick={() => void sendMessage(topic.message)}>{topic.label}</button>)}</div>}
      </div>
      <form className="site-assistant__form" onSubmit={submit}>
        <textarea id="site-assistant-message" ref={inputRef} aria-label="Tin nhắn" rows={1} maxLength={1500} placeholder="Bạn muốn hỏi điều gì?" value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={event => {
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
          event.preventDefault(); void sendMessage(draft)
        }}/>
        <button type="submit" aria-label="Gửi tin nhắn" disabled={!draft.trim() || busy}><Send aria-hidden="true"/></button>
      </form>
      <p className="site-assistant__privacy">Hướng dẫn có sẵn ngay. Đặt bàn và đơn hàng cần xác nhận trên trang tương ứng.</p>
    </section>}
    {!open && <button ref={launcherRef} className="site-assistant__launcher" type="button" aria-label="Mở Trợ lí alibibee" aria-expanded={false} aria-controls="site-assistant-panel" onClick={() => setOpen(true)}><img src="/images/alibibee-chat-avatar.jpg" alt=""/><span>Trợ lí alibibee</span></button>}
  </div>
}
