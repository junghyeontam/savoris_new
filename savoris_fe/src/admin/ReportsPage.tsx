import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Banknote,
  BarChart2,
  Calculator,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
} from 'lucide-react'
import { ApiError, get } from '../api/client'
import type { ProfitReportResponse, ReportResponse, ReportTotals } from '../api/admin-types'
import { useAuth } from '../auth'
import { ErrorNotice } from '../components/Feedback'
import { PAYMENT_METHOD_LABEL } from '../lib/access'
import { ORDER_TYPE_LABEL } from '../lib/format'
import { PageHeading, downloadCsv, downloadExcel, shiftIso, todayIso, vnd } from './shared'
import './reports-dashboard.css'

type Preset = 'today' | 'yesterday' | '7d' | 'month' | 'lastMonth' | 'custom'
type Tab = 'period' | 'profit' | 'method' | 'dish' | 'category' | 'hour' | 'type' | 'branch'

const PRESETS: [Preset, string][] = [
  ['today', 'Hôm nay'], ['yesterday', 'Hôm qua'], ['7d', '7 ngày'], ['month', 'Tháng này'], ['lastMonth', 'Tháng trước'], ['custom', 'Tùy chọn'],
]

function rangeOf(preset: Preset, custom: { from: string; to: string }) {
  const today = todayIso()
  const [y, m] = today.split('-').map(Number)
  const firstOfMonth = `${y}-${String(m).padStart(2, '0')}-01`
  switch (preset) {
    case 'today': return { from: today, to: today }
    case 'yesterday': return { from: shiftIso(today, -1), to: shiftIso(today, -1) }
    case '7d': return { from: shiftIso(today, -6), to: today }
    case 'month': return { from: firstOfMonth, to: today }
    case 'lastMonth': {
      const lastDay = shiftIso(firstOfMonth, -1)
      return { from: `${lastDay.slice(0, 7)}-01`, to: lastDay }
    }
    default: return custom
  }
}

function delta(now: number, before?: number) {
  if (before == null || before === 0) return null
  return Math.round(((now - before) / Math.abs(before)) * 100)
}

