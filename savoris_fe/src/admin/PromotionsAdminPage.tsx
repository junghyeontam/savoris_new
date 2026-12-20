import { useState, useEffect, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { ApiError, get, post, put } from '../api/client'
import type { PromotionResponse } from '../api/types'
import { useAuth } from '../auth'
import { PageHeading, vnd } from './shared'
import { useToast } from '../components/Toast'
import { ErrorNotice } from '../components/Feedback'
import { readIntInput } from '../lib/number-input'

function toDateTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function normalizeServerDateTime(value?: string): string {
  if (!value) return ''
  return value.length >= 16 ? value.slice(0, 16) : value
}

function toLocalDateTimePayload(input: string): string {
  const trimmed = input.trim()
  if (!trimmed) return ''
  return trimmed.length === 16 ? `${trimmed}:00` : trimmed
}

function formatDateTime(value?: string): string {
  if (!value) return '—'
  const dt = new Date(value)
  if (Number.isNaN(dt.getTime())) return value
  return dt.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function PromotionsAdminPage() {
  const toast = useToast()
  const { branches } = useAuth()
  const [promotions, setPromotions] = useState<PromotionResponse[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Partial<PromotionResponse> | null>(null)
  const [formError, setFormError] = useState('')

  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [discountType, setDiscountType] = useState<'PERCENT' | 'FIXED_AMOUNT'>('PERCENT')
  const [discountValue, setDiscountValue] = useState<string>('10')
  const [maxDiscount, setMaxDiscount] = useState<string>('50000')
  const [minOrderAmount, setMinOrderAmount] = useState<string>('100000')
  const [startAt, setStartAt] = useState('')
  const [endAt, setEndAt] = useState('')
  const [usageLimit, setUsageLimit] = useState<string>('')
  const [selectedBranchIds, setSelectedBranchIds] = useState<number[]>([])
  const [saving, setSaving] = useState(false)

  const loadPromotions = async () => {
    setLoading(true)
    try {
      const data = await get<PromotionResponse[]>('/promotions')
      setPromotions(data ?? [])
      setError('')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không tải được danh sách khuyến mãi')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadPromotions()
  }, [])

  const openCreate = () => {
    const now = new Date()
    const nextMonth = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
    nextMonth.setHours(23, 59, 0, 0)
    setCode('')
    setName('')
    setDiscountType('PERCENT')
    setDiscountValue('10')
    setMaxDiscount('50000')
    setMinOrderAmount('100000')
    setStartAt(toDateTimeInputValue(now))
    setEndAt(toDateTimeInputValue(nextMonth))
    setUsageLimit('')
    setSelectedBranchIds([])
    setFormError('')
    setEditing({})
  }

  const openEdit = (promo: PromotionResponse) => {
    setCode(promo.code ?? '')
    setName(promo.name ?? '')
    setDiscountType(promo.discountType ?? 'PERCENT')
    setDiscountValue(String(Number(promo.discountValue ?? 10)))
    setMaxDiscount(promo.maxDiscount != null ? String(promo.maxDiscount) : '')
    setMinOrderAmount(String(Number(promo.minOrderAmount ?? 0)))
    setStartAt(normalizeServerDateTime(promo.startAt))
    setEndAt(normalizeServerDateTime(promo.endAt))
    setUsageLimit(promo.usageLimit != null ? String(promo.usageLimit) : '')
    setSelectedBranchIds(promo.branchIds ?? [])
    setFormError('')
    setEditing(promo)
  }

  const toggleBranch = (id: number) => {
    setSelectedBranchIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const handleSavePromo = async (e: FormEvent) => {
    e.preventDefault()
    setFormError('')

    const cleanCode = code.trim().toUpperCase()
    if (!/^[A-Za-z0-9_-]{1,30}$/.test(cleanCode)) {
      setFormError('Mã khuyến mãi chỉ được chứa chữ cái, chữ số, dấu gạch ngang (-) hoặc gạch dưới (_), tối đa 30 ký tự.')
      return
    }
    if (!name.trim()) {
      setFormError('Vui lòng nhập tên / mô tả chương trình khuyến mãi.')
      return
    }
    if (!startAt || !endAt) {
      setFormError('Vui lòng chọn đầy đủ thời gian bắt đầu và thời gian kết thúc.')
      return
    }
    if (new Date(endAt) <= new Date(startAt)) {
      setFormError('Thời gian kết thúc phải sau thời gian bắt đầu.')
      return
    }
    const parsedValue = Number(discountValue)
    if (!Number.isFinite(parsedValue) || (discountType === 'PERCENT' && (parsedValue < 1 || parsedValue > 100))) {
      setFormError('Phần trăm giảm giá phải nằm trong khoảng từ 1% đến 100%.')
      return
    }
    if (discountType === 'FIXED_AMOUNT' && parsedValue < 1) {
      setFormError('Số tiền giảm phải lớn hơn 0.')
      return
    }

    const parsedMinOrder = minOrderAmount.trim() ? Number(minOrderAmount) : 0
    if (!Number.isFinite(parsedMinOrder) || parsedMinOrder < 0) {
      setFormError('Đơn tối thiểu không được âm.')
      return
    }

    const parsedMax = maxDiscount.trim() ? Number(maxDiscount) : null
    if (discountType === 'PERCENT' && parsedMax !== null && (!Number.isFinite(parsedMax) || parsedMax < 1)) {
      setFormError('Giảm tối đa phải lớn hơn 0 (hoặc để trống nếu không giới hạn).')
      return
    }

    const parsedLimit = usageLimit.trim() ? Number(usageLimit) : null
    if (parsedLimit !== null && (!Number.isInteger(parsedLimit) || parsedLimit < 1)) {
      setFormError('Giới hạn lượt dùng phải là số nguyên dương (hoặc để trống nếu không giới hạn).')
      return
    }
    if (editing?.id && parsedLimit !== null && parsedLimit < (editing.usedCount ?? 0)) {
      setFormError(`Giới hạn lượt dùng (${parsedLimit}) không được nhỏ hơn số lượt đã dùng (${editing.usedCount ?? 0}).`)
      return
    }

    const payload = {
      code: cleanCode,
      name: name.trim(),
      discountType,
      discountValue: parsedValue,
      maxDiscount: discountType === 'PERCENT' ? parsedMax : null,
      minOrderAmount: Math.max(0, parsedMinOrder),
      startAt: toLocalDateTimePayload(startAt),
      endAt: toLocalDateTimePayload(endAt),
      usageLimit: parsedLimit,
      branchIds: selectedBranchIds,
    }

    setSaving(true)
    try {
      if (editing?.id) {
        await put(`/promotions/${editing.id}`, payload)
        toast('Đã cập nhật mã khuyến mãi')
      } else {
        await post('/promotions', payload)
        toast('Đã tạo mã khuyến mãi')
      }
      setEditing(null)
      setError('')
      void loadPromotions()
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Lỗi khi lưu mã khuyến mãi')
    } finally {
      setSaving(false)
    }
  }

  const togglePromo = async (promo: PromotionResponse) => {
    try {
      if (promo.isActive) {
        await put(`/promotions/${promo.id}/deactivate`, {})
        toast('Đã ngừng kích hoạt mã khuyến mãi')
      } else {
        await put(`/promotions/${promo.id}/activate`, {})
        toast('Đã kích hoạt lại mã khuyến mãi')
      }
      void loadPromotions()
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Không đổi được trạng thái mã', true)
    }
  }

  const activeBranches = branches.filter((b): b is typeof b & { id: number } => typeof b.id === 'number')
  const branchMap = new Map<number, string>(activeBranches.map((b) => [b.id, b.code || b.name || `#${b.id}`]))

  const promoStatus = (p: PromotionResponse) => {
    if (!p.isActive) return { label: 'Đã tắt', active: false }
    const now = Date.now()
    const start = p.startAt ? new Date(p.startAt).getTime() : 0
    const end = p.endAt ? new Date(p.endAt).getTime() : Number.MAX_SAFE_INTEGER
    if (start && now < start) return { label: 'Sắp diễn ra', active: false }
    if (end && now > end) return { label: 'Hết hạn', active: false }
    if (p.usageLimit != null && (p.usedCount ?? 0) >= p.usageLimit) return { label: 'Hết lượt', active: false }
    return { label: 'Đang chạy', active: true }
  }

  return (
    <div className="ap-page">
      <PageHeading
        kicker="SAVORIS · KHUYẾN MÃI"
        title="Mã giảm giá toàn chuỗi"
        subtitle="Áp dụng cho hóa đơn tại quầy và đơn mang về."
        actions={
          <button className="ap-primary" onClick={openCreate}>
            <Plus size={16} /> Thêm mã mới
          </button>
        }
      />

      {error && <ErrorNotice message={error} />}

      {loading ? (
        <div className="ap-empty">Đang tải khuyến mãi…</div>
      ) : promotions.length === 0 ? (
        <div className="ap-empty">Chưa có mã khuyến mãi nào</div>
      ) : (
        <div className="ap-table-wrap">
          <table className="ap-table">
            <thead>
              <tr>
                <th>Mã</th>
                <th>Mô tả</th>
                <th>Mức giảm</th>
                <th>Đơn tối thiểu</th>
                <th>Thời gian áp dụng</th>
                <th>Lượt dùng</th>
                <th>Chi nhánh</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {promotions.map((p) => {
                const st = promoStatus(p)
                const scopeLabel =
                  !p.branchIds || p.branchIds.length === 0
                    ? 'Toàn chuỗi'
                    : p.branchIds.map((id) => branchMap.get(id) ?? `#${id}`).join(', ')
                return (
                  <tr key={p.id}>
                    <td><strong>{p.code}</strong></td>
                    <td>{p.name || '—'}</td>
                    <td>
                      {p.discountType === 'FIXED_AMOUNT' ? (
                        vnd(p.discountValue ?? 0)
                      ) : (
                        <>
                          {p.discountValue ?? 0}%
                          {p.maxDiscount ? <div style={{ fontSize: 12, opacity: 0.72 }}>Tối đa {vnd(p.maxDiscount)}</div> : null}
                        </>
                      )}
                    </td>
                    <td>{p.minOrderAmount ? vnd(p.minOrderAmount) : '0 ₫'}</td>
                    <td style={{ fontSize: 12.5 }}>
                      <div>Từ: {formatDateTime(p.startAt)}</div>
                      <div>Đến: {formatDateTime(p.endAt)}</div>
                    </td>
                    <td>{p.usedCount ?? 0} / {p.usageLimit ?? '∞'}</td>
                    <td>{scopeLabel}</td>
                    <td><span className={`ap-status${st.active ? ' active' : ''}`}>{st.label}</span></td>
                    <td className="ap-row-actions">
                      <button className="ap-text-button" onClick={() => openEdit(p)}>Sửa</button>
                      <button className="ap-text-button" onClick={() => void togglePromo(p)}>
                        {p.isActive ? 'Tắt mã' : 'Bật lại'}
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <div className="ap-dialog" role="dialog" aria-modal="true" onClick={() => setEditing(null)}>
          <div onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560, width: '94vw' }}>
            <form className="ap-form" style={{ gap: 11 }} onSubmit={handleSavePromo}>
              <h2>{editing.id ? 'Sửa mã khuyến mãi' : 'Thêm mã khuyến mãi mới'}</h2>
              {formError && <ErrorNotice message={formError} />}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 12 }}>
                <label>
                  Mã khuyến mãi
                  <input
                    required
                    disabled={Boolean(editing.id)}
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="Nhập mã khuyến mãi"
                  />
                </label>

                <label>
                  Tên / Mô tả
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Nhập mô tả khuyến mãi"
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label>
                  Hình thức giảm
                  <select
                    value={discountType}
                    onChange={(e) => {
                      const next = e.target.value as 'PERCENT' | 'FIXED_AMOUNT'
                      setDiscountType(next)
                      const cur = Number(discountValue) || 0
                      if (next === 'PERCENT' && (cur <= 0 || cur > 100)) setDiscountValue('10')
                      if (next === 'FIXED_AMOUNT' && cur <= 100) setDiscountValue('20000')
                    }}
                  >
                    <option value="PERCENT">Theo phần trăm (%)</option>
                    <option value="FIXED_AMOUNT">Số tiền cố định (VND)</option>
                  </select>
                </label>

                <label>
                  {discountType === 'PERCENT' ? 'Mức giảm (%)' : 'Số tiền giảm (VND)'}
                  <input
                    type="number"
                    required
                    min={1}
                    max={discountType === 'PERCENT' ? 100 : undefined}
                    step={1}
                    value={discountValue}
                    onChange={(e) => setDiscountValue(readIntInput(e, discountType === 'PERCENT' ? { max: 100 } : undefined))}
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                {discountType === 'PERCENT' ? (
                  <label>
                    Giảm tối đa (VND, trống = ∞)
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={maxDiscount}
                      onChange={(e) => setMaxDiscount(readIntInput(e))}
                      placeholder="Nhập số tiền giảm tối đa"
                    />
                  </label>
                ) : (
                  <label>
                    Giới hạn lượt dùng (trống = ∞)
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={usageLimit}
                      onChange={(e) => setUsageLimit(readIntInput(e))}
                      placeholder="Nhập giới hạn lượt dùng"
                    />
                  </label>
                )}

                <label>
                  Đơn tối thiểu (VND)
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={minOrderAmount}
                    onChange={(e) => setMinOrderAmount(readIntInput(e))}
                  />
                </label>
              </div>

              {discountType === 'PERCENT' && (
                <label>
                  Giới hạn lượt dùng (để trống = không giới hạn)
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={usageLimit}
                    onChange={(e) => setUsageLimit(readIntInput(e))}
                    placeholder="Nhập giới hạn lượt dùng"
                  />
                </label>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label>
                  Thời gian bắt đầu
                  <input
                    type="datetime-local"
                    required
                    value={startAt}
                    onChange={(e) => setStartAt(e.target.value)}
                  />
                </label>

                <label>
                  Thời gian kết thúc
                  <input
                    type="datetime-local"
                    required
                    value={endAt}
                    onChange={(e) => setEndAt(e.target.value)}
                  />
                </label>
              </div>

              {activeBranches.length > 0 && (
                <div>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                    Chi nhánh áp dụng (để trống = toàn chuỗi)
                  </span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    {activeBranches.map((b) => (
                      <label key={b.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 400, margin: 0 }}>
                        <input
                          type="checkbox"
                          checked={selectedBranchIds.includes(b.id)}
                          onChange={() => toggleBranch(b.id)}
                        />
                        {b.code} · {b.name}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <footer>
                <button type="button" className="ap-secondary" onClick={() => setEditing(null)}>Hủy</button>
                <button type="submit" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu mã'}</button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
