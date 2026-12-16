import { Suspense, lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, STAFF, homeFor, useAuth } from './auth'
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
    return <Navigate to={session ? '/admin/pos' : `${STAFF}/dang-nhap`} replace />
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
        {/* Redirect legacy /nha-hang/* routes to canonical /admin/* screens */}
        <Route path="chuoi" element={<Navigate to="/admin/overview" replace />} />
        <Route path="chi-nhanh" element={<Navigate to="/admin/overview" replace />} />
        <Route path="quan-ly" element={<Navigate to="/admin/overview" replace />} />
        <Route path="kho" element={<Navigate to="/admin/stock" replace />} />
        <Route path="ban-hang" element={<Navigate to="/admin/pos" replace />} />
        <Route path="bep" element={<Navigate to="/admin/kitchen" replace />} />
        <Route path="ho-tro" element={<Navigate to="/admin/support" replace />} />
        <Route path="cai-dat" element={<Navigate to="/admin/settings" replace />} />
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