function compactNum(n: number) {
  const abs = Math.abs(n)
  if (abs >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (abs >= 1_000) return `${Math.round(n / 1_000)}k`
  return String(Math.round(n))
}

function shortDate(label: string) {
  return label.length >= 10 && label.includes('/') ? label.slice(0, 5) : label.slice(0, 7)
}

export function ReportsPage() {
  const { branchId, chainWide, branches, can } = useAuth()
  const canExport = typeof can === 'function' ? can('REPORT_EXPORT') : true
  const [preset, setPreset] = useState<Preset>('7d')
  const [custom, setCustom] = useState({ from: shiftIso(todayIso(), -6), to: todayIso() })
  const [group, setGroup] = useState<'DAY' | 'WEEK' | 'MONTH'>('DAY')
  const [compare, setCompare] = useState(true)
  const [tab, setTab] = useState<Tab>('period')
  const [data, setData] = useState<ReportResponse | null>(null)
  const [profit, setProfit] = useState<ProfitReportResponse | null>(null)
  const [profitError, setProfitError] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const range = useMemo(() => rangeOf(preset, custom), [preset, custom])

  useEffect(() => {
    if (tab === 'branch' && !(chainWide && !branchId)) {
      setTab('period')
    }
  }, [tab, chainWide, branchId])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const q = new URLSearchParams({ from: range.from, to: range.to, group, compare: String(compare) })
      const pq = new URLSearchParams({ from: range.from, to: range.to })
      if (branchId) { q.set('branchId', String(branchId)); pq.set('branchId', String(branchId)) }
      setProfitError(false)
      const [rev, prof] = await Promise.all([
        get<ReportResponse>(`/reports/revenue?${q}`),
        get<ProfitReportResponse>(`/reports/profit?${pq}`).catch(() => {
          setProfitError(true)
          return null
        }),
      ])
      setData(rev)
      setProfit(prof)
      setError('')
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Không tải được báo cáo') }
    finally { setLoading(false) }
  }, [range, group, compare, branchId])
  useEffect(() => { void load() }, [load])

  const scopeName = branchId ? branches.find((b) => b.id === branchId)?.name ?? 'Chi nhánh' : chainWide ? 'Toàn chuỗi' : 'Chi nhánh của tôi'
  const fileName = `bao-cao-doanh-thu_${range.from}_${range.to}`
  const periodWord = group === 'DAY' ? 'ngày' : group === 'WEEK' ? 'tuần' : 'tháng'

  const exportRows = (): [string[], (string | number)[][]] => {
    const header = ['Kỳ', 'Doanh thu gộp', 'Giảm giá', 'Hoàn tiền', 'Doanh thu thực', 'Số hóa đơn']
    const rows: (string | number)[][] = (data?.series ?? []).map((p) => [p.label, p.gross, p.discount, p.refunds, p.net, p.invoices])
    if (data) rows.push(['TỔNG', data.totals.gross, data.totals.discount, data.totals.refunds, data.totals.net, data.totals.invoices])
    if (data && data.byBranch.length > 1) {
      rows.push([], ['Chi nhánh', 'Doanh thu gộp', 'Giảm giá', 'Hoàn tiền', 'Doanh thu thực', 'Số hóa đơn'])
      data.byBranch.forEach((b) => rows.push([`${b.code} · ${b.name}`, b.gross, b.discount, b.refunds, b.net, b.invoices]))
    }
    return [header, rows]
  }

  const tabs: [Tab, string][] = [
    ['period', `Theo ${periodWord}`],
    ['profit', 'Giá vốn & lợi nhuận'],
    ...(chainWide && !branchId ? [['branch', 'Theo chi nhánh'] as [Tab, string]] : []),
    ['dish', 'Món ăn'],
    ['category', 'Danh mục'],
    ['hour', 'Theo giờ'],
    ['type', 'Loại đơn'],
    ['method', 'Phương thức thanh toán'],
  ]

  const methodTotal = useMemo(
    () => (data?.byPaymentMethod ?? []).reduce((s, m) => s + Math.max(0, m.amount), 0),
    [data]
  )

  return (
    <div className="ap-page rp-page">
      <PageHeading
        kicker="SAVORIS · PHÂN TÍCH TÀI CHÍNH"
        title="Báo cáo Doanh thu & Lợi nhuận"
        subtitle={<>{scopeName} · kỳ {range.from} → {range.to} · chỉ hóa đơn đã thanh toán (đã gồm VAT)</>}
        actions={canExport ? <>
          <button className="ap-secondary" disabled={!data} onClick={() => { const [h, r] = exportRows(); downloadCsv(fileName, h, r) }}><Download size={15} /> CSV</button>
          <button className="ap-secondary" disabled={!data} onClick={() => { const [h, r] = exportRows(); downloadExcel(fileName, 'Doanh thu', h, r) }}><FileSpreadsheet size={15} /> Excel</button>
          <button className="ap-secondary" disabled={!data} onClick={() => window.print()}><Printer size={15} /> In</button>
        </> : undefined}
      />

      <div className="rp-toolbar" role="group" aria-label="Bộ lọc báo cáo">
        <div className="rp-toolbar-left">
          <div className="ad-seg" role="radiogroup" aria-label="Khoảng ngày">
            {PRESETS.map(([key, label]) => (
              <button key={key} role="radio" aria-checked={preset === key} className={preset === key ? 'is-on' : ''} onClick={() => setPreset(key)}>{label}</button>
            ))}
          </div>
          {preset === 'custom' && (
            <div className="rp-date-inputs">
              <input aria-label="Từ ngày" type="date" value={custom.from} max={custom.to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
              <span>→</span>
              <input aria-label="Đến ngày" type="date" value={custom.to} min={custom.from} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
            </div>
          )}
        </div>
        <div className="rp-toolbar-right">
          <div className="ad-seg" role="radiogroup" aria-label="Nhóm theo">
            {([['DAY', 'Ngày'], ['WEEK', 'Tuần'], ['MONTH', 'Tháng']] as const).map(([key, label]) => (
              <button key={key} role="radio" aria-checked={group === key} className={group === key ? 'is-on' : ''} onClick={() => setGroup(key)}>{label}</button>
            ))}
          </div>
          <label className="ad-check">
            <input type="checkbox" checked={compare} onChange={(e) => setCompare(e.target.checked)} /> So sánh kỳ trước
          </label>
        </div>
      </div>

      {error && <ErrorNotice message={error} onRetry={() => void load()} />}
      {loading && !data && <div className="ap-empty">Đang tải dữ liệu báo cáo…</div>}

      {data && <>
        {/* Tier 1: 4 Material-style KPI Cards */}
        <DashboardKpis totals={data.totals} previous={data.previous ?? undefined} profit={profit} profitError={profitError} />

        {/* Tier 2: 3 Side-by-Side Analytics Chart Cards */}
        <div className="rp-charts-grid">
          <article className="rp-chart-card">
            <div className="rp-chart-head">
              <h2>Doanh thu thực theo {periodWord}</h2>
              <p>Hiệu suất doanh thu sau giảm giá & hoàn tiền</p>
            </div>
            <div className="rp-chart-body">
              <RevenueBarChart points={data.series.map((p) => ({ label: p.label, value: p.net }))} />
            </div>
            <div className="rp-chart-foot">
              <span>Cao nhất: <b>{vnd(Math.max(0, ...data.series.map((p) => p.net)))}</b></span>
            </div>
          </article>

          <article className="rp-chart-card">
            <div className="rp-chart-head">
              <h2>Xu hướng số hóa đơn</h2>
              <p>Lưu lượng đơn hoàn tất theo từng {periodWord}</p>
            </div>
            <div className="rp-chart-body">
              <TrendLineChart points={data.series.map((p) => ({ label: p.label, value: p.invoices }))} color="#0F766E" unit="hóa đơn" />
            </div>
            <div className="rp-chart-foot">
              <span>Tổng kỳ: <b>{data.totals.invoices} hóa đơn</b> · TB {data.series.length ? (data.totals.invoices / data.series.length).toFixed(1) : 0}/{periodWord}</span>
            </div>
          </article>

          <article className="rp-chart-card">
            <div className="rp-chart-head">
              <h2>Cơ cấu Doanh thu & Lợi nhuận</h2>
              <p>Đối chiếu Doanh thu, Giá vốn COGS và Lợi nhuận gộp</p>
            </div>
            <div className="rp-chart-body">
              <FinancialMixChart totals={data.totals} profit={profit} />
            </div>
            <div className="rp-chart-foot">
              <span>
                {profit
                  ? <>Biên lợi nhuận gộp: <b>{profit.summary.grossMarginPercent}%</b> · phủ giá vốn {profit.summary.costCoveragePercent}%</>
                  : <>Tỷ lệ giảm giá & hoàn: {data.totals.gross > 0 ? Math.round(((data.totals.discount + data.totals.refunds) / data.totals.gross) * 100) : 0}%</>}
              </span>
            </div>
          </article>
        </div>

        {/* Tier 3: Bottom 2-Column Split (Detailed Table + Financial & Payment Overview) */}
        <div className="rp-bottom-grid">
          <section className="rp-card">
            <div className="rp-card-head">
              <div>
                <h2>Chi tiết báo cáo</h2>
                <p>Chuyển giữa các góc nhìn kỳ, giá vốn, món ăn và khung giờ bán hàng</p>
              </div>
            </div>
            <div className="ad-tabs" role="tablist" aria-label="Phân tích chi tiết">
              {tabs.map(([key, label]) => (
                <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? 'is-on' : ''} onClick={() => setTab(key)}>{label}</button>
              ))}
            </div>

            <div className="rp-table-scroll" role="tabpanel">
              {tab === 'period' && (
                <table className="ap-table ad-num">
                  <thead><tr><th>Kỳ</th><th>Doanh thu gộp</th><th>Giảm giá</th><th>Hoàn tiền</th><th>Doanh thu thực</th><th>Hóa đơn</th></tr></thead>
                  <tbody>
                    {data.series.map((p) => (
                      <tr key={p.start}><td>{p.label}</td><td>{vnd(p.gross)}</td><td>{vnd(p.discount)}</td><td>{vnd(p.refunds)}</td><td><strong>{vnd(p.net)}</strong></td><td>{p.invoices}</td></tr>
                    ))}
                    {data.series.length === 0 && <tr><td colSpan={6} className="ad-muted">Chưa có dữ liệu trong khoảng ngày này.</td></tr>}
                  </tbody>
                  <tfoot><tr><td>TỔNG</td><td>{vnd(data.totals.gross)}</td><td>{vnd(data.totals.discount)}</td><td>{vnd(data.totals.refunds)}</td><td>{vnd(data.totals.net)}</td><td>{data.totals.invoices}</td></tr></tfoot>
                </table>
              )}

              {tab === 'branch' && (
                <table className="ap-table ad-num">
                  <thead><tr><th>Chi nhánh</th><th>Doanh thu gộp</th><th>Giảm giá</th><th>Hoàn tiền</th><th>Doanh thu thực</th><th>Hóa đơn</th></tr></thead>
                  <tbody>
                    {data.byBranch.map((b) => (
                      <tr key={b.branchId}><td><strong>{b.code} · {b.name}</strong></td><td>{vnd(b.gross)}</td><td>{vnd(b.discount)}</td><td>{vnd(b.refunds)}</td><td><strong>{vnd(b.net)}</strong></td><td>{b.invoices}</td></tr>
                    ))}
                    {data.byBranch.length === 0 && <tr><td colSpan={6} className="ad-muted">Chưa có hóa đơn trong kỳ.</td></tr>}
                  </tbody>
                  <tfoot><tr><td>TỔNG</td><td>{vnd(data.totals.gross)}</td><td>{vnd(data.totals.discount)}</td><td>{vnd(data.totals.refunds)}</td><td>{vnd(data.totals.net)}</td><td>{data.totals.invoices}</td></tr></tfoot>
                </table>
              )}

              {tab === 'method' && (
                <table className="ap-table ad-num">
                  <thead><tr><th>Phương thức</th><th>Số tiền</th><th>Hóa đơn</th></tr></thead>
                  <tbody>
                    {data.byPaymentMethod.map((m) => (
                      <tr key={m.method}><td>{PAYMENT_METHOD_LABEL[m.method] ?? m.method}</td><td><strong>{vnd(m.amount)}</strong></td><td>{m.invoices}</td></tr>
                    ))}
                    {data.byPaymentMethod.length === 0 && <tr><td colSpan={3} className="ad-muted">Chưa có giao dịch thanh toán trong kỳ.</td></tr>}
                  </tbody>
                </table>
              )}

              {tab === 'dish' && (
                <table className="ap-table ad-num">
                  <thead><tr><th>Món</th><th className="is-left">Danh mục</th><th>Số lượng</th><th>Doanh số món*</th></tr></thead>
                  <tbody>
                    {data.byDish.map((d) => (
                      <tr key={d.menuItemId}><td><strong>{d.name}</strong></td><td className="is-left">{d.category}</td><td>{d.quantity}</td><td>{vnd(d.amount)}</td></tr>
                    ))}
                    {data.byDish.length === 0 && <tr><td colSpan={4} className="ad-muted">Chưa có món nào bán ra trong kỳ.</td></tr>}
                  </tbody>
                </table>
              )}

              {tab === 'category' && (
                <table className="ap-table ad-num">
                  <thead><tr><th>Danh mục</th><th>Số lượng</th><th>Doanh số món*</th></tr></thead>
                  <tbody>
                    {data.byCategory.map((c) => (
                      <tr key={c.category}><td><strong>{c.category}</strong></td><td>{c.quantity}</td><td>{vnd(c.amount)}</td></tr>
                    ))}
                    {data.byCategory.length === 0 && <tr><td colSpan={3} className="ad-muted">Chưa có dữ liệu danh mục.</td></tr>}
                  </tbody>
                </table>
              )}

              {tab === 'hour' && (
                <table className="ap-table ad-num">
                  <thead><tr><th>Khung giờ</th><th>Doanh thu thực</th><th>Hóa đơn</th></tr></thead>
                  <tbody>
                    {data.byHour.map((h) => (
                      <tr key={h.hour}><td>{String(h.hour).padStart(2, '0')}:00 – {String(h.hour).padStart(2, '0')}:59</td><td><strong>{vnd(h.net)}</strong></td><td>{h.invoices}</td></tr>
                    ))}
                    {data.byHour.length === 0 && <tr><td colSpan={3} className="ad-muted">Chưa có đơn hàng theo giờ.</td></tr>}
                  </tbody>
                </table>
              )}

              {tab === 'type' && (
                <table className="ap-table ad-num">
                  <thead><tr><th>Loại đơn</th><th>Doanh thu thực</th><th>Hóa đơn</th></tr></thead>
                  <tbody>
                    {data.byOrderType.map((t) => (
                      <tr key={t.orderType}><td>{ORDER_TYPE_LABEL[t.orderType] ?? t.orderType}</td><td><strong>{vnd(t.net)}</strong></td><td>{t.invoices}</td></tr>
                    ))}
                    {data.byOrderType.length === 0 && <tr><td colSpan={3} className="ad-muted">Chưa có dữ liệu loại đơn.</td></tr>}
                  </tbody>
                </table>
              )}

              {tab === 'profit' && (profit ? (
                <>
                  <div className="rp-mini-grid">
                    <div className="rp-mini-stat"><span>Doanh thu thực</span><strong>{vnd(profit.summary.netRevenue)}</strong></div>
                    <div className="rp-mini-stat"><span>Giá vốn món (COGS)</span><strong>{vnd(profit.summary.dishCogs)}</strong></div>
                    <div className="rp-mini-stat"><span>Chi phí hao hụt / hủy</span><strong>{vnd(profit.summary.wasteCost)}</strong></div>
                    <div className="rp-mini-stat">
                      <span>Lợi nhuận gộp</span>
                      <strong>{vnd(profit.summary.grossProfit)}</strong>
                      <small>Biên {profit.summary.grossMarginPercent}% · độ phủ giá vốn {profit.summary.costCoveragePercent}%</small>
                    </div>
                  </div>
                  <table className="ap-table ad-num">
                    <thead><tr><th>Món</th><th className="is-left">Danh mục</th><th>SL</th><th>Doanh thu</th><th>Giá vốn</th><th>Lợi nhuận gộp</th><th>Biên %</th></tr></thead>
                    <tbody>
                      {profit.byDish.map((d) => (
                        <tr key={d.menuItemId}>
                          <td><strong>{d.name}</strong>{!d.costKnown && <small> (chưa có định lượng/giá vốn)</small>}</td>
                          <td className="is-left">{d.category}</td>
                          <td>{d.quantity}</td>
                          <td>{vnd(d.revenue)}</td>
                          <td>{vnd(d.cogs)}</td>
                          <td><strong>{vnd(d.grossProfit)}</strong></td>
                          <td><span className={`ap-status ${d.grossMarginPercent > 0 ? 'active' : d.grossMarginPercent < 0 ? 'pending' : ''}`}>{d.grossMarginPercent}%</span></td>
                        </tr>
                      ))}
                      {profit.byDish.length === 0 && <tr><td colSpan={7} className="ad-muted">Chưa có món hoàn tất trong kỳ để tính lợi nhuận.</td></tr>}
                    </tbody>
                  </table>
                </>
              ) : <p className="ad-muted">{profitError ? 'Không tải được dữ liệu giá vốn & lợi nhuận.' : 'Chưa có dữ liệu giá vốn cho kỳ này.'}</p>)}

              {(tab === 'dish' || tab === 'category') && <p className="ad-footnote">* Doanh số món tính theo giá bán, trước giảm giá, chưa gồm VAT.</p>}
            </div>
          </section>

          <aside className="rp-card" aria-label="Tổng quan tài chính và thanh toán">
            <div className="rp-card-head">
              <div>
                <h2>Tổng quan tài chính</h2>
                <p>Đối soát doanh thu, khấu trừ &amp; giá vốn trong kỳ</p>
              </div>
            </div>

            <ul className="rp-ledger">
              <li>
                <div className="rp-ledger-copy"><strong>Doanh thu gộp</strong><small>Trước giảm giá &amp; hoàn tiền</small></div>
                <span className="rp-ledger-val">{vnd(data.totals.gross)}</span>
              </li>
              <li>
                <div className="rp-ledger-copy"><strong>Giảm giá &amp; Khuyến mãi</strong><small>Mã KM, điểm thưởng, giảm thủ công</small></div>
                <span className={`rp-ledger-val ${data.totals.discount > 0 ? 'is-neg' : 'is-zero'}`}>
                  {data.totals.discount > 0 ? `−${vnd(data.totals.discount)}` : vnd(0)}
                </span>
              </li>
              <li>
                <div className="rp-ledger-copy"><strong>Hoàn tiền</strong><small>Tổng khoản hoàn đã thực hiện</small></div>
                <span className={`rp-ledger-val ${data.totals.refunds > 0 ? 'is-neg' : 'is-zero'}`}>
                  {data.totals.refunds > 0 ? `−${vnd(data.totals.refunds)}` : vnd(0)}
                </span>
              </li>
              {profit && <>
                <li>
                  <div className="rp-ledger-copy"><strong>Tổng giá vốn &amp; hao hụt</strong><small>COGS {vnd(profit.summary.dishCogs)} · hủy {vnd(profit.summary.wasteCost)}</small></div>
                  <span className={`rp-ledger-val ${profit.summary.totalCost > 0 ? 'is-neg' : 'is-zero'}`}>
                    {profit.summary.totalCost > 0 ? `−${vnd(profit.summary.totalCost)}` : vnd(0)}
                  </span>
                </li>
                <li className="rp-ledger-total">
                  <div className="rp-ledger-copy"><strong>Lợi nhuận gộp ước tính</strong><small>Biên {profit.summary.grossMarginPercent}%</small></div>
                  <span className={`rp-ledger-val ${profit.summary.grossProfit > 0 ? 'is-pos' : profit.summary.grossProfit < 0 ? 'is-neg' : ''}`}>
                    {vnd(profit.summary.grossProfit)}
                  </span>
                </li>
              </>}
            </ul>

            <div className="rp-divider" />

            <div className="rp-card-head" style={{ marginBottom: 12 }}>
              <div>
                <h2 style={{ fontSize: 14 }}>Phân bổ phương thức thanh toán</h2>
                <p>Bao gồm cả hóa đơn thanh toán nhiều phương thức (Split Tender)</p>
              </div>
            </div>

            <div className="rp-methods">
              {data.byPaymentMethod.length > 0 ? data.byPaymentMethod.map((m) => {
                const pct = methodTotal > 0 ? Math.round((Math.max(0, m.amount) / methodTotal) * 100) : 0
                return (
                  <div key={m.method} className="rp-method-row">
                    <div className="rp-method-top">
                      <strong>{PAYMENT_METHOD_LABEL[m.method] ?? m.method}</strong>
                      <span><b>{vnd(m.amount)}</b> · {pct}% ({m.invoices} đơn)</span>
                    </div>
                    <div className="rp-method-track"><i style={{ width: `${Math.max(pct, 2)}%` }} /></div>
                  </div>
                )
              }) : <p className="ad-muted" style={{ margin: 0, fontSize: 13 }}>Chưa có thanh toán nào trong kỳ báo cáo này.</p>}
            </div>
          </aside>
        </div>
      </>}
    </div>
  )
}

