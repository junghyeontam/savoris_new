import { ArrowLeft, Eye, EyeOff, LockKeyhole, LogIn, UserRound } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../api/client'
import { useAuth } from '../auth'
import { AuthShell } from '../components/AuthShell'
import { ErrorNotice } from '../components/Feedback'
import { Icon } from '../components/ui/Icon'

export function Login() {
  const { login } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [showPw, setShowPw] = useState(false)
  const [showForgotHelp, setShowForgotHelp] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!username.trim() || !password) { setError('Nhập tên đăng nhập và mật khẩu'); return }
    setBusy(true); setError(null)
    try { await login(username.trim(), password) }
    catch (err) { setError(err instanceof ApiError ? err.message : 'Không đăng nhập được'); setBusy(false) }
  }

  return (
    <AuthShell
      portalSub="Quản trị & Máy trạm vận hành"
      activePortal="staff"
      title="Đăng nhập hệ thống"
      subtitle="Dành cho Quản trị chuỗi, Quản lý cơ sở, Máy POS và Bếp & Bar."
      footer={(
        <>
          <div className="al-foot-row">
            <button
              type="button"
              className="al-foot-link"
              onClick={() => setShowForgotHelp((visible) => !visible)}
            >
              Quên mật khẩu?
            </button>
            <Link to="/" className="al-foot-link">
              <ArrowLeft size={14} /> Về trang chủ
            </Link>
          </div>
          {showForgotHelp && (
            <div className="al-help-box" role="status">
              Liên hệ Quản trị chuỗi hoặc Quản lý cơ sở để được đặt lại mật khẩu tài khoản trạm.
            </div>
          )}
        </>
      )}
    >
      {error && <ErrorNotice message={error} />}

      <form onSubmit={submit} className="al-form" noValidate>
        <label className="al-field">
          <span>Tên đăng nhập</span>
          <div className="al-input-wrap">
            <Icon icon={UserRound} className="al-input-icon" />
            <input
              className="al-input"
              autoComplete="username"
              placeholder="vd: admin, quanly, thungan, daubep"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoFocus
              spellCheck={false}
              autoCapitalize="none"
            />
          </div>
        </label>
        <label className="al-field">
          <span>Mật khẩu</span>
          <div className="al-input-wrap">
            <Icon icon={LockKeyhole} className="al-input-icon" />
            <input
              className="al-input al-input--pw"
              type={showPw ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button
              type="button"
              className="al-pw-eye"
              onClick={() => setShowPw((v) => !v)}
              aria-label={showPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              aria-pressed={showPw}
            >
              <Icon icon={showPw ? EyeOff : Eye} size={18} />
            </button>
          </div>
        </label>

        <button className="al-submit" disabled={busy} aria-busy={busy}>
          {busy ? <span className="spinner" aria-hidden="true" /> : <Icon icon={LogIn} size={18} />}
          {busy ? 'Đang đăng nhập…' : 'Đăng nhập'}
        </button>
      </form>
    </AuthShell>
  )
}
