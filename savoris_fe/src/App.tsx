import { Suspense, lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, STAFF, homeFor, useAuth } from './auth'
import { portalPath } from './lib/access'
import { ToastProvider } from './components/Toast'
import { Home } from './pages/Home'
import { PublicErrorBoundary } from './components/PublicErrorBoundary'

const Takeaway = lazy(() => import('./pages/Takeaway').then((m) => ({ default: m.Takeaway })))
const TakeawayTrack = lazy(() => import('./pages/TakeawayTrack').then((m) => ({ default: m.TakeawayTrack })))
const Login = lazy(() => import('./pages/Login').then((m) => ({ default: m.Login })))
const AdminApp = lazy(() => import('./admin/AdminApp').then((m) => ({ default: m.AdminApp })))
const BranchMenu = lazy(() => import('./pages/PublicBranch').then((m) => ({ default: m.BranchMenu })))
const PublicBranch = lazy(() => import('./pages/PublicBranch').then((m) => ({ default: m.PublicBranch })))
const NotFound = lazy(() => import('./pages/NotFound').then((m) => ({ default: m.NotFound })))
const BookingPage = lazy(() => import('./pages/BookingPage').then((m) => ({ default: m.BookingPage })))
const CustomerSupport = lazy(() => import('./pages/CustomerSupport').then((m) => ({ default: m.CustomerSupport })))
const CustomerAccountPage = lazy(() => import('./pages/CustomerAccountPage').then((m) => ({ default: m.CustomerAccountPage })))
const ChangePassword = lazy(() => import('./pages/ChangePassword').then((m) => ({ default: m.ChangePassword })))
const EmployeePortalPage = lazy(() => import('./pages/EmployeePortalPage').then((m) => ({ default: m.EmployeePortalPage })))

function PageFallback() {
  return <div className="ap-auth-loading" aria-busy="true">Đang tải…</div>
}

function AppRoutes() {
  const { session, role } = useAuth()
  const { pathname, search } = useLocation()

  // An initial, reset or default password must be replaced before any staff screen (the server enforces it too)
  const portalPrefixes = ['/admin', '/quanly', '/quan-ly', '/thungan', '/thu-ngan', '/bep', '/phuc-vu', STAFF]
  const staffArea = portalPrefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  if (staffArea && session?.staff?.mustChangePassword) {
    return <Suspense fallback={<PageFallback />}><ChangePassword /></Suspense>
  }

  if (pathname === '/quan-ly' || pathname.startsWith('/quan-ly/')) {
    const rest = pathname.slice('/quan-ly'.length)
    return <Navigate to={`/quanly${rest}${search}`} replace />
  }
  if (pathname === '/thu-ngan' || pathname.startsWith('/thu-ngan/')) {
    const rest = pathname.slice('/thu-ngan'.length)
    return <Navigate to={`/thungan${rest}${search}`} replace />
  }
  if (
    pathname === '/admin' || pathname.startsWith('/admin/')
    || pathname === '/quanly' || pathname.startsWith('/quanly/')
    || pathname === '/thungan' || pathname.startsWith('/thungan/')
    || pathname === '/bep' || pathname.startsWith('/bep/')
  ) {
    return <Suspense fallback={<PageFallback />}><AdminApp /></Suspense>
  }
  if (pathname === '/phuc-vu' || pathname.startsWith('/phuc-vu/')) {
    return <Navigate to={session ? homeFor(role) : `${STAFF}/dang-nhap`} replace />
  }

  if (!pathname.startsWith(STAFF)) {
    return (
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route path="/" element={<PublicErrorBoundary><Home /></PublicErrorBoundary>} />
          <Route path="/chi-nhanh/:slug" element={<PublicErrorBoundary><PublicBranch /></PublicErrorBoundary>} />
          <Route path="/chi-nhanh/:slug/thuc-don" element={<PublicErrorBoundary><BranchMenu /></PublicErrorBoundary>} />
          <Route path="/dat-ban" element={<PublicErrorBoundary><BookingPage /></PublicErrorBoundary>} />
          <Route path="/tai-khoan" element={<PublicErrorBoundary><CustomerAccountPage /></PublicErrorBoundary>} />
          <Route path="/nhan-vien" element={<PublicErrorBoundary><EmployeePortalPage /></PublicErrorBoundary>} />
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
    <Routes>
      <Route path={STAFF}>
        <Route index element={<Navigate to={homeFor(role)} replace />} />
        <Route path="dang-nhap" element={<Navigate to={homeFor(role)} replace />} />
        {/* Redirect legacy /nha-hang/* routes to current role's canonical prefix */}
        <Route path="chuoi" element={<Navigate to={portalPath('/overview', role)} replace />} />
        <Route path="chi-nhanh" element={<Navigate to={portalPath('/overview', role)} replace />} />
        <Route path="quan-ly" element={<Navigate to={portalPath('/overview', role)} replace />} />
        <Route path="kho" element={<Navigate to={portalPath('/stock', role)} replace />} />
        <Route path="ban-hang" element={<Navigate to={portalPath('/pos', role)} replace />} />
        <Route path="bep" element={<Navigate to={portalPath('/kitchen', role)} replace />} />
        <Route path="ho-tro" element={<Navigate to={portalPath('/support', role)} replace />} />
        <Route path="cai-dat" element={<Navigate to={portalPath('/settings', role)} replace />} />
        <Route path="*" element={<Navigate to={homeFor(role)} replace />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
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
