import type { ReactNode } from 'react'
import { IdCard, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import logo from '../assets/savoris-logo.webp'
import { STAFF } from '../auth'

interface AuthShellProps {
  portalSub: string
  activePortal?: 'staff' | 'employee'
  title: string
  subtitle?: ReactNode
  children: ReactNode
  footer?: ReactNode
}

export function AuthShell({ portalSub, activePortal, title, subtitle, children, footer }: AuthShellProps) {
  return (
    <div className="al">
      <div className="al-overlay" aria-hidden="true" />
      <main className="al-center">
        <div className="al-form-wrap">
          <div className="al-brand">
            <img src={logo} alt="" aria-hidden="true" className="al-brand-logo" />
            <span className="al-brand-name">SAVORIS</span>
            <span className="al-brand-sub">{portalSub}</span>
          </div>

          {activePortal && (
            <nav className="al-portal-switch" aria-label="Chọn cổng đăng nhập">
              <Link
                to={`${STAFF}/dang-nhap`}
                className={`al-portal-tab ${activePortal === 'staff' ? 'is-active' : ''}`}
                aria-current={activePortal === 'staff' ? 'page' : undefined}
              >
                <ShieldCheck size={15} /> Quản trị &amp; POS
              </Link>
              <Link
                to="/nhan-vien"
                className={`al-portal-tab ${activePortal === 'employee' ? 'is-active' : ''}`}
                aria-current={activePortal === 'employee' ? 'page' : undefined}
              >
                <IdCard size={15} /> Cổng nhân viên
              </Link>
            </nav>
          )}

          <h1 className="al-form-title">{title}</h1>
          {subtitle && <p className="al-form-sub">{subtitle}</p>}

          {children}

          {footer && <div className="al-foot">{footer}</div>}
        </div>
      </main>
    </div>
  )
}
