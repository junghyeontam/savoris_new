import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider, STAFF, useAuth } from './auth'
import { api, getSession, saveSession, subscribeEvents, type Session } from './api/client'

function makeSession(role: Session['staff']['role'] = 'CASHIER'): Session {
  return {
    staff: {
      id: 42,
      username: 'thungan1',
      fullName: 'Thu ngân CN01',
      role,
      branchId: 1,
      branchName: 'Chi nhánh 01',
      permissions: ['ORDER_VIEW', 'TAKEAWAY_VIEW', 'PAYMENT_TAKE', 'DISCOUNT_APPLY', 'REFUND_REQUEST'],
    },
    accessToken: 'access-old',
    refreshToken: 'refresh-old',
  }
}

function LogoutHarness() {
  const { session, logout } = useAuth()
  return (
    <div>
      <span data-testid="user">{session ? session.staff.fullName : 'SIGNED_OUT'}</span>
      <button onClick={() => void logout()}>Đăng xuất</button>
    </div>
  )
}

describe('staff logout and SSE session safety', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    sessionStorage.clear()
    saveSession(null)
  })

  afterEach(() => {
    cleanup()
    saveSession(null)
    globalThis.fetch = originalFetch
    vi.restoreAllMocks()
  })

  it('clears session immediately, aborts active SSE streams, and sends refreshToken to /auth/logout', async () => {
    saveSession(makeSession('CASHIER'))

    let streamAborted = false
    const logoutBodies: string[] = []
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/approvals/events')) {
        return await new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            streamAborted = true
            reject(new DOMException('Aborted', 'AbortError'))
          })
        })
      }
      if (url.includes('/auth/me')) {
        return new Response(JSON.stringify(makeSession('CASHIER').staff), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }
      if (url.includes('/branches')) {
        return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } })
      }
      if (url.includes('/auth/logout')) {
        logoutBodies.push(String(init?.body ?? ''))
        return new Response(null, { status: 204 })
      }
      return new Response('{}', { status: 200 })
    })
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const stopStream = subscribeEvents('/approvals/events?branchId=1', vi.fn(), vi.fn())

    render(
      <MemoryRouter initialEntries={['/admin/billing']}>
        <AuthProvider>
          <Routes>
            <Route path="/admin/billing" element={<LogoutHarness />} />
            <Route path={`${STAFF}/dang-nhap`} element={<div>LOGIN_PAGE</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    )

    expect(screen.getByTestId('user').textContent).toBe('Thu ngân CN01')

    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }))

    // Synchronous logout: local session and SSE stream are terminated immediately
    expect(getSession()).toBeNull()
    expect(sessionStorage.getItem('savoris.staff')).toBeNull()
    expect(streamAborted).toBe(true)

    await waitFor(() => {
      expect(logoutBodies).toEqual([JSON.stringify({ refreshToken: 'refresh-old' })])
    })
    expect(screen.getByTestId('user').textContent).toBe('SIGNED_OUT')
    stopStream()
  })

  it('never resurrects a logged-out session when an in-flight /auth/refresh finishes late', async () => {
    saveSession(makeSession('CASHIER'))

    let resolveRefresh!: (r: Response) => void
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/orders/manage')) {
        return new Response(JSON.stringify({ code: 'UNAUTHORIZED' }), { status: 401 })
      }
      if (url.includes('/auth/refresh')) {
        return await new Promise<Response>((resolve) => {
          resolveRefresh = resolve
        })
      }
      return new Response('{}', { status: 200 })
    })
    globalThis.fetch = fetchMock as unknown as typeof fetch

    // Start an API call that receives 401 and kicks off /auth/refresh
    const pendingCall = api('GET', '/orders/manage').catch(() => 'failed')

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/auth/refresh'), expect.anything())
    })

    // User clicks Logout while /auth/refresh is still in flight
    await act(async () => {
      saveSession(null)
    })
    expect(getSession()).toBeNull()

    // Now the stale /auth/refresh resolves with a brand-new accessToken
    resolveRefresh(new Response(JSON.stringify({
      accessToken: 'access-resurrected',
      refreshToken: 'refresh-resurrected',
      staff: makeSession('CASHIER').staff,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }))

    await pendingCall

    // Session MUST stay null (no bounce back to /admin/billing!)
    expect(getSession()).toBeNull()
    expect(sessionStorage.getItem('savoris.staff')).toBeNull()
  })

  it('stops SSE cleanly on 403 Forbidden without calling /auth/refresh', async () => {
    saveSession(makeSession('CASHIER'))
    const onConnection = vi.fn()
    const fetchMock = vi.fn(async () => new Response(null, { status: 403 }))
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const stop = subscribeEvents('/approvals/events?branchId=99', vi.fn(), onConnection)

    await waitFor(() => {
      expect(onConnection).toHaveBeenCalledWith(false)
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining('/auth/refresh'), expect.anything())
    stop()
  })

  it('multiplexes duplicate SSE subscriptions onto one HTTP connection and pauses when tab is hidden', async () => {
    saveSession(makeSession('CASHIER'))
    const abortedSignals: boolean[] = []
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          abortedSignals.push(true)
          reject(new DOMException('Aborted', 'AbortError'))
        })
      })
    })
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const onUpdate1 = vi.fn()
    const onUpdate2 = vi.fn()
    // Three watchers/pages subscribing to the same branch stream must share ONE single HTTP connection
    const stop1 = subscribeEvents('/live/branches/2/events', onUpdate1, vi.fn())
    const stop2 = subscribeEvents('/live/branches/2/events', onUpdate2, vi.fn())
    const stop3 = subscribeEvents('/live/branches/2/events', vi.fn(), vi.fn())

    expect(fetchMock).toHaveBeenCalledTimes(1)

    // Unsubscribing one page keeps the shared stream alive for remaining watchers
    stop3()
    expect(abortedSignals).toHaveLength(0)

    // Hiding the tab releases the HTTP/1.1 connection immediately
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(abortedSignals).toHaveLength(1)

    // Returning to the tab reconnects once and refreshes every subscriber
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(onUpdate1).toHaveBeenCalledTimes(1)
    expect(onUpdate2).toHaveBeenCalledTimes(1)

    // Unsubscribing all listeners closes the shared connection
    stop1()
    expect(abortedSignals).toHaveLength(1)
    stop2()
    expect(abortedSignals).toHaveLength(2)
  })
})
