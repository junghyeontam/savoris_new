import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { readMigratedStorage } from './lib/storage'
import { abortAllEventStreams, apiUrl, get, getSession, getSessionEpoch, onSessionChange, post, saveSession, sessionFromAuth, type Session } from './api/client'
import type { AuthResponse, BranchResponse, StaffResponse } from './api/types'
import { canFrom, isChainWide, type Can } from './lib/access'

interface AuthState {
  session: Session | null
  authLoading: boolean
  role?: string
  /** Permissions of the signed-in account (from the server) */
  can: Can
  /** Owner and accountant: the whole chain */
  chainWide: boolean
  /**
   * The branch the screen works on: always the account's own branch for branch staff; for the owner and the
   * accountant the branch picked in the header, or undefined for the whole chain.
   */
  branchId?: number
  branches: BranchResponse[]
  setBranchId: (id: number | null) => void
  // After a branch is added, renamed or closed
  reloadBranches: () => Promise<void>
  login: (username: string, password: string) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)
const BRANCH_KEY = 'savoris.branch'
const LEGACY_BRANCH_KEY = 'dinechain.branch'

export function AuthProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const isLoginRoute = pathname === `${STAFF}/dang-nhap` || pathname === '/admin/login'
  const requiresAuth = !isLoginRoute && (pathname.startsWith('/admin') || pathname.startsWith('/nha-hang') || pathname.startsWith('/phuc-vu'))
  const [session, setSession] = useState<Session | null>(getSession())
  const [authLoading, setAuthLoading] = useState(() => requiresAuth && !getSession())
  const [branches, setBranches] = useState<BranchResponse[]>([])
  const [pickedBranch, setPickedBranch] = useState<number | null>(() => {
    try {
      const v = readMigratedStorage(localStorage, BRANCH_KEY, LEGACY_BRANCH_KEY)
      return v ? Number(v) : null
    } catch {
      return null
    }
  })

  useEffect(() => onSessionChange(setSession), [])

  const staffId = session?.staff?.id
  useEffect(() => {
    if (!requiresAuth || !staffId) { setAuthLoading(false); return }
    let active = true
    const epoch = getSessionEpoch()
    // Refresh the signed-in account's roles/permissions without ever resurrecting a signed-out session
    get<StaffResponse>('/auth/me')
      .then((staff) => {
        if (active && getSessionEpoch() === epoch && getSession()?.staff?.id === staffId) {
          saveSession(sessionFromAuth(staff, getSession() ?? undefined))
        }
      })
      .catch(() => undefined)
      .finally(() => { if (active) setAuthLoading(false) })
    return () => { active = false }
  }, [requiresAuth, staffId])

  const loadBranches = () => get<BranchResponse[]>('/branches').then(setBranches).catch(() => setBranches([]))
  useEffect(() => {
    if (!requiresAuth || !session) return
    void loadBranches()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.staff?.id, requiresAuth])

  const can = useMemo(() => canFrom(session?.staff?.permissions), [session?.staff?.permissions])
  const chainWide = isChainWide(can)
  const ownBranch = session?.staff?.branchId
  const branchId = chainWide
    ? (pickedBranch != null && branches.some((b) => b.id === pickedBranch) ? pickedBranch : undefined)
    : ownBranch ?? undefined

  const value: AuthState = {
    session,
    authLoading,
    role: session?.staff?.role,
    can,
    chainWide,
    branchId,
    branches,
    reloadBranches: loadBranches,
    setBranchId: (id) => {
      setPickedBranch(id)
      try {
        localStorage.setItem(BRANCH_KEY, id == null ? '' : String(id))
      } catch {
        // remembered for this tab only
      }
    },
    login: async (username, password) => {
      const response = await post<AuthResponse | StaffResponse>('/auth/login', { username, password })
      const nextSession = sessionFromAuth(response)
      if (!nextSession) throw new Error('Máy chủ không trả về thông tin phiên đăng nhập hợp lệ')
      saveSession(nextSession)
    },
    logout: async () => {
      const active = getSession()
      const rt = active?.refreshToken
      const at = active?.accessToken
      // Clear local session & abort every active SSE stream immediately so no in-flight refresh can bounce the user back
      abortAllEventStreams()
      saveSession(null)
      if (rt) {
        try {
          await fetch(apiUrl('/auth/logout'), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(at ? { Authorization: `Bearer ${at}` } : {}),
            },
            credentials: 'include',
            body: JSON.stringify({ refreshToken: rt }),
          })
        } catch {
          // Local session is already cleared; network error during revocation is non-blocking
        }
      }
    },
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth outside AuthProvider')
  return ctx
}

export function useOptionalAuth() {
  return useContext(AuthContext)
}

// Login page of the restaurant's own people; guests use the root of the site
export const STAFF = '/nha-hang'

export const can = {
  owner: (r?: string) => r === 'OWNER' || r === 'ADMIN',
  branchAdmin: (r?: string) => r === 'OWNER' || r === 'ADMIN',
  pos: (r?: string) => r === 'OWNER' || r === 'ADMIN' || r === 'BRANCH_MANAGER' || r === 'MANAGER' || r === 'WAITER' || r === 'CASHIER' || r === 'STAFF',
  kitchen: (r?: string) => r === 'OWNER' || r === 'ADMIN' || r === 'BRANCH_MANAGER' || r === 'MANAGER' || r === 'CHEF' || r === 'KITCHEN' || r === 'BAR',
  stock: (r?: string) => r === 'OWNER' || r === 'ADMIN' || r === 'BRANCH_MANAGER' || r === 'MANAGER' || r === 'WAREHOUSE',
  shifts: () => true,
  manage: (r?: string) => r === 'OWNER' || r === 'ADMIN' || r === 'BRANCH_MANAGER' || r === 'MANAGER',
  cash: (r?: string) => r === 'OWNER' || r === 'ADMIN' || r === 'BRANCH_MANAGER' || r === 'MANAGER' || r === 'CASHIER',
  cancelCooking: (r?: string) => r === 'OWNER' || r === 'ADMIN' || r === 'BRANCH_MANAGER' || r === 'MANAGER',
}

export function homeFor(role?: string): string {
  if (role === 'OWNER' || role === 'ADMIN') return '/admin/overview'
  if (role === 'BRANCH_MANAGER' || role === 'MANAGER') return '/admin/reservations'
  if (role === 'WAITER' || role === 'STAFF') return '/admin/floor'
  if (role === 'CASHIER') return '/admin/billing'
  if (role === 'CHEF' || role === 'KITCHEN' || role === 'BAR') return '/admin/kitchen'
  if (role === 'HOST') return '/admin/reservations'
  if (role === 'ACCOUNTANT') return '/admin/reports'
  return `${STAFF}/chi-nhanh`
}