function DashboardKpis({ totals, previous, profit, profitError }: { totals: ReportTotals; previous?: ReportTotals; profit: ProfitReportResponse | null; profitError: boolean }) {
  const netDelta = delta(totals.net, previous?.net)
  const invDelta = delta(totals.invoices, previous?.invoices)
  const avgDelta = delta(totals.averageBill, previous?.averageBill)
  const marginPct = profit?.summary.grossMarginPercent ?? 0

  return (
    <div className="rp-kpi-grid">
      <div className="rp-kpi-card">
        <div className="rp-kpi-top">
          <div className="rp-kpi-meta">
            <span className="rp-kpi-label">Doanh thu thực</span>
            <strong className="rp-kpi-value">{vnd(totals.net)}</strong>
          </div>
          <span className="rp-kpi-icon"><Banknote size={16} strokeWidth={1.65} aria-hidden="true" /></span>
        </div>
        <div className="rp-kpi-foot">
          {netDelta != null
            ? <><span className={netDelta >= 0 ? 'rp-delta-up' : 'rp-delta-down'}>{netDelta >= 0 ? `+${netDelta}%` : `${netDelta}%`}</span><span>so với kỳ trước ({vnd(previous?.net)})</span></>
            : <span>Kỳ trước: {vnd(previous?.net ?? 0)}</span>}
        </div>
      </div>

      <div className="rp-kpi-card">
        <div className="rp-kpi-top">
          <div className="rp-kpi-meta">
            <span className="rp-kpi-label">Lợi nhuận gộp</span>
            <strong className="rp-kpi-value">{profit ? vnd(profit.summary.grossProfit) : '—'}</strong>
          </div>
          <span className="rp-kpi-icon"><BarChart2 size={16} strokeWidth={1.65} aria-hidden="true" /></span>
        </div>
        <div className="rp-kpi-foot">
          {profit
            ? <><span className={marginPct > 0 ? 'rp-delta-up' : marginPct < 0 ? 'rp-delta-down' : 'rp-delta-neutral'}>{marginPct}% biên LN</span><span>· COGS {vnd(profit.summary.dishCogs)}</span></>
            : <span>{profitError ? 'Không tải được dữ liệu lợi nhuận' : `Doanh thu gộp: ${vnd(totals.gross)}`}</span>}
        </div>
      </div>

      <div className="rp-kpi-card">
        <div className="rp-kpi-top">
          <div className="rp-kpi-meta">
            <span className="rp-kpi-label">Số hóa đơn</span>
            <strong className="rp-kpi-value">{totals.invoices.toLocaleString('vi-VN')}</strong>
          </div>
          <span className="rp-kpi-icon"><FileText size={16} strokeWidth={1.65} aria-hidden="true" /></span>
        </div>
        <div className="rp-kpi-foot">
          {invDelta != null
            ? <><span className={invDelta >= 0 ? 'rp-delta-up' : 'rp-delta-down'}>{invDelta >= 0 ? `+${invDelta}%` : `${invDelta}%`}</span><span>so với kỳ trước ({previous?.invoices ?? 0})</span></>
            : <span>Kỳ trước: {previous?.invoices ?? 0} hóa đơn</span>}
        </div>
      </div>

      <div className="rp-kpi-card">
        <div className="rp-kpi-top">
          <div className="rp-kpi-meta">
            <span className="rp-kpi-label">Trung bình / hóa đơn</span>
            <strong className="rp-kpi-value">{vnd(totals.averageBill)}</strong>
          </div>
          <span className="rp-kpi-icon"><Calculator size={16} strokeWidth={1.65} aria-hidden="true" /></span>
        </div>
        <div className="rp-kpi-foot">
          {avgDelta != null
            ? <><span className={avgDelta >= 0 ? 'rp-delta-up' : 'rp-delta-down'}>{avgDelta >= 0 ? `+${avgDelta}%` : `${avgDelta}%`}</span><span>so với kỳ trước ({vnd(previous?.averageBill)})</span></>
            : <span>Kỳ trước: {vnd(previous?.averageBill ?? 0)}</span>}
        </div>
      </div>
    </div>
  )
}

