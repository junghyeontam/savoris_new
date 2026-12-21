import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, Banknote, CalendarDays, CheckCircle2, ChevronRight, ClipboardList, TrendingDown, TrendingUp } from 'lucide-react'
import { ApiError, get } from '../api/client'
import type { OverviewResponse } from '../api/admin-types'
import { useAuth } from '../auth'
import { ErrorNotice } from '../components/Feedback'
import { BRANCH_STATUS_LABEL, isOwner, portalPath } from '../lib/access'
import { PageHeading, clock, useLiveBranch, useLiveChainOrders, vnd } from './shared'

const KITCHEN_LABEL: Record<string, string> = { NORMAL: 'Bình thường', BUSY: 'Tải cao', OVERLOADED: 'Quá tải' }

export function OverviewPage() {
  const { branchId, chainWide, can, branches, role } = useAuth()
  const navigate = useNavigate()
  const owner = isOwner(can)
  const [data, setData] = useState<OverviewResponse | null>(null)
  const [error, setError] = useState('')
  const reqIdRef = useRef(0)

  const load = useCallback(async () => {
    const reqId = ++reqIdRef.current
    try {
      const res = await get<OverviewResponse>(`/dashboard/overview${branchId ? `?branchId=${branchId}` : ''}`)
      if (reqId !== reqIdRef.current) return
      setData(res)
      setError('')
    } catch (e) {
      if (reqId !== reqIdRef.current) return
      setError(e instanceof ApiError ? e.message : 'Không tải được tổng quan')
    }
  }, [branchId])
  useEffect(() => {
    void load()
    const timer = setInterval(() => { void load() }, 30000)
    return () => clearInterval(timer)
  }, [load])
  useLiveBranch(chainWide ? undefined : branchId, () => { void load() })
  useLiveChainOrders(chainWide, () => { void load() })

  const scopeName = branchId ? branches.find((b) => b.id === branchId)?.name ?? 'Chi nhánh' : 'Toàn chuỗi'
  const change = data && data.revenueYesterday > 0 ? Math.round(((data.revenueToday - data.revenueYesterday) / data.revenueYesterday) * 100) : null
  const completedToday = data ? data.branches.reduce((sum, b) => sum + b.completedToday, 0) : 0
  const tablesInUse = data ? data.branches.reduce((sum, b) => sum + b.tablesInUse, 0) : 0
  const tablesTotal = data ? data.branches.reduce((sum, b) => sum + b.tablesTotal, 0) : 0
  const openBranch = (id: number) => navigate(owner ? `/admin/branches/${id}` : portalPath('/floor', role))

  return <div className="ap-page ap-overview">
    <PageHeading
      kicker={`SAVORIS · ${chainWide ? 'CHUỖI NHÀ HÀNG' : 'CHI NHÁNH'}`}
      title="Tổng quan vận hành"
      subtitle={<>{scopeName} · cập nhật lúc {data ? clock(data.generatedAt) : '…'} · doanh thu đã gồm VAT</>}
    />

    {error && <ErrorNotice message={error} onRetry={() => void load()} />}
    {!data && !error && <div className="ap-empty">Đang tải dữ liệu tổng quan…</div>}
    {data && <>
      <div className="ap-stat-grid">
        <div className="ap-stat-card tone-blue">
          <div className="ap-stat-top">
            <span className="ap-stat-icon"><Banknote size={16} strokeWidth={1.65} aria-hidden="true" /></span>
            <span className="ap-stat-title">Doanh thu hôm nay</span>
          </div>
          <strong>{vnd(data.revenueToday)}</strong>
          <small className={change == null ? '' : change >= 0 ? 'ad-up' : 'ad-down'}>
            {change == null ? `Hôm qua: ${vnd(data.revenueYesterday)}` : <>{change >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />} {change >= 0 ? '+' : ''}{change}% so với hôm qua ({vnd(data.revenueYesterday)})</>}
          </small>
        </div>

        <div className="ap-stat-card tone-purple">
          <div className="ap-stat-top">
            <span className="ap-stat-icon"><ClipboardList size={16} strokeWidth={1.65} aria-hidden="true" /></span>
            <span className="ap-stat-title">Đơn đang mở</span>
          </div>
          <strong>{data.openOrders}</strong>
          <small>Đang phục vụ hoặc chờ thanh toán</small>
        </div>

        <div className="ap-stat-card tone-emerald">
          <div className="ap-stat-top">
            <span className="ap-stat-icon"><CalendarDays size={16} strokeWidth={1.65} aria-hidden="true" /></span>
            <span className="ap-stat-title">Đặt bàn hôm nay</span>
          </div>
          <strong>{data.reservationsToday}</strong>
          <small>Không tính đã hủy, không đến</small>
        </div>

        <div className="ap-stat-card">
          <div className="ap-stat-top">
            <span className="ap-stat-icon"><CheckCircle2 size={16} strokeWidth={1.65} aria-hidden="true" /></span>
            <span className="ap-stat-title">Hoàn thành hôm nay</span>
          </div>
          <strong>{completedToday}</strong>
          <small>Bàn đang phục vụ: {tablesInUse}/{tablesTotal}</small>
        </div>
      </div>

      {data.alerts.length > 0 && (
        <section className="ad-panel" aria-label="Cảnh báo vận hành cần chú ý" style={{ marginBottom: 16 }}>
          <div className="ad-panel-head" style={{ marginBottom: 10 }}>
            <h2 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
              <AlertTriangle size={17} color="#D97706" aria-hidden="true" />
              Cảnh báo vận hành ({data.alerts.length})
            </h2>
          </div>
          <ul className="ad-list">
            {data.alerts.map((a, idx) => (
              <li
                key={`${a.type}-${a.branchId ?? 'chain'}-${idx}`}
                style={{
                  borderLeft: `3px solid ${a.severity === 'critical' ? '#DC2626' : '#D97706'}`,
                  paddingLeft: 10,
                }}
              >
                <span>
                  <span className={`ap-status ${a.severity === 'critical' ? 'pending' : ''}`} style={{ marginRight: 8 }}>
                    {a.severity === 'critical' ? 'Khẩn' : 'Lưu ý'}
                  </span>
                  {a.branchName ? <strong>{a.branchName}: </strong> : null}
                  {a.message}
                </span>
                {a.branchId != null && (
                  <button type="button" className="ap-text-button" onClick={() => openBranch(a.branchId!)}>
                    Xem chi nhánh
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="ap-branch-overview" aria-labelledby="ov-branches">
        <div className="ap-branch-overview-head">
          <div>
            <h2 id="ov-branches">Tình hình chi nhánh</h2>
            <p>Số liệu trực tiếp hôm nay · bấm vào từng dòng để xem chi tiết bàn, bếp và hóa đơn</p>
          </div>
          <span>{data.branches.length} chi nhánh</span>
        </div>
        <div className="ap-table-wrap">
          <table className="ap-table ad-clickable">
            <thead>
              <tr>
                <th>Chi nhánh</th>
                <th>Doanh thu</th>
                <th>Đơn mở</th>
                <th>Hoàn thành</th>
                <th>Bàn dùng/tổng</th>
                <th>Đặt bàn</th>
                <th>Tải bếp</th>
                <th>Chờ duyệt</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.branches.map((b) => <tr key={b.branchId} tabIndex={0} onClick={() => openBranch(b.branchId)} onKeyDown={(e) => { if (e.key === 'Enter') openBranch(b.branchId) }}>
                <td><strong>{b.name}</strong><small>{b.code}{b.status !== 'ACTIVE' ? ` · ${BRANCH_STATUS_LABEL[b.status]}` : ''}</small></td>
                <td>{vnd(b.revenueToday)}</td>
                <td>{b.openOrders}</td>
                <td>{b.completedToday}</td>
                <td>{b.tablesInUse}/{b.tablesTotal}</td>
                <td>{b.reservationsToday}</td>
                <td><div className={`ad-load is-${b.kitchenStatus.toLowerCase()}`} role="meter" aria-label={`Tải bếp ${b.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={b.kitchenLoadPercent}>
                  <i><b style={{ width: `${Math.min(100, Math.max(0, b.kitchenLoadPercent))}%` }} /></i>
                  <span>{b.kitchenLoadPercent}% · {KITCHEN_LABEL[b.kitchenStatus]}</span>
                </div></td>
                <td>{(() => {
                  const refunds = b.refundRequests ?? 0
                  const parts = [
                    b.voidRequests ? `${b.voidRequests} hủy món` : '',
                    b.discountRequests ? `${b.discountRequests} giảm giá` : '',
                    refunds ? `${refunds} hoàn tiền` : '',
                  ].filter(Boolean)
                  return parts.length > 0
                    ? <span className="ap-status pending">{parts.join(' · ')}</span>
                    : <span className="ad-muted">—</span>
                })()}</td>
                <td className="ad-row-go"><ChevronRight size={16} aria-hidden="true" /></td>
              </tr>)}
              {data.branches.length === 0 && <tr><td colSpan={9} className="ap-branch-empty">Chưa có chi nhánh trong phạm vi đang chọn.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>}
  </div>
}
