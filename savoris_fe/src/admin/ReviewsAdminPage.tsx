import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Eye, EyeOff, Star } from 'lucide-react'
import { ApiError, get, patch } from '../api/client'
import type { DishReviewView } from '../api/customer-client'
import { ErrorNotice } from '../components/Feedback'
import { useToast } from '../components/Toast'
import { promptDialog } from '../components/ui/Dialog'
import { PageHeading, dayTime } from './shared'

export function ReviewsAdminPage() {
  const toast = useToast()
  const [rows, setRows] = useState<DishReviewView[]>([])
  const [filter, setFilter] = useState<'ALL' | 'VISIBLE' | 'HIDDEN'>('ALL')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setRows(await get<DishReviewView[]>('/reviews'))
      setError('')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không tải được danh sách đánh giá')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  async function toggleVisibility(row: DishReviewView) {
    const nextHidden = !row.hidden
    const note = nextHidden
      ? await promptDialog({ title: `Ẩn đánh giá món ${row.dishName}`, label: 'Lý do ẩn (ghi vào nhật ký kiểm toán)', confirmLabel: 'Ẩn đánh giá' })
      : 'Khôi phục hiển thị'
    if (nextHidden && note == null) return
    try {
      await patch(`/reviews/${row.id}/visibility`, { hidden: nextHidden, note: note || undefined })
      toast(nextHidden ? 'Đã ẩn đánh giá khỏi trang thực đơn' : 'Đã hiển thị lại đánh giá')
      await load()
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không cập nhật được trạng thái đánh giá', true)
    }
  }

  const visibleRows = rows.filter((r) => filter === 'ALL' ? true : filter === 'HIDDEN' ? r.hidden : !r.hidden)
  const visibleCount = rows.filter((r) => !r.hidden).length
  const avg = visibleCount > 0
    ? (rows.filter((r) => !r.hidden).reduce((s, r) => s + r.rating, 0) / visibleCount).toFixed(1)
    : '—'

  return (
    <div className="ap-page">
      <PageHeading
        kicker="SAVORIS · CHẤT LƯỢNG MÓN ĂN"
        title="Đánh giá từ thực khách"
        subtitle={`Tổng ${rows.length} đánh giá · ${visibleCount} đang hiển thị · điểm trung bình ${avg} ★`}
      />
      {error && <ErrorNotice message={error} onRetry={() => void load()} />}

      <div className="ad-tabs" role="tablist" aria-label="Lọc đánh giá">
        {([['ALL', `Tất cả (${rows.length})`], ['VISIBLE', `Đang hiển thị (${visibleCount})`], ['HIDDEN', `Đã ẩn (${rows.length - visibleCount})`]] as const).map(([key, label]) => (
          <button key={key} role="tab" aria-selected={filter === key} className={filter === key ? 'is-on' : ''} onClick={() => setFilter(key)}>{label}</button>
        ))}
      </div>

      <div className="ap-table-wrap">
        <table className="ap-table">
          <thead>
            <tr>
              <th>Món ăn</th>
              <th>Khách hàng</th>
              <th>Điểm</th>
              <th>Nhận xét</th>
              <th>Thời gian</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((r) => (
              <tr key={r.id}>
                <td><strong>{r.dishName}</strong></td>
                <td>
                  <strong>{r.customerName}</strong>
                  {r.verifiedPurchase && <small style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#059669' }}><CheckCircle2 size={12} /> Đã dùng bữa</small>}
                </td>
                <td><span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#d97706', fontWeight: 600 }}><Star size={14} fill="currentColor" /> {r.rating}/5</span></td>
                <td style={{ maxWidth: 360 }}>{r.comment || <span className="ad-muted">(Không có bình luận)</span>}</td>
                <td>{dayTime(r.updatedAt)}</td>
                <td><span className={`ap-status${r.hidden ? '' : ' active'}`}>{r.hidden ? 'Đã ẩn' : 'Hiển thị'}</span></td>
                <td className="ap-row-actions">
                  <button className="ap-text-button" onClick={() => void toggleVisibility(r)}>
                    {r.hidden ? <><Eye size={14} /> Hiện lại</> : <><EyeOff size={14} /> Ẩn</>}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {loading ? <div className="ap-empty">Đang tải đánh giá…</div> : visibleRows.length === 0 ? <div className="ap-empty">Chưa có đánh giá nào phù hợp bộ lọc.</div> : null}
      </div>
    </div>
  )
}
