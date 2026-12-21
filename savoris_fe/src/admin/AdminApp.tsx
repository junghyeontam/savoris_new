import { Suspense, lazy, type ReactNode } from 'react'
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { Award, BarChart3, Building2, CalendarClock, CalendarDays, ChefHat, Headset, History, LayoutDashboard, LogOut, Package, ReceiptText, Settings, ShieldAlert, ShoppingBag, Soup, Star, Store, Tag, UserCheck, Users, Utensils } from 'lucide-react'
import { STAFF, useAuth } from '../auth'
import { MENU, ROLE_NAME, homePath, portalPath, roleBase, type Can } from '../lib/access'
import logo from '../assets/savoris-logo.webp'
import '../pages/admin-portal.css'
import './admin.css'
import { useApprovalWatcher } from './ApprovalWatcher'
import { useReservationWatcher } from './ReservationWatcher'
import { useTakeawayWatcher } from './TakeawayWatcher'

const OverviewPage = lazy(() => import('./OverviewPage').then((m) => ({ default: m.OverviewPage })))
const Pos = lazy(() => import('../pages/Pos').then((m) => ({ default: m.Pos })))
const OrdersAdminPage = lazy(() => import('./OrdersAdminPage').then((m) => ({ default: m.OrdersAdminPage })))
const ReportsPage = lazy(() => import('./ReportsPage').then((m) => ({ default: m.ReportsPage })))
const ReservationsPage = lazy(() => import('../pages/ReservationsPage').then((m) => ({ default: m.ReservationsPage })))
const FloorPage = lazy(() => import('./FloorPage').then((m) => ({ default: m.FloorPage })))
const KitchenScreen = lazy(() => import('./KitchenScreen').then((m) => ({ default: m.KitchenScreen })))
const BillingPage = lazy(() => import('./BillingPage').then((m) => ({ default: m.BillingPage })))
const MenuManagementPage = lazy(() => import('../pages/MenuManagementPage').then((m) => ({ default: m.MenuManagementPage })))
const PromotionsAdminPage = lazy(() => import('./PromotionsAdminPage').then((m) => ({ default: m.PromotionsAdminPage })))
const BranchesPage = lazy(() => import('./BranchesPage').then((m) => ({ default: m.BranchesPage })))
const BranchDetailPage = lazy(() => import('./BranchDetailPage').then((m) => ({ default: m.BranchDetailPage })))
const StaffPage = lazy(() => import('./StaffPage').then((m) => ({ default: m.StaffPage })))
const SupportInbox = lazy(() => import('../pages/SupportInbox').then((m) => ({ default: m.SupportInbox })))
const BranchSchedulePage = lazy(() => import('./BranchSchedulePage').then((m) => ({ default: m.BranchSchedulePage })))
const Stock = lazy(() => import('../pages/Stock').then((m) => ({ default: m.Stock })))
const CustomersAdminPage = lazy(() => import('./CustomersAdminPage').then((m) => ({ default: m.CustomersAdminPage })))
const ReviewsAdminPage = lazy(() => import('./ReviewsAdminPage').then((m) => ({ default: m.ReviewsAdminPage })))
const AuditLogPage = lazy(() => import('./AuditLogPage').then((m) => ({ default: m.AuditLogPage })))
const SettingsAdminPage = lazy(() => import('./SettingsAdminPage').then((m) => ({ default: m.SettingsAdminPage })))
const HrPage = lazy(() => import('./HrPage').then((m) => ({ default: m.HrPage })))

const ICONS: Record<string, typeof Users> = {
  overview: LayoutDashboard, pos: Store, orders: ShoppingBag, reservations: CalendarDays, floor: Utensils, kitchen: ChefHat, billing: ReceiptText,
  stock: Package, hr: UserCheck, reports: BarChart3, menu: Soup, promotions: Tag, reviews: Star,
  customers: Award, branches: Building2, staff: Users, support: Headset, schedule: CalendarClock,
  audit: History, settings: Settings,
}

// The branch a ticket without one is taken for: the branch the account works in (or the one picked in the header)
function SupportPage() {
  const { branchId } = useAuth()
  return <SupportInbox claimBranchId={branchId ?? null} />
}

function StockAdminPage() {
  const { branchId } = useAuth()
  return <div className="ap-page"><Stock key={branchId ?? 'chain'} /></div>
}

// Sub-paths where the owner and branch manager pick/display the branch scope in the header
const SCOPED_SUBPATHS = ['/overview', '/orders', '/reports', '/reservations', '/billing', '/branch-schedule', '/stock', '/hr', '/customers', '/audit']

