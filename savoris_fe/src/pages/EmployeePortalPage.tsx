import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ArrowLeft, Calendar, Eye, EyeOff, IdCard, KeyRound, Lock, LockKeyhole, LogIn, LogOut, RefreshCw, ShieldCheck, Unlock, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ApiError } from '../api/client'
import {
  changeEmployeePassword,
  employeeLogin,
  employeeLogout,
  fetchEmployeeMe,
  fetchEmployeeTimesheet,
  getEmployeeSession,
  onEmployeeSessionChange,
  type EmployeePortalTimesheet,
  type EmployeeSession,
} from '../api/employee-client'
import { ATTENDANCE_STATUS_LABEL, EMPLOYEE_STATUS_LABEL } from '../api/hr-types'
import logo from '../assets/savoris-logo.webp'
import { AuthShell } from '../components/AuthShell'
import { ErrorNotice } from '../components/Feedback'
import { useToast } from '../components/Toast'
import { Icon } from '../components/ui/Icon'
import { applySeo } from '../lib/seo'
import { dayTime, todayIso, vnd } from '../admin/shared'
import { passwordProblem } from './ChangePassword'
import './employee-portal.css'

const currentMonthIso = () => todayIso().slice(0, 7)

function formatDateVi(iso?: string | null) {
  if (!iso) return '—'
  const parts = iso.split('-')
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : iso
}

function num(v?: number | null) {
  if (v == null) return '0'
  return Number.isInteger(v) ? String(v) : Number(v.toFixed(2)).toString()
}

const STATUS_BADGE_CLASS: Record<string, string> = {
  PRESENT: 'is-present',
  LATE: 'is-late',
  HALF_DAY: 'is-half',
  ABSENT_EXCUSED: 'is-excused',
  ABSENT_UNEXCUSED: 'is-unexcused',
}

