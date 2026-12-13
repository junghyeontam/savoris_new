import { Suspense, lazy, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, STAFF, can as roleCan, homeFor, useAuth } from './auth'
import { Shell } from './components/Shell'
import { ToastProvider } from './components/Toast'
import { Home } from './pages/Home'
import { PublicErrorBoundary } from './components/PublicErrorBoundary'
import type { Can } from './lib/access'

const Takeaway = lazy(() => import('./pages/Takeaway').then((m) => ({ default: m.Takeaway })))
const TakeawayTrack = lazy(() => import('./pages/TakeawayTrack').then((m) => ({ default: m.TakeawayTrack })))
const Kitchen = lazy(() => import('./pages/Kitchen').then((m) => ({ default: m.Kitchen })))
const Login = lazy(() => import('./pages/Login').then((m) => ({ default: m.Login })))
const MyShifts = lazy(() => import('./pages/MyShifts').then((m) => ({ default: m.MyShifts })))
const Pos = lazy(() => import('./pages/Pos').then((m) => ({ default: m.Pos })))
const Stock = lazy(() => import('./pages/Stock').then((m) => ({ default: m.Stock })))
const BranchAdmin = lazy(() => import('./pages/BranchAdmin').then((m) => ({ default: m.BranchAdmin })))
const SystemSettings = lazy(() => import('./pages/SystemSettings').then((m) => ({ default: m.SystemSettings })))
const Owner = lazy(() => import('./pages/Owner').then((m) => ({ default: m.Owner })))
const AdminApp = lazy(() => import('./admin/AdminApp').then((m) => ({ default: m.AdminApp })))
const BranchMenu = lazy(() => import('./pages/PublicBranch').then((m) => ({ default: m.BranchMenu })))
const PublicBranch = lazy(() => import('./pages/PublicBranch').then((m) => ({ default: m.PublicBranch })))
const NotFound = lazy(() => import('./pages/NotFound').then((m) => ({ default: m.NotFound })))
const BookingPage = lazy(() => import('./pages/BookingPage').then((m) => ({ default: m.BookingPage })))
const CustomerSupport = lazy(() => import('./pages/CustomerSupport').then((m) => ({ default: m.CustomerSupport })))
const CustomerAccountPage = lazy(() => import('./pages/CustomerAccountPage').then((m) => ({ default: m.CustomerAccountPage })))
const ChangePassword = lazy(() => import('./pages/ChangePassword').then((m) => ({ default: m.ChangePassword })))

function PageFallback() {
  return <div className="ap-auth-loading" aria-busy="true">Đang tải…</div>
}

function Guard({ allow, perm, children }: { allow: (role?: string) => boolean; perm?: (can: Can) => boolean; children: ReactNode }) {
  const { role, can } = useAuth()
  const ok = perm ? (perm(can) || allow(role)) : allow(role)
  return ok ? <>{children}</> : <Navigate to={homeFor(role)} replace />
}

