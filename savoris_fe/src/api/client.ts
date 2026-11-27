import type { AuthResponse, ErrorResponse, StaffResponse } from './types'

const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api/v1'
export function apiOrigin() {
  return new URL(BASE, window.location.origin).origin
}
export function apiUrl(path: string) {
  return `${BASE}${path}`
}
export interface Session {
  /** mustChangePassword: added by the server with forced password change (V27); not yet in the generated types */
  staff: StaffResponse & { mustChangePassword?: boolean }
  accessToken?: string
  refreshToken?: string
}

// Vietnamese wording for the error codes staff meet most; anything else shows the server's message
const MESSAGES: Record<string, string> = {
  INVALID_CREDENTIALS: 'Sai tên đăng nhập hoặc mật khẩu',
  TOO_MANY_LOGIN_ATTEMPTS: 'Sai quá nhiều lần, thử lại sau 15 phút',
  ACCOUNT_RESIGNED: 'Tài khoản đã nghỉ việc',
  FORBIDDEN: 'Bạn không có quyền làm việc này',
  BRANCH_BUSY: 'Bếp đang quá tải: tạm ngưng nhận đơn mang đi / giao hàng',
  MENU_ITEM_UNAVAILABLE: 'Món này đang hết hoặc không bán ở chi nhánh',
  INSUFFICIENT_CASH: 'Khách đưa chưa đủ tiền',
  ALREADY_PAID: 'Đơn đã thanh toán',
  ORDER_NOT_PAID: 'Đơn chưa thanh toán',
  NOT_ENOUGH_POINTS: 'Khách không đủ điểm',
  PROMOTION_NOT_APPLICABLE: 'Mã khuyến mãi không dùng được cho đơn này',
  PAYMENT_METHOD_NOT_SUPPORTED: 'Phương thức thanh toán này chưa được hỗ trợ cho đơn hàng',
  DUPLICATE_TABLE_NAME: 'Chi nhánh đã có bàn tên này, đặt tên khác',
  PASSWORD_CHANGE_REQUIRED: 'Bạn cần đổi mật khẩu trước khi tiếp tục',
  TOO_MANY_OPEN_TICKETS: 'Số điện thoại này đã có 3 yêu cầu đang chờ xử lý. Vui lòng theo dõi yêu cầu cũ hoặc gọi trực tiếp nhà hàng.',
}

export class ApiError extends Error {
  status: number
  code?: string
  detail?: string

  constructor(status: number, body?: ErrorResponse) {
    const code = body?.code
    const fieldErrors = body?.errors?.map((e) => e.message).filter(Boolean).join('; ')
    super((code && MESSAGES[code]) || fieldErrors || body?.message || `Lỗi ${status}`)
    this.status = status
    this.code = code
    this.detail = body?.message
  }
}

export function loadSession(): Session | null {
  try {
    const raw = sessionStorage.getItem('savoris.staff')
    if (!raw) return null
    const s = JSON.parse(raw) as Session
    return s?.staff?.id ? s : null
  } catch {
    return null
  }
}

export function saveSession(session: Session | null) {
  const prevId = current?.staff?.id
  const nextId = session?.staff?.id
  if (!session || prevId !== nextId) {
    sessionEpoch += 1
    refreshing = null
  }
  if (!session) {
    abortAllEventStreams()
  }
  try {
    if (session) sessionStorage.setItem('savoris.staff', JSON.stringify(session))
    else sessionStorage.removeItem('savoris.staff')
  } catch {
    // private mode: the session simply lives in memory
  }
  current = session
  listeners.forEach((l) => l(session))
}

export function sessionFromAuth(payload: AuthResponse | StaffResponse, previous?: Session): Session | null {
  const response = payload as AuthResponse & StaffResponse
  const staff = response.staff ?? (response.id ? response as StaffResponse : previous?.staff)
  if (!staff?.id) return null
  return {
    staff,
    accessToken: response.accessToken ?? previous?.accessToken,
    refreshToken: response.refreshToken ?? previous?.refreshToken,
  }
}

let current: Session | null = loadSession()
let sessionEpoch = 0
const listeners = new Set<(s: Session | null) => void>()

interface StreamListener {
  onUpdate: () => void
  onConnection: (connected: boolean) => void
}