function RevenueBarChart({ points }: { points: { label: string; value: number }[] }) {
  if (!points.length) return <p className="ad-muted">Chưa có dữ liệu kỳ này.</p>
  const maxRaw = Math.max(0, ...points.map((p) => p.value))
  const max = maxRaw > 0 ? maxRaw : 100
  const w = 340
  const h = 155
  const padL = 36
  const padR = 8
  const padT = 10
  const padB = 26
  const plotW = w - padL - padR
  const plotH = h - padT - padB
  const step = plotW / points.length
  const bw = Math.min(26, Math.max(8, step * 0.56))

  return (
    <svg className="rp-svg" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Biểu đồ cột doanh thu thực theo kỳ">
      {[0, 0.33, 0.66, 1].map((t) => {
        const y = padT + plotH * (1 - t)
        const tick = maxRaw > 0 ? compactNum(max * t) : String(Math.round(100 * t))
        return (
          <g key={t}>
            <line x1={padL} x2={w - padR} y1={y} y2={y} className={t === 0 ? 'rp-axis-line' : 'rp-grid-line'} />
            <text x={padL - 6} y={y + 3} textAnchor="end" className="rp-axis-text">{tick}</text>
          </g>
        )
      })}
      {points.map((p, i) => {
        const ratio = maxRaw > 0 ? Math.max(0, p.value / max) : 0
        const bh = Math.max(p.value > 0 ? 4 : 2, ratio * plotH)
        const x = padL + i * step + (step - bw) / 2
        const y = padT + plotH - bh
        const showLabel = points.length <= 8 || i % Math.ceil(points.length / 6) === 0 || i === points.length - 1
        return (
          <g key={`${p.label}-${i}`}>
            <rect x={x} y={y} width={bw} height={bh} rx={4} fill={p.value > 0 ? '#0F172A' : '#CBD5E1'}>
              <title>{`${p.label}: ${vnd(p.value)}`}</title>
            </rect>
            {showLabel && (
              <text x={x + bw / 2} y={h - 6} textAnchor="middle" className="rp-axis-text">{shortDate(p.label)}</text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

function TrendLineChart({ points, color, unit }: { points: { label: string; value: number }[]; color: string; unit: string }) {
  if (!points.length) return <p className="ad-muted">Chưa có dữ liệu kỳ này.</p>
  const maxRaw = Math.max(0, ...points.map((p) => p.value))
  const max = maxRaw > 0 ? maxRaw : 10
  const w = 340
  const h = 155
  const padL = 32
  const padR = 12
  const padT = 12
  const padB = 26
  const plotW = w - padL - padR
  const plotH = h - padT - padB

  const coords = points.map((p, i) => {
    const x = points.length === 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW
    const y = padT + plotH * (1 - (maxRaw > 0 ? Math.max(0, p.value / max) : 0))
    return { x, y, ...p }
  })
  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ')
  const areaPath = coords.length > 1
    ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
    : ''

  return (
    <svg className="rp-svg" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Biểu đồ đường xu hướng hóa đơn">
      {[0, 0.5, 1].map((t) => {
        const y = padT + plotH * (1 - t)
        return (
          <g key={t}>
            <line x1={padL} x2={w - padR} y1={y} y2={y} className={t === 0 ? 'rp-axis-line' : 'rp-grid-line'} />
            <text x={padL - 6} y={y + 3} textAnchor="end" className="rp-axis-text">{Math.round(max * t)}</text>
          </g>
        )
      })}
      {areaPath && <path d={areaPath} fill={color} fillOpacity={0.1} />}
      {coords.length > 1 && <path d={linePath} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />}
      {coords.map((c, i) => {
        const showLabel = points.length <= 8 || i % Math.ceil(points.length / 6) === 0 || i === points.length - 1
        return (
          <g key={`${c.label}-${i}`}>
            <circle cx={c.x} cy={c.y} r={3.5} fill="#FFFFFF" stroke={color} strokeWidth={2}>
              <title>{`${c.label}: ${c.value} ${unit}`}</title>
            </circle>
            {showLabel && (
              <text x={c.x} y={h - 6} textAnchor="middle" className="rp-axis-text">{shortDate(c.label)}</text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

function FinancialMixChart({ totals, profit }: { totals: ReportTotals; profit: ProfitReportResponse | null }) {
  const items = [
    { label: 'DT gộp', value: totals.gross, color: '#64748B' },
    { label: 'DT thực', value: totals.net, color: '#0F172A' },
    { label: 'Giá vốn', value: profit?.summary.totalCost ?? 0, color: '#94A3B8' },
    { label: 'LN gộp', value: Math.max(0, profit?.summary.grossProfit ?? 0), color: '#0F766E' },
  ]
  const maxRaw = Math.max(0, ...items.map((x) => x.value))
  const max = maxRaw > 0 ? maxRaw : 100
  const w = 340
  const h = 155
  const padL = 36
  const padR = 10
  const padT = 12
  const padB = 26
  const plotW = w - padL - padR
  const plotH = h - padT - padB
  const step = plotW / items.length
  const bw = 34

  return (
    <svg className="rp-svg" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Biểu đồ cơ cấu doanh thu, giá vốn và lợi nhuận">
      {[0, 0.5, 1].map((t) => {
        const y = padT + plotH * (1 - t)
        const tick = maxRaw > 0 ? compactNum(max * t) : String(Math.round(100 * t))
        return (
          <g key={t}>
            <line x1={padL} x2={w - padR} y1={y} y2={y} className={t === 0 ? 'rp-axis-line' : 'rp-grid-line'} />
            <text x={padL - 6} y={y + 3} textAnchor="end" className="rp-axis-text">{tick}</text>
          </g>
        )
      })}
      {items.map((item, i) => {
        const ratio = maxRaw > 0 ? Math.max(0, item.value / max) : 0
        const bh = Math.max(item.value > 0 ? 5 : 3, ratio * plotH)
        const x = padL + i * step + (step - bw) / 2
        const y = padT + plotH - bh
        return (
          <g key={item.label}>
            <rect x={x} y={y} width={bw} height={bh} rx={6} fill={item.value > 0 ? item.color : '#CBD5E1'}>
              <title>{`${item.label}: ${vnd(item.value)}`}</title>
            </rect>
            <text x={x + bw / 2} y={h - 6} textAnchor="middle" className="rp-axis-text">{item.label}</text>
          </g>
        )
      })}
    </svg>
  )
}
