import { apiUrl } from './client'

/**
 * Lightweight SSE subscriber for public guest streams and authenticated customer streams.
 * Pauses cleanly when the tab is hidden, resumes with a catch-up reload, and stops on 401/403/404.
 */
export function subscribeCustomerEvents(
  path: string,
  onUpdate: () => void,
  options?: {
    bearerToken?: string
    onConnection?: (connected: boolean) => void
  },
): () => void {
  let stopped = false
  let everConnected = false
  let controller: AbortController | undefined
  let retryTimer: ReturnType<typeof setTimeout> | undefined

  const clearRetry = () => {
    if (retryTimer) {
      clearTimeout(retryTimer)
      retryTimer = undefined
    }
  }

  const connect = async () => {
    if (stopped || (typeof document !== 'undefined' && document.hidden)) return
    const ctrl = new AbortController()
    controller = ctrl
    let retryDelay = 2500
    try {
      const headers: Record<string, string> = { Accept: 'text/event-stream' }
      if (options?.bearerToken) {
        headers.Authorization = `Bearer ${options.bearerToken}`
      }
      const response = await fetch(apiUrl(path), {
        headers,
        credentials: 'include',
        cache: 'no-store',
        signal: ctrl.signal,
      })
      if (stopped || ctrl.signal.aborted) return
      if (response.status === 401 || response.status === 403 || response.status === 404) {
        options?.onConnection?.(false)
        stopped = true
        return
      }
      if (!response.ok || !response.body) {
        throw new Error(`SSE ${response.status}`)
      }
      options?.onConnection?.(true)
      if (everConnected) onUpdate()
      everConnected = true

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let eventName = ''
      while (!stopped) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split(/\r?\n/)
        buffer = lines.pop() ?? ''
        for (const line of lines) {
          if (line.startsWith('event:')) {
            eventName = line.slice(6).trim()
          } else if (line === '') {
            if (eventName && eventName !== 'ready') {
              onUpdate()
            }
            eventName = ''
          }
        }
      }
    } catch {
      retryDelay = 4000
    }
    if (!stopped && !ctrl.signal.aborted) {
      options?.onConnection?.(false)
      clearRetry()
      retryTimer = setTimeout(() => {
        if (!stopped && (typeof document === 'undefined' || !document.hidden)) {
          void connect()
        }
      }, retryDelay)
    }
  }

  const onVisibility = () => {
    if (stopped) return
    if (document.hidden) {
      clearRetry()
      controller?.abort()
      controller = undefined
      options?.onConnection?.(false)
    } else {
      onUpdate()
      void connect()
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility)
  }
  void connect()

  return () => {
    stopped = true
    clearRetry()
    controller?.abort()
    controller = undefined
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }
}