interface SharedStream {
  path: string
  listeners: Set<StreamListener>
  connected: boolean
  everConnected: boolean
  stopped: boolean
  paused: boolean
  controller?: AbortController
  retryTimer?: ReturnType<typeof setTimeout>
  stop: () => void
  pause: () => void
  resume: () => void
}

const sharedStreams = new Map<string, SharedStream>()
let visibilityHooked = false

function isTabHidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden'
}

function ensureVisibilityHook() {
  if (visibilityHooked || typeof document === 'undefined') return
  visibilityHooked = true
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      sharedStreams.forEach((stream) => stream.pause())
    } else if (current?.accessToken) {
      sharedStreams.forEach((stream) => stream.resume())
    }
  })
}

export function onSessionChange(listener: (s: Session | null) => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
export function getSession() {
  return current
}
export function getSessionEpoch() {
  return sessionEpoch
}
export function abortAllEventStreams() {
  Array.from(sharedStreams.values()).forEach((stream) => stream.stop())
  sharedStreams.clear()
}

// Server-sent events: multiplexed per path within a tab and paused while the tab is hidden,
// so multiple watchers/pages and multiple open tabs never exhaust the browser's 6 HTTP/1.1 connections per origin.
export function subscribeEvents(path: string, onUpdate: () => void, onConnection: (connected: boolean) => void) {
  ensureVisibilityHook()
  const listener: StreamListener = { onUpdate, onConnection }
  let stream = sharedStreams.get(path)

  if (!stream) {
    const entry: SharedStream = {
      path,
      listeners: new Set(),
      connected: false,
      everConnected: false,
      stopped: false,
      paused: false,
      stop: () => {
        if (entry.stopped) return
        entry.stopped = true
        entry.connected = false
        entry.controller?.abort()
        entry.controller = undefined
        if (entry.retryTimer) {
          clearTimeout(entry.retryTimer)
          entry.retryTimer = undefined
        }
        sharedStreams.delete(path)
      },
      pause: () => {
        if (entry.stopped || entry.paused) return
        entry.paused = true
        entry.connected = false
        entry.controller?.abort()
        entry.controller = undefined
        if (entry.retryTimer) {
          clearTimeout(entry.retryTimer)
          entry.retryTimer = undefined
        }
      },
      resume: () => {
        if (entry.stopped || !entry.paused || !current?.accessToken) return
        entry.paused = false
        entry.listeners.forEach((l) => l.onUpdate())
        void connect(true)
      },
    }

    const notifyConnection = (ok: boolean) => {
      entry.connected = ok
      entry.listeners.forEach((l) => l.onConnection(ok))
    }

    const connect = async (allowRefresh = true) => {
      if (entry.stopped || entry.paused || !current?.accessToken) return
      const ctrl = new AbortController()
      entry.controller = ctrl
      let retryDelay = 2000
      try {
        const headers: Record<string, string> = { Accept: 'text/event-stream' }
        if (current?.accessToken) headers.Authorization = `Bearer ${current.accessToken}`
        const response = await fetch(apiUrl(path), { headers, credentials: 'include', cache: 'no-store', signal: ctrl.signal })
        if (entry.stopped || entry.paused || ctrl.signal.aborted) return
        if (response.status === 401) {
          if (allowRefresh && current && await refresh()) {
            if (!entry.stopped && !entry.paused) return void connect(false)
          }
          if (!entry.stopped && !entry.paused) notifyConnection(false)
          entry.stop()
          return
        }
        if (response.status === 403) {
          if (!entry.stopped && !entry.paused) notifyConnection(false)
          entry.stop()
          return
        }
        if (!response.ok || !response.body) throw new Error(`SSE ${response.status}`)
        notifyConnection(true)
        if (entry.everConnected) entry.listeners.forEach((l) => l.onUpdate())
        entry.everConnected = true
        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        let eventName = ''
        while (!entry.stopped && !entry.paused) {
          const { value, done } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split(/\r?\n/)
          buffer = lines.pop() ?? ''
          for (const line of lines) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim()
            else if (line === '') {
              // Every named event means "reload"; 'ready' only opens the stream
              if (eventName && eventName !== 'ready') entry.listeners.forEach((l) => l.onUpdate())
              eventName = ''
            }
          }
        }
        await reader.cancel().catch(() => undefined)
        if (!entry.stopped && !entry.paused) notifyConnection(false)
      } catch {
        if (entry.stopped || entry.paused || ctrl.signal.aborted) return
        notifyConnection(false)
        retryDelay = 4000
      }
      if (!entry.stopped && !entry.paused && current?.accessToken) {
        entry.retryTimer = setTimeout(() => void connect(true), retryDelay)
      }
    }

    sharedStreams.set(path, entry)
    stream = entry
    entry.listeners.add(listener)
    if (isTabHidden()) {
      entry.paused = true
    } else {
      void connect(true)
    }
  } else {
    stream.listeners.add(listener)
    if (stream.connected) onConnection(true)
  }

  return () => {
    stream.listeners.delete(listener)
    if (stream.listeners.size === 0) {
      stream.stop()
    }
  }
}

