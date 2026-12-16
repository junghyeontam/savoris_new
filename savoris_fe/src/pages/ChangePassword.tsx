import { Eye, EyeOff, KeyRound, LockKeyhole, LogOut } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { ApiError, put } from '../api/client'
import { useAuth } from '../auth'
import { AuthShell } from '../components/AuthShell'
import { ErrorNotice } from '../components/Feedback'
import { Icon } from '../components/ui/Icon'

/** Mirrors the server rule (PasswordPolicy) for quick feedback; the server decides */
export function passwordProblem(password: string, username?: string): string | null {
  if (password.length < 8) return 'Mật khẩu cần ít nhất 8 ký tự'
  if (!/\p{L}/u.test(password) || !/\d/.test(password)) return 'Mật khẩu cần có cả chữ và số'
  if (username && username.length >= 3 && password.toLowerCase().includes(username.toLowerCase())) return 'Mật khẩu không được chứa tên đăng nhập'
  return null
}

/**
 * Shown instead of every staff screen while the account must replace an initial, reset or default password.
 * The server refuses every other call until then (403 PASSWORD_CHANGE_REQUIRED), so this is the only way on.
 * Changing the password ends every session, so the person signs in again with the new one.
 */
export function ChangePassword() {
  const { session, logout } = useAuth()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const username = session?.staff?.username

  async function submit(e: FormEvent) {
    e.preventDefault()
    const problem = !current ? 'Nhập mật khẩu hiện tại'
      : passwordProblem(next, username)
        ?? (next === current ? 'Mật khẩu mới phải khác mật khẩu hiện tại' : null)
        ?? (next !== confirm ? 'Hai lần nhập mật khẩu mới chưa khớp' : null)
    if (problem) { setError(problem); return }
    setBusy(true); setError(null)
    try {
      await put('/auth/me/password', { currentPassword: current, newPassword: next })
      setDone(true)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không đổi được mật khẩu')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell
      portalSub="Quản trị & Máy trạm vận hành"
      title={done ? 'Đã đổi mật khẩu' : 'Đổi mật khẩu'}
      subtitle={done ? (
        <span role="status">Mọi phiên đăng nhập cũ đã kết thúc. Hãy đăng nhập lại bằng mật khẩu mới.</span>
      ) : (
        <>Tài khoản <b>@{username}</b> đang dùng mật khẩu được cấp sẵn hoặc mật khẩu mặc định. Đặt mật khẩu của riêng bạn để tiếp tục.</>
      )}
      footer={!done ? (
        <button type="button" className="al-forgot" onClick={() => void logout()}>Đăng xuất</button>
      ) : undefined}
    >
      {done ? (
        <button className="al-submit" onClick={() => void logout()}>
          <Icon icon={LogOut} size={18} /> Đăng nhập lại
        </button>
      ) : (
        <>
          {error && <ErrorNotice message={error} />}
          <form onSubmit={submit} className="al-form" noValidate>
            <label className="al-field">
              <span>Mật khẩu hiện tại</span>
              <div className="al-input-wrap">
                <Icon icon={LockKeyhole} className="al-input-icon" />
                <input
                  className="al-input al-input--pw"
                  type={show ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={current}
                  onChange={(e) => setCurrent(e.target.value)}
                  required
                  autoFocus
                />
                <button
                  type="button"
                  className="al-pw-eye"
                  onClick={() => setShow((v) => !v)}
                  aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  aria-pressed={show}
                >
                  <Icon icon={show ? EyeOff : Eye} size={18} />
                </button>
              </div>
            </label>
            <label className="al-field">
              <span>Mật khẩu mới</span>
              <div className="al-input-wrap">
                <Icon icon={KeyRound} className="al-input-icon" />
                <input
                  className="al-input"
                  type={show ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={next}
                  onChange={(e) => setNext(e.target.value)}
                  required
                  maxLength={72}
                />
              </div>
            </label>
            <label className="al-field">
              <span>Nhập lại mật khẩu mới</span>
              <div className="al-input-wrap">
                <Icon icon={KeyRound} className="al-input-icon" />
                <input
                  className="al-input"
                  type={show ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  required
                  maxLength={72}
                />
              </div>
            </label>
            <p className="al-form-hint">Ít nhất 8 ký tự, có cả chữ và số, không chứa tên đăng nhập.</p>
            <button className="al-submit" disabled={busy} aria-busy={busy}>
              {busy ? <span className="spinner" aria-hidden="true" /> : <Icon icon={KeyRound} size={18} />}
              {busy ? 'Đang lưu…' : 'Đổi mật khẩu'}
            </button>
          </form>
        </>
      )}
    </AuthShell>
  )
}