function AppRoutes() {
  const { session, role, branchId, can: hasPerm } = useAuth()
  const { pathname } = useLocation()

  // An initial, reset or default password must be replaced before any staff screen (the server enforces it too)
  const staffArea = pathname.startsWith('/admin') || pathname.startsWith('/phuc-vu') || pathname.startsWith(STAFF)
  if (staffArea && session?.staff?.mustChangePassword) {
    return <Suspense fallback={<PageFallback />}><ChangePassword /></Suspense>
  }

  if (pathname.startsWith('/admin')) {
    return <Suspense fallback={<PageFallback />}><AdminApp /></Suspense>
  }
  if (pathname.startsWith('/phuc-vu')) {
    if (!session) return <Navigate to={`${STAFF}/dang-nhap`} replace />
    if (!hasPerm('ORDER_TAKE') && !hasPerm('PAYMENT_TAKE')) return <Navigate to={homeFor(role)} replace />
    return <Suspense fallback={<PageFallback />}><Pos /></Suspense>
  }

  if (!pathname.startsWith(STAFF)) {
    return (
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route path="/" element={<PublicErrorBoundary><Home /></PublicErrorBoundary>} />
          <Route path="/thuc-don" element={<PublicErrorBoundary><BranchMenu /></PublicErrorBoundary>} />
          <Route path="/chi-nhanh/:slug" element={<PublicErrorBoundary><PublicBranch /></PublicErrorBoundary>} />
          <Route path="/chi-nhanh/:slug/thuc-don" element={<PublicErrorBoundary><BranchMenu /></PublicErrorBoundary>} />
          <Route path="/dat-ban" element={<PublicErrorBoundary><BookingPage /></PublicErrorBoundary>} />
          <Route path="/tai-khoan" element={<PublicErrorBoundary><CustomerAccountPage /></PublicErrorBoundary>} />
          <Route path="/ho-tro" element={<PublicErrorBoundary><CustomerSupport /></PublicErrorBoundary>} />
          <Route path="/mang-ve" element={<PublicErrorBoundary><Takeaway /></PublicErrorBoundary>} />
          <Route path="/mang-ve/:branchSlug" element={<PublicErrorBoundary><Takeaway /></PublicErrorBoundary>} />
          <Route path="/don-mang-ve/:token" element={<PublicErrorBoundary><TakeawayTrack /></PublicErrorBoundary>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    )
  }

  if (!session) {
    return pathname === `${STAFF}/dang-nhap`
      ? <Suspense fallback={<PageFallback />}><Login /></Suspense>
      : <Navigate to={`${STAFF}/dang-nhap`} replace />
  }

  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        <Route path={STAFF} element={<Shell />}>
          <Route index element={<Navigate to={homeFor(role)} replace />} />

          {/* ── ADMIN ──────────────────────────────────────────────────── */}
          <Route path="chuoi"
            element={<Guard allow={roleCan.owner} perm={(c) => c('BRANCH_MANAGE')}>
              <Owner />
            </Guard>} />

          {/* ── ADMIN + BRANCH_MANAGER ─────────────────────────────────── */}
          <Route path="chi-nhanh"
            element={<Guard allow={roleCan.branchAdmin} perm={(c) => c('BRANCH_MANAGE') || c('STAFF_MANAGE')}>
              <BranchAdmin />
            </Guard>} />

          {/* ── BRANCH_MANAGER ops ─────────────────────────────────────── */}
          <Route path="kho"
            element={<Guard allow={roleCan.stock} perm={(c) => c('STOCK_MANAGE')}>{branchId ? <Stock key={branchId} /> : null}</Guard>} />
          <Route path="ban-hang"
            element={<Guard allow={roleCan.pos} perm={(c) => c('ORDER_TAKE') || c('PAYMENT_TAKE')}>{branchId ? <Pos key={branchId} /> : null}</Guard>} />
          <Route path="bep"
            element={<Guard allow={roleCan.kitchen} perm={(c) => c('KITCHEN_VIEW') || c('KITCHEN_WORK')}>{branchId ? <Kitchen key={branchId} /> : null}</Guard>} />
          {/* Support moved to the permission-based portal (SUPPORT_HANDLE) */}
          <Route path="ho-tro" element={<Navigate to="/admin/support" replace />} />
          <Route path="ca-cua-toi"
            element={<Guard allow={roleCan.shifts}><MyShifts /></Guard>} />

          {/* ── ADMIN: system settings ──────────────────────────────────── */}
          <Route path="cai-dat"
            element={<Guard allow={roleCan.owner} perm={(c) => c('PAYMENT_SETTINGS') && c('CHAIN_SCOPE')}><SystemSettings /></Guard>} />

          {/* backward-compat redirect: /quan-ly → /chi-nhanh */}
          <Route path="quan-ly" element={<Navigate to={`${STAFF}/chi-nhanh`} replace />} />

          <Route path="*" element={<Navigate to={homeFor(role)} replace />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <AppRoutes />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