let refreshing: Promise<boolean> | null = null

// Access tokens last an hour; on a 401 try the refresh token once before giving up
async function refresh(): Promise<boolean> {
  if (refreshing) return refreshing
  const epochAtStart = sessionEpoch
  const run = async (): Promise<boolean> => {
    try {
      const rt = current?.refreshToken
      if (!rt) return false
      const res = await fetch(`${BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: rt }),
      })
      // Never resurrect a session if the user signed out or switched accounts while refresh was in flight
      if (sessionEpoch !== epochAtStart || !current) return false
      if (!res.ok) return false
      const payload = (await res.json()) as AuthResponse | StaffResponse
      if (sessionEpoch !== epochAtStart || !current) return false
      const session = sessionFromAuth(payload, current ?? undefined)
      if (!session) return false
      saveSession(session)
      return true
    } catch {
      return false
    }
  }
  const promise = run().finally(() => {
    if (refreshing === promise) refreshing = null
  })
  refreshing = promise
  return promise
}

export async function api<T>(method: string, path: string, body?: unknown, retry = true, extraHeaders: Record<string, string> = {}): Promise<T> {
  const epochAtStart = sessionEpoch
  const headers: Record<string, string> = {}
  const form = body instanceof FormData
  if (body !== undefined && !form) headers['Content-Type'] = 'application/json'
  const token = current?.accessToken
  if (token) headers['Authorization'] = `Bearer ${token}`
  Object.assign(headers, extraHeaders)

  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, credentials: 'include', cache: 'no-store', body: body === undefined ? undefined : form ? body : JSON.stringify(body) })
  } catch {
    throw new ApiError(0, { code: 'NETWORK', message: 'Không kết nối được máy chủ. Kiểm tra backend đã chạy chưa.' })
  }

  if (res.status === 401 && retry && !path.startsWith('/auth/login') && !path.startsWith('/auth/refresh')) {
    if (sessionEpoch !== epochAtStart || !current) {
      throw new ApiError(401, { code: 'UNAUTHORIZED', message: 'Phiên đăng nhập đã kết thúc' })
    }
    if (await refresh()) return api<T>(method, path, body, false, extraHeaders)
    if (sessionEpoch === epochAtStart) saveSession(null)
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => undefined)) as ErrorResponse | undefined
    throw new ApiError(res.status, data)
  }
  if (res.status === 204) return undefined as T
  const text = await res.text()
  return (text ? JSON.parse(text) : undefined) as T
}

export const get = <T,>(path: string) => api<T>('GET', path)
export const post = <T,>(path: string, body?: unknown) => api<T>('POST', path, body ?? {})
export const getWithHeaders = <T,>(path: string, headers: Record<string, string>) => api<T>('GET', path, undefined, true, headers)
export const postWithHeaders = <T,>(path: string, body: unknown, headers: Record<string, string>) => api<T>('POST', path, body, true, headers)
export const put = <T,>(path: string, body?: unknown) => api<T>('PUT', path, body)
export const patch = <T,>(path: string, body?: unknown) => api<T>('PATCH', path, body ?? {})
export const del = <T,>(path: string) => api<T>('DELETE', path)
export function upload<T>(path: string, file: File, method = 'PUT') {
  const form = new FormData()
  form.append('file', file)
  return api<T>(method, path, form)
}