export function EmployeePortalPage() {
  const toast = useToast()
  const [session, setSession] = useState<EmployeeSession | null>(getEmployeeSession)
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [showFirstPw, setShowFirstPw] = useState(false)
  const [showForgotHelp, setShowForgotHelp] = useState(false)
  const [loginBusy, setLoginBusy] = useState(false)
  const [loginError, setLoginError] = useState('')

  const [yearMonth, setYearMonth] = useState(currentMonthIso)
  const [timesheet, setTimesheet] = useState<EmployeePortalTimesheet | null>(null)
  const [loadingTs, setLoadingTs] = useState(false)
  const [tsError, setTsError] = useState('')

  // Password change (forced or optional modal)
  const [pwModalOpen, setPwModalOpen] = useState(false)
  const [curPass, setCurPass] = useState('')
  const [newPass, setNewPass] = useState('')
  const [confirmPass, setConfirmPass] = useState('')
  const [pwBusy, setPwBusy] = useState(false)
  const [pwError, setPwError] = useState('')

  useEffect(() => onEmployeeSessionChange(setSession), [])

  useEffect(() => {
    applySeo({
      title: 'Cổng Nhân viên — Bảng công & Lương tháng | Savoris',
      description: 'Nhân viên đăng nhập tra cứu chi tiết chấm công từng ngày và ước tính thu nhập tháng.',
    })
  }, [])

  const loadTimesheet = useCallback(async () => {
    if (!session || session.employee.mustChangePassword) return
    setLoadingTs(true)
    try {
      const data = await fetchEmployeeTimesheet(yearMonth)
      setTimesheet(data)
      setTsError('')
    } catch (e) {
      setTsError(e instanceof ApiError ? e.message : 'Không tải được bảng công')
    } finally {
      setLoadingTs(false)
    }
  }, [session, yearMonth])

  useEffect(() => {
    if (!session) return
    void fetchEmployeeMe().catch(() => {})
  }, [session?.accessToken]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void loadTimesheet()
  }, [loadTimesheet])

  async function handleLogin(e: FormEvent) {
    e.preventDefault()
    if (!identifier.trim() || !password) {
      setLoginError('Vui lòng nhập mã nhân viên (hoặc SĐT) và mật khẩu')
      return
    }
    setLoginBusy(true)
    setLoginError('')
    try {
      await employeeLogin(identifier.trim(), password)
      setPassword('')
    } catch (err) {
      setLoginError(err instanceof ApiError ? err.message : 'Không đăng nhập được')
    } finally {
      setLoginBusy(false)
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault()
    const empCode = session?.employee.code
    const prob = passwordProblem(newPass, empCode)
    if (prob) {
      setPwError(prob)
      return
    }
    if (newPass !== confirmPass) {
      setPwError('Mật khẩu xác nhận không khớp')
      return
    }
    setPwBusy(true)
    setPwError('')
    try {
      await changeEmployeePassword(curPass, newPass)
      toast('Đã đổi mật khẩu thành công')
      setCurPass('')
      setNewPass('')
      setConfirmPass('')
      setPwModalOpen(false)
    } catch (err) {
      setPwError(err instanceof ApiError ? err.message : 'Không đổi được mật khẩu')
    } finally {
      setPwBusy(false)
    }
  }

  if (!session) {
    return (
      <AuthShell
        portalSub="Cổng tra cứu nhân viên"
        activePortal="employee"
        title="Tra cứu bảng công & lương"
        subtitle="Dùng Mã nhân viên hoặc Số điện thoại do Quản lý chi nhánh cấp."
        footer={(
          <>
            <div className="al-foot-row">
              <button
                type="button"
                className="al-foot-link"
                onClick={() => setShowForgotHelp((v) => !v)}
              >
                Quên mật khẩu?
              </button>
              <Link to="/" className="al-foot-link">
                <ArrowLeft size={14} /> Về trang chủ
              </Link>
            </div>
            {showForgotHelp && (
              <div className="al-help-box" role="status">
                Liên hệ Quản lý chi nhánh để đặt lại mật khẩu tra cứu bảng công tại mục Nhân sự &amp; Chấm công.
              </div>
            )}
          </>
        )}
      >
        {loginError && <ErrorNotice message={loginError} />}

        <form className="al-form" onSubmit={handleLogin} noValidate>
          <label className="al-field">
            <span>Mã nhân viên hoặc Số điện thoại</span>
            <div className="al-input-wrap">
              <Icon icon={IdCard} className="al-input-icon" />
              <input
                className="al-input"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Nhập mã nhân viên hoặc số điện thoại"
                autoComplete="username"
                required
                autoFocus
                spellCheck={false}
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
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••"
                autoComplete="current-password"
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
          <button className="al-submit" type="submit" disabled={loginBusy} aria-busy={loginBusy}>
            {loginBusy ? <span className="spinner" aria-hidden="true" /> : <Icon icon={LogIn} size={18} />}
            {loginBusy ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </button>
        </form>
      </AuthShell>
    )
  }

  if (session.employee.mustChangePassword) {
    return (
      <AuthShell
        portalSub="Cổng tra cứu nhân viên"
        title="Đổi mật khẩu lần đầu"
        subtitle={
          <>
            Tài khoản <b>{session.employee.code}</b> ({session.employee.fullName}) đang dùng mật khẩu do quản lý cấp. Vui lòng đổi sang mật khẩu riêng trước khi xem bảng công.
          </>
        }
      >
        {pwError && <ErrorNotice message={pwError} />}

        <form className="al-form" onSubmit={handleChangePassword} noValidate>
          <label className="al-field">
            <span>Mật khẩu hiện tại</span>
            <div className="al-input-wrap">
              <Icon icon={LockKeyhole} className="al-input-icon" />
              <input
                className="al-input al-input--pw"
                type={showFirstPw ? 'text' : 'password'}
                autoComplete="current-password"
                required
                autoFocus
                value={curPass}
                onChange={(e) => setCurPass(e.target.value)}
              />
              <button
                type="button"
                className="al-pw-eye"
                onClick={() => setShowFirstPw((v) => !v)}
                aria-label={showFirstPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                aria-pressed={showFirstPw}
              >
                <Icon icon={showFirstPw ? EyeOff : Eye} size={18} />
              </button>
            </div>
          </label>
          <label className="al-field">
            <span>Mật khẩu mới (tối thiểu 8 ký tự, gồm chữ và số)</span>
            <div className="al-input-wrap">
              <Icon icon={KeyRound} className="al-input-icon" />
              <input
                className="al-input"
                type={showFirstPw ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={newPass}
                onChange={(e) => setNewPass(e.target.value)}
              />
            </div>
          </label>
          <label className="al-field">
            <span>Nhập lại mật khẩu mới</span>
            <div className="al-input-wrap">
              <Icon icon={KeyRound} className="al-input-icon" />
              <input
                className="al-input"
                type={showFirstPw ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={confirmPass}
                onChange={(e) => setConfirmPass(e.target.value)}
              />
            </div>
          </label>
          <button className="al-submit" type="submit" disabled={pwBusy} aria-busy={pwBusy}>
            {pwBusy ? <span className="spinner" aria-hidden="true" /> : <Icon icon={ShieldCheck} size={18} />}
            {pwBusy ? 'Đang lưu…' : 'Lưu mật khẩu & xem bảng công'}
          </button>
          <button type="button" className="al-secondary-btn" onClick={employeeLogout}>
            <Icon icon={LogOut} size={16} /> Đăng xuất
          </button>
        </form>
      </AuthShell>
    )
  }

  const emp = timesheet?.employee ?? session.employee
  const sum = timesheet?.summary

  return (
    <div className="ep-page">
      <div className="ep-shell">
        <header className="ep-header">
          <div className="ep-header-brand">
            <img src={logo} alt="" aria-hidden="true" className="ep-header-logo" />
            <div>
              <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: '0.1em', color: '#64748B' }}>
                SAVORIS · CỔNG NHÂN VIÊN
              </div>
              <h1 style={{ margin: '4px 0 0', fontSize: 22 }}>
                {emp.fullName} <code style={{ fontSize: 14, color: '#475569' }}>({emp.code})</code>
              </h1>
              <div className="ep-profile-meta">
                <span>{emp.branchCode ? `${emp.branchCode} · ${emp.branchName}` : `CN #${emp.branchId}`}</span>
                <span>· {emp.position}</span>
                <span>· {EMPLOYEE_STATUS_LABEL[emp.status]}</span>
                <span>· {vnd(emp.baseRate)}/{emp.payType === 'PER_SHIFT' ? 'ca' : 'giờ'} (OT {num(emp.overtimeMultiplier)}x)</span>
              </div>
            </div>
          </div>
          <div className="ep-header-actions">
            <button type="button" className="ep-btn-secondary" onClick={() => { setPwError(''); setPwModalOpen(true) }}>
              <KeyRound size={15} /> Đổi mật khẩu
            </button>
            <button type="button" className="ep-btn-secondary" onClick={employeeLogout}>
              <LogOut size={15} /> Đăng xuất
            </button>
          </div>
        </header>

        <div className="ep-toolbar">
          <div className="ep-toolbar-left">
            <label className="ep-month-label">
              <Calendar size={16} /> Kỳ công:
              <input
                type="month"
                aria-label="Chọn tháng xem công"
                className="ep-month-input"
                value={yearMonth}
                max={currentMonthIso()}
                onChange={(e) => setYearMonth(e.target.value)}
              />
            </label>
            {timesheet && (
              <span className={`ep-period-badge ${timesheet.periodStatus === 'LOCKED' ? 'is-locked' : 'is-open'}`}>
                {timesheet.periodStatus === 'LOCKED'
                  ? <><Lock size={13} aria-hidden="true" /> Đã chốt {dayTime(timesheet.lockedAt ?? undefined)}</>
                  : <><Unlock size={13} aria-hidden="true" /> Đang mở (tạm tính)</>}
              </span>
            )}
          </div>
          <button type="button" className="ep-btn-secondary" onClick={() => void loadTimesheet()}>
            <RefreshCw size={14} /> Làm mới
          </button>
        </div>

        {tsError && <ErrorNotice message={tsError} onRetry={() => void loadTimesheet()} />}

        {sum && (
          <section className="ep-kpis" aria-label="Tổng hợp công tháng">
            <div className="ep-kpi">
              <span>Ước tính thu nhập tháng {yearMonth}</span>
              <strong>{vnd(sum.totalPayAmount)}</strong>
              <small>Công thường {vnd(sum.regularPayAmount)} · OT {vnd(sum.overtimePayAmount)}</small>
            </div>
            <div className="ep-kpi">
              <span>Tổng công &amp; Giờ làm</span>
              <strong>{num(sum.totalWorkUnits)} công</strong>
              <small>{num(sum.totalWorkedHours)} giờ · {sum.presentCount} ca đủ · {sum.halfDayCount} nửa ca</small>
            </div>
            <div className="ep-kpi">
              <span>Tăng ca (OT)</span>
              <strong>{num(sum.totalOvertimeHours)} giờ</strong>
              <small>Thành tiền OT: {vnd(sum.overtimePayAmount)}</small>
            </div>
            <div className="ep-kpi">
              <span>Chuyên cần &amp; Kỷ luật</span>
              <strong>{sum.lateCount} lần đi muộn</strong>
              <small>Tổng muộn {sum.totalLateMinutes}p · Nghỉ P/KP: {sum.absentExcusedCount}/{sum.absentUnexcusedCount}</small>
            </div>
          </section>
        )}

        <section className="ep-panel">
          <div className="ep-panel-head">
            <h2>Chi tiết chấm công tháng {yearMonth}</h2>
            {timesheet && <span className="ep-panel-count">{timesheet.records.length} ngày công</span>}
          </div>
          <div className="ep-table-wrap">
            <table className="ep-table">
              <thead>
                <tr>
                  <th className="is-left">Ngày</th>
                  <th className="is-left">Ca làm</th>
                  <th className="is-left">Trạng thái</th>
                  <th className="is-center">Công</th>
                  <th className="is-center">Giờ làm</th>
                  <th className="is-center">OT</th>
                  <th className="is-center">Muộn</th>
                  <th className="is-right">Đơn giá áp dụng</th>
                  <th className="is-right">Thành tiền</th>
                  <th className="is-left">Ghi chú</th>
                </tr>
              </thead>
              <tbody>
                {(timesheet?.records ?? []).map((r) => (
                  <tr key={r.id}>
                    <td className="is-left is-nowrap">{formatDateVi(r.workDate)}</td>
                    <td className="is-left is-nowrap">{r.shiftName}</td>
                    <td className="is-left">
                      <span className={`ep-status ${STATUS_BADGE_CLASS[r.status] ?? 'is-excused'}`}>
                        {ATTENDANCE_STATUS_LABEL[r.status]}
                      </span>
                    </td>
                    <td className="is-center is-nowrap">{num(r.workUnits)}</td>
                    <td className="is-center is-nowrap">{num(r.workedHours)}h</td>
                    <td className="is-center is-nowrap">{num(r.overtimeHours)}h</td>
                    <td className="is-center is-nowrap">{r.lateMinutes > 0 ? `${r.lateMinutes}p` : '—'}</td>
                    <td className="is-right">
                      <div className="ep-cell-stack">
                        <span>{vnd(r.rateSnapshot)}/{r.payTypeSnapshot === 'PER_SHIFT' ? 'ca' : 'giờ'}</span>
                        <small>OT {num(r.overtimeMultiplierSnapshot)}x</small>
                      </div>
                    </td>
                    <td className="is-right">
                      <div className="ep-cell-stack">
                        <b>{vnd(r.totalPayAmount)}</b>
                        {r.overtimePayAmount > 0 && (
                          <small>{vnd(r.regularPayAmount)} + OT {vnd(r.overtimePayAmount)}</small>
                        )}
                      </div>
                    </td>
                    <td className="is-left ep-note-cell">{r.note || '—'}</td>
                  </tr>
                ))}
                {!loadingTs && (timesheet?.records.length ?? 0) === 0 && (
                  <tr>
                    <td colSpan={10} className="ep-table-empty">Chưa có dữ liệu chấm công trong tháng {yearMonth}.</td>
                  </tr>
                )}
              </tbody>
              {(timesheet?.records.length ?? 0) > 0 && sum && (
                <tfoot>
                  <tr>
                    <td colSpan={3} className="is-left">Tổng cộng tháng {yearMonth}</td>
                    <td className="is-center is-nowrap">{num(sum.totalWorkUnits)}</td>
                    <td className="is-center is-nowrap">{num(sum.totalWorkedHours)}h</td>
                    <td className="is-center is-nowrap">{num(sum.totalOvertimeHours)}h</td>
                    <td className="is-center is-nowrap">{sum.totalLateMinutes > 0 ? `${sum.totalLateMinutes}p` : '—'}</td>
                    <td className="is-right">—</td>
                    <td className="is-right">
                      <div className="ep-cell-stack">
                        <b>{vnd(sum.totalPayAmount)}</b>
                        {sum.overtimePayAmount > 0 && (
                          <small>{vnd(sum.regularPayAmount)} + OT {vnd(sum.overtimePayAmount)}</small>
                        )}
                      </div>
                    </td>
                    <td className="is-left">—</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>

        {pwModalOpen && (
          <div className="ep-modal-backdrop" role="presentation" onClick={() => setPwModalOpen(false)}>
            <form className="ep-modal" onClick={(e) => e.stopPropagation()} onSubmit={handleChangePassword}>
              <div className="ep-modal-head">
                <h2>Đổi mật khẩu cá nhân</h2>
                <button type="button" className="ep-btn-secondary" aria-label="Đóng" onClick={() => setPwModalOpen(false)}><X size={15} /></button>
              </div>
              {pwError && <ErrorNotice message={pwError} />}
              <div className="ep-form">
                <label className="ep-field">
                  Mật khẩu hiện tại
                  <input type="password" required value={curPass} onChange={(e) => setCurPass(e.target.value)} />
                </label>
                <label className="ep-field">
                  Mật khẩu mới
                  <input type="password" required value={newPass} onChange={(e) => setNewPass(e.target.value)} />
                </label>
                <label className="ep-field">
                  Xác nhận mật khẩu mới
                  <input type="password" required value={confirmPass} onChange={(e) => setConfirmPass(e.target.value)} />
                </label>
                <button className="ep-btn-primary" type="submit" disabled={pwBusy}>
                  {pwBusy ? 'Đang lưu…' : 'Cập nhật mật khẩu'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  )
}
