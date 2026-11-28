import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, CalendarDays, CheckCircle2, ChevronRight, ClipboardList, TrendingDown, TrendingUp, WalletCards } from 'lucide-react'
import { ApiError, get } from '../api/client'
import type { OverviewResponse } from '../api/admin-types'
import { useAuth } from '../auth'
import { ErrorNotice } from '../components/Feedback'
import { BRANCH_STATUS_LABEL, isOwner } from '../lib/access'
import { PageHeading, clock, useLiveBranch, useLiveChainOrders, vnd } from './shared'

const KITCHEN_LABEL: Record<string, string> = { NORMAL: 'Bình thường', BUSY: 'Tải cao', OVERLOADED: 'Quá tải' }

export function OverviewPage() {
  const { branchId, chainWide, can, branches } = useAuth()
  const navigate = useNavigate()
  const owner = isOwner(can)
  const [data, setData] = useState<OverviewResponse | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      setData(await get<OverviewResponse>(`/dashboard/overview${branchId ? `?branchId=${branchId}` : ''}`))
      setError('')
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Không tải được tổng quan') }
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
  const openBranch = (id: number) => navigate(owner ? `/admin/branches/${id}` : '/admin/floor')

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
            <span className="ap-stat-icon"><WalletCards size={18} aria-hidden="true" /></span>
            <span className="ap-stat-title">Doanh thu hôm nay</span>
          </div>
          <strong>{vnd(data.revenueToday)}</strong>
          <small className={change == null ? '' : change >= 0 ? 'ad-up' : 'ad-down'}>
            {change == null ? `Hôm qua: ${vnd(data.revenueYesterday)}` : <>{change >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />} {change >= 0 ? '+' : ''}{change}% so với hôm qua ({vnd(data.revenueYesterday)})</>}
          </small>
          <div className="ap-stat-bar"><i style={{ width: data.revenueToday > 0 ? '72%' : '18%' }} /></div>
        </div>

        <div className="ap-stat-card tone-purple">
          <div className="ap-stat-top">
            <span className="ap-stat-icon"><ClipboardList size={18} aria-hidden="true" /></span>
            <span className="ap-stat-title">Đơn đang mở</span>
          </div>
          <strong>{data.openOrders}</strong>
          <small>Đang phục vụ hoặc chờ thanh toán</small>
          <div className="ap-stat-bar"><i style={{ width: data.openOrders > 0 ? '58%' : '14%' }} /></div>
        </div>

        <div className="ap-stat-card tone-emerald">
          <div className="ap-stat-top">
            <span className="ap-stat-icon"><CalendarDays size={18} aria-hidden="true" /></span>
            <span className="ap-stat-title">Đặt bàn hôm nay</span>
          </div>
          <strong>{data.reservationsToday}</strong>
          <small>Không tính đã hủy, không đến</small>
          <div className="ap-stat-bar"><i style={{ width: data.reservationsToday > 0 ? '64%' : '14%' }} /></div>
        </div>

        <a className={`ap-stat-card tone-amber${data.attentionCount ? ' ap-stat-card--warn' : ''}`} href="#can-chu-y">
          <div className="ap-stat-top">
            <span className="ap-stat-icon"><AlertTriangle size={18} aria-hidden="true" /></span>
            <span className="ap-stat-title">Cần chú ý</span>
          </div>
          <strong>{data.attentionCount}</strong>
          <small>{data.attentionCount ? 'Xem chi tiết cảnh báo bên dưới' : 'Hệ thống ổn định, không bất thường'}</small>
          <div className="ap-stat-bar"><i style={{ width: data.attentionCount > 0 ? '80%' : '12%' }} /></div>
        </a>
      </div>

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
                <th>Bất thường</th>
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
                <td>{b.voidRequests + b.discountRequests > 0
                  ? <span className="ap-status pending">{b.voidRequests ? `${b.voidRequests} hủy món` : ''}{b.voidRequests && b.discountRequests ? ' · ' : ''}{b.discountRequests ? `${b.discountRequests} giảm giá` : ''}</span>
                  : <span className="ad-muted">—</span>}</td>
                <td className="ad-row-go"><ChevronRight size={16} aria-hidden="true" /></td>
              </tr>)}
              {data.branches.length === 0 && <tr><td colSpan={9} className="ap-branch-empty">Chưa có chi nhánh trong phạm vi đang chọn.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="ad-panel ad-alerts-card" id="can-chu-y" aria-labelledby="ov-alerts">
        <div className="ad-panel-head">
          <div>
            <h2 id="ov-alerts">Cảnh báo & Cần chú ý</h2>
            <p className="ad-muted" style={{ margin: '3px 0 0', fontSize: 12 }}>Tự động quét tải bếp, tỉ lệ hủy món, giảm giá vượt ngưỡng và hoàn tiền bất thường.</p>
          </div>
          <span className={`ap-status${data.alerts.length === 0 ? ' active' : ' pending'}`}>
            {data.alerts.length === 0 ? 'Ổn định' : `${data.alerts.length} cảnh báo`}
          </span>
        </div>
        {data.alerts.length === 0
          ? <div className="ad-alerts-ok"><CheckCircle2 size={18} /><span>Không có cảnh báo nào. Mọi chi nhánh đang vận hành trong ngưỡng an toàn.</span></div>
          : <ul className="ad-alerts-list">{data.alerts.map((a, i) => <li key={i} className={`is-${a.severity}`}>
            <AlertTriangle size={16} aria-hidden="true" />
            <div><strong>{a.branchName ?? 'Toàn chuỗi'}</strong><span>{a.message}</span></div>
            {a.branchId && <button className="ap-secondary" onClick={() => openBranch(a.branchId!)}>Xem chi nhánh</button>}
          </li>)}</ul>}
      </section>
    </>}
  </div>
}