function stripPortalPrefix(pathname: string): string {
  for (const prefix of ['/admin', '/quanly', '/thungan', '/bep']) {
    if (pathname === prefix) return ''
    if (pathname.startsWith(`${prefix}/`)) return pathname.slice(prefix.length)
  }
  return pathname
}

function SignedIn() {
  const { session, authLoading, role } = useAuth()
  const { pathname, search } = useLocation()
  if (authLoading) return <div className="ap-auth-loading" aria-busy="true">Đang xác thực…</div>
  if (!session) return <Navigate to={`${STAFF}/dang-nhap`} replace />
  const base = roleBase(role)
  if (pathname !== base && !pathname.startsWith(`${base}/`)) {
    const sub = stripPortalPrefix(pathname)
    return <Navigate to={`${base}${sub}${search}`} replace />
  }
  return <Outlet />
}

function Allowed({ when, children }: { when: (can: Can) => boolean; children: ReactNode }) {
  const { can } = useAuth()
  return when(can) ? <>{children}</> : <NoAccess />
}

function NoAccess() {
  return <section className="ap-empty ad-no-access"><ShieldAlert size={34} /><h1>Không có quyền truy cập</h1><p>Tài khoản của bạn không được cấp quyền cho trang này.</p></section>
}

function ScopeSelector() {
  const { chainWide, branchId, branches, setBranchId, session } = useAuth()
  if (!chainWide) {
    const own = branches.find((b) => b.id === session?.staff.branchId)
    return <b className="ad-scope-fixed">{own ? `${own.code} · ${own.name}` : session?.staff.branchName ?? ''}</b>
  }
  return <label className="ad-scope">
    <span>Phạm vi</span>
    <select aria-label="Phạm vi dữ liệu" value={branchId ?? ''} onChange={(e) => setBranchId(e.target.value ? Number(e.target.value) : null)}>
      <option value="">Toàn chuỗi</option>
      {branches.map((b) => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}
    </select>
  </label>
}

function AdminLayout() {
  const { session, role, can, logout } = useAuth()
  const { pathname } = useLocation()
  const pending = useApprovalWatcher()
  const pendingTakeaway = useTakeawayWatcher()
  const pendingReservations = useReservationWatcher()
  const base = roleBase(role)
  const subPath = stripPortalPrefix(pathname)
  const entries = MENU.filter((m) => m.show(can))
  const current = MENU.find((m) => subPath.startsWith(stripPortalPrefix(m.to)))
  const groupNames = Array.from(new Set(entries.map((e) => e.group)))
  const groups = groupNames.map((g) => ({ g, items: entries.filter((e) => e.group === g) }))
  const scoped = SCOPED_SUBPATHS.some((p) => subPath.startsWith(p))
  return <div className="ap-layout">
    <aside className="ap-sidebar">
      <Link className="ap-brand" to={base}><img src={logo} alt="Savoris" /><span>SAVORIS<small>QUẢN TRỊ HỆ THỐNG</small></span></Link>
      <div className="ap-side-scroll">
        {groups.map(({ g, items }) => <div key={g} className="ad-nav-group">
          <div className="ap-side-caption">{g.toLocaleUpperCase('vi')}</div>
          <nav aria-label={g}>{items.map(({ to, label, icon }) => {
            const Icon = ICONS[icon]
            const target = portalPath(to, role)
            return <NavLink key={target} to={target} className={({ isActive }) => `ap-nav${isActive ? ' is-active' : ''}`}>
              <Icon size={17} /><span>{label}</span>
              {to === '/admin/orders' && pendingTakeaway > 0 && <b className="ad-badge" aria-label={`${pendingTakeaway} đơn mang về chờ tiếp nhận`}>{pendingTakeaway}</b>}
              {to === '/admin/reservations' && pendingReservations > 0 && <b className="ad-badge" aria-label={`${pendingReservations} lịch đặt bàn chờ xác nhận`}>{pendingReservations}</b>}
              {to === '/admin/billing' && pending > 0 && <b className="ad-badge" aria-label={`${pending} yêu cầu chờ duyệt`}>{pending}</b>}
            </NavLink>
          })}</nav>
        </div>)}
      </div>
      <div className="ap-side-user"><div className="ap-avatar">{session?.staff.fullName?.slice(0, 1) ?? 'S'}</div><div className="ap-user-copy"><strong>{session?.staff.fullName}</strong><span>{ROLE_NAME[session?.staff.role ?? ''] ?? session?.staff.role}</span></div><button aria-label="Đăng xuất" title="Đăng xuất" onClick={() => void logout()}><LogOut size={17} /></button></div>
    </aside>
    <main className="ap-content">
      <header className="ap-top">
        <div className="ap-breadcrumb">
          <span>Savoris</span>
          {current && <><i>/</i><span>{current.group}</span><i>/</i><b>{current.label}</b></>}
        </div>
        {scoped && <ScopeSelector />}
      </header>
      <Suspense fallback={<div className="ap-auth-loading" aria-busy="true">Đang tải…</div>}>
        <Outlet />
      </Suspense>
    </main>
  </div>
}

function Home() {
  const { can, role } = useAuth()
  return <Navigate to={homePath(can, role)} replace />
}

const show = (path: string) => (can: Can) => MENU.find((m) => m.to === path)!.show(can)

function PortalRoutes({ base }: { base: string }) {
  return (
    <Route path={base} element={<AdminLayout />}>
      <Route index element={<Home />} />
      <Route path="overview" element={<Allowed when={show('/admin/overview')}><OverviewPage /></Allowed>} />
      <Route path="pos" element={<Allowed when={show('/admin/pos')}><Pos /></Allowed>} />
      <Route path="orders" element={<Allowed when={show('/admin/orders')}><OrdersAdminPage /></Allowed>} />
      <Route path="reports" element={<Allowed when={show('/admin/reports')}><ReportsPage /></Allowed>} />
      <Route path="reservations" element={<Allowed when={show('/admin/reservations')}><ReservationsPage /></Allowed>} />
      <Route path="floor" element={<Allowed when={show('/admin/floor')}><FloorPage /></Allowed>} />
      <Route path="kitchen" element={<Allowed when={show('/admin/kitchen')}><KitchenScreen /></Allowed>} />
      <Route path="billing" element={<Allowed when={show('/admin/billing')}><BillingPage /></Allowed>} />
      {/* "QR & thanh toán" became "Thanh toán" */}
      <Route path="payments" element={<Navigate to={`${base}/billing`} replace />} />
      <Route path="stock" element={<Allowed when={show('/admin/stock')}><StockAdminPage /></Allowed>} />
      <Route path="hr" element={<Allowed when={show('/admin/hr')}><HrPage /></Allowed>} />
      <Route path="menu" element={<Allowed when={show('/admin/menu')}><MenuManagementPage /></Allowed>} />
      <Route path="promotions" element={<Allowed when={show('/admin/promotions')}><PromotionsAdminPage /></Allowed>} />
      <Route path="reviews" element={<Allowed when={show('/admin/reviews')}><ReviewsAdminPage /></Allowed>} />
      <Route path="customers" element={<Allowed when={show('/admin/customers')}><CustomersAdminPage /></Allowed>} />
      <Route path="branches" element={<Allowed when={show('/admin/branches')}><BranchesPage /></Allowed>} />
      <Route path="branches/:branchId/*" element={<Allowed when={show('/admin/branches')}><BranchDetailPage /></Allowed>} />
      <Route path="branch" element={<Navigate to={`${base}/branches`} replace />} />
      <Route path="staff" element={<Allowed when={show('/admin/staff')}><StaffPage /></Allowed>} />
      <Route path="branch-schedule" element={<Allowed when={show('/admin/branch-schedule')}><BranchSchedulePage /></Allowed>} />
      <Route path="support" element={<Allowed when={show('/admin/support')}><SupportPage /></Allowed>} />
      <Route path="audit" element={<Allowed when={show('/admin/audit')}><AuditLogPage /></Allowed>} />
      <Route path="settings" element={<Allowed when={show('/admin/settings')}><SettingsAdminPage /></Allowed>} />
      <Route path="users" element={<Navigate to={`${base}/staff`} replace />} />
      <Route path="users.html" element={<Navigate to={`${base}/staff`} replace />} />
      <Route path="*" element={<NoAccess />} />
    </Route>
  )
}

export function AdminApp() {
  return <Suspense fallback={<div className="ap-auth-loading" aria-busy="true">Đang tải…</div>}><Routes>
    <Route path="/admin/login" element={<Navigate to={`${STAFF}/dang-nhap`} replace />} />
    <Route path="/admin/dang-nhap" element={<Navigate to={`${STAFF}/dang-nhap`} replace />} />
    <Route path="/quanly/dang-nhap" element={<Navigate to={`${STAFF}/dang-nhap`} replace />} />
    <Route path="/thungan/dang-nhap" element={<Navigate to={`${STAFF}/dang-nhap`} replace />} />
    <Route path="/bep/dang-nhap" element={<Navigate to={`${STAFF}/dang-nhap`} replace />} />
    <Route element={<SignedIn />}>
      {PortalRoutes({ base: '/admin' })}
      {PortalRoutes({ base: '/quanly' })}
      {PortalRoutes({ base: '/thungan' })}
      {PortalRoutes({ base: '/bep' })}
    </Route>
    <Route path="*" element={<Navigate to={`${STAFF}/dang-nhap`} replace />} />
  </Routes></Suspense>
}
