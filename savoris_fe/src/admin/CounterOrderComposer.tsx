import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  Check,
  MessageSquarePlus,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Ticket,
  Trash2,
  Truck,
  UserRound,
  Wallet,
  X,
} from 'lucide-react'
import { ApiError, get, post } from '../api/client'
import type {
  BranchMenuItemResponse,
  CustomerResponse,
  MenuCategoryResponse,
  OrderResponse,
  PromotionCheckResponse,
} from '../api/types'
import { useAuth } from '../auth'
import { useToast } from '../components/Toast'
import { vnd } from './shared'
import './counter-composer.css'

interface CartLine {
  menuItemId: number
  name: string
  unit?: string
  imageUrl?: string
  price: number
  quantity: number
  notes: string
  allergyNote: string
}

const NOTE_PRESETS = ['Ít cay', 'Không hành', 'Không đá', 'Đóng riêng', 'Ít đường']

function DishCardPhoto({ src, name }: { src?: string | null; name?: string }) {
  const [broken, setBroken] = useState(false)
  if (src && !broken) {
    return (
      <img
        className="posc-dish-img"
        src={src}
        alt=""
        loading="lazy"
        onError={() => setBroken(true)}
      />
    )
  }
  return (
    <div className="posc-dish-placeholder" aria-hidden="true">
      <span>{(name ?? 'M').trim().charAt(0).toUpperCase()}</span>
    </div>
  )
}

export function CounterOrderComposer({
  branchId,
  onCancel,
  onCreated,
}: {
  branchId: number
  onCancel: () => void
  onCreated: (order: OrderResponse) => Promise<void>
}) {
  const { branches, can } = useAuth()
  const toast = useToast()
  const canManageCustomer = typeof can === 'function' ? can('CUSTOMER_MANAGE') : true
  const canApplyDiscount = typeof can === 'function' ? can('DISCOUNT_APPLY') : true

  const [orderType, setOrderType] = useState<'TAKEAWAY' | 'DELIVERY'>('TAKEAWAY')
  const [menu, setMenu] = useState<BranchMenuItemResponse[]>([])
  const [categories, setCategories] = useState<MenuCategoryResponse[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [activeCat, setActiveCat] = useState<number | 'ALL'>('ALL')
  const [showUnavailable, setShowUnavailable] = useState(false)

  const [cart, setCart] = useState<CartLine[]>([])
  const [editingNoteId, setEditingNoteId] = useState<number | null>(null)
  const [notes, setNotes] = useState('')

  // Customer & loyalty points
  const [phone, setPhone] = useState('')
  const [customer, setCustomer] = useState<CustomerResponse | null>(null)
  const [customerNotFound, setCustomerNotFound] = useState(false)
  const [newCustomerName, setNewCustomerName] = useState('')
  const [pointsToUse, setPointsToUse] = useState(0)

  // Promotion code
  const [promoCode, setPromoCode] = useState('')
  const [promoCheck, setPromoCheck] = useState<PromotionCheckResponse | null>(null)
  const [promoBusy, setPromoBusy] = useState(false)

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    Promise.all([
      get<BranchMenuItemResponse[]>(`/branches/${branchId}/menu`).catch(() => [] as BranchMenuItemResponse[]),
      get<MenuCategoryResponse[]>('/menu-categories/search?q=').catch(() => [] as MenuCategoryResponse[]),
    ])
      .then(([rows, cats]) => {
        if (!active) return
        setMenu(Array.isArray(rows) ? rows : [])
        const activeCats = (Array.isArray(cats) ? cats : [])
          .filter((c) => c.isActive !== false)
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
        setCategories(activeCats)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [branchId])

  const branchLabel = useMemo(() => {
    const b = branches.find((x) => x.id === branchId)
    return b ? `${b.code} · ${b.name}` : `Chi nhánh #${branchId}`
  }, [branches, branchId])

  const qtyByItem = useMemo(() => {
    const map = new Map<number, number>()
    for (const c of cart) map.set(c.menuItemId, c.quantity)
    return map
  }, [cart])

  const categoryCounts = useMemo(() => {
    const counts = new Map<number, number>()
    for (const m of menu) {
      if (!showUnavailable && (m.available === false || m.outOfStock === true || m.takeawayAvailable === false)) continue
      if (m.categoryId != null) counts.set(m.categoryId, (counts.get(m.categoryId) ?? 0) + 1)
    }
    return counts
  }, [menu, showUnavailable])

  const visibleCategories = useMemo(
    () => categories.filter((c) => c.id != null && (categoryCounts.get(c.id) ?? 0) > 0),
    [categories, categoryCounts],
  )

  const filteredMenu = useMemo(() => {
    const q = query.trim().toLowerCase()
    return menu.filter((m) => {
      const sellable = m.available !== false && m.outOfStock !== true && m.takeawayAvailable !== false
      if (!showUnavailable && !sellable) return false
      if (activeCat !== 'ALL' && m.categoryId !== activeCat) return false
      if (!q) return true
      return (m.name ?? '').toLowerCase().includes(q) || (m.code ?? '').toLowerCase().includes(q)
    })
  }, [menu, query, activeCat, showUnavailable])

  function addItem(m: BranchMenuItemResponse) {
    if (!m.menuItemId) return
    if (m.available === false || m.outOfStock === true || m.takeawayAvailable === false) return
    setCart((prev) => {
      const hit = prev.find((x) => x.menuItemId === m.menuItemId)
      if (hit) return prev.map((x) => x.menuItemId === m.menuItemId ? { ...x, quantity: x.quantity + 1 } : x)
      return [
        ...prev,
        {
          menuItemId: m.menuItemId!,
          name: m.name ?? `Món #${m.menuItemId}`,
          unit: m.unit,
          imageUrl: m.imageUrl,
          price: m.price ?? 0,
          quantity: 1,
          notes: '',
          allergyNote: '',
        },
      ]
    })
    setPromoCheck(null)
  }

  function changeQty(menuItemId: number, delta: number) {
    setCart((prev) =>
      prev
        .map((x) => x.menuItemId === menuItemId ? { ...x, quantity: x.quantity + delta } : x)
        .filter((x) => x.quantity > 0),
    )
    setPromoCheck(null)
  }

  function removeLine(menuItemId: number) {
    setCart((prev) => prev.filter((x) => x.menuItemId !== menuItemId))
    if (editingNoteId === menuItemId) setEditingNoteId(null)
    setPromoCheck(null)
  }

  function updateLine(menuItemId: number, patch: Partial<Pick<CartLine, 'notes' | 'allergyNote'>>) {
    setCart((prev) => prev.map((x) => x.menuItemId === menuItemId ? { ...x, ...patch } : x))
  }

  const totalQty = cart.reduce((s, i) => s + i.quantity, 0)
  const subtotal = cart.reduce((s, i) => s + i.price * i.quantity, 0)
  const promoDiscount = promoCheck?.discount ?? 0
  const pointsDiscount = pointsToUse * 1000
  const netBeforeVat = Math.max(0, subtotal - promoDiscount - pointsDiscount)

  async function lookupCustomer() {
    if (!phone.trim()) return
    setCustomerNotFound(false)
    setCustomer(null)
    setPointsToUse(0)
    setError('')
    try {
      const found = await get<CustomerResponse>(`/customers/by-phone?phone=${encodeURIComponent(phone.trim())}`)
      setCustomer(found)
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setCustomerNotFound(true)
      else setError(e instanceof ApiError ? e.message : 'Không tra cứu được khách hàng')
    }
  }

  async function createCustomer() {
    if (!newCustomerName.trim() || !phone.trim()) return
    setBusy(true)
    setError('')
    try {
      const created = await post<CustomerResponse>('/customers', {
        fullName: newCustomerName.trim(),
        phone: phone.trim(),
      })
      setCustomer(created)
      setCustomerNotFound(false)
      setNewCustomerName('')
      toast(`Đã tạo khách hàng ${created.fullName}`)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không tạo được khách hàng')
    } finally {
      setBusy(false)
    }
  }

  async function verifyPromo() {
    if (!promoCode.trim() || subtotal <= 0) return
    setPromoBusy(true)
    setPromoCheck(null)
    setError('')
    try {
      const res = await get<PromotionCheckResponse>(
        `/promotions/check?code=${encodeURIComponent(promoCode.trim())}&branchId=${branchId}&orderAmount=${subtotal}`,
      )
      setPromoCheck(res)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Mã khuyến mãi không áp dụng được')
    } finally {
      setPromoBusy(false)
    }
  }

  async function submit() {
    if (busy || cart.length === 0) return
    setBusy(true)
    setError('')
    try {
      const created = await post<OrderResponse>('/orders', {
        branchId,
        orderType,
        ...(customer?.id ? { customerId: customer.id } : {}),
        ...(promoCheck && promoCode.trim() ? { promotionCode: promoCode.trim() } : {}),
        ...(customer?.id && pointsToUse > 0 ? { pointsToUse } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        items: cart.map((i) => ({
          menuItemId: i.menuItemId,
          quantity: i.quantity,
          ...(i.notes.trim() ? { notes: i.notes.trim() } : {}),
          ...(i.allergyNote.trim() ? { allergyNote: i.allergyNote.trim() } : {}),
        })),
      })
      toast(`Đã tạo đơn ${orderType === 'TAKEAWAY' ? 'mang về' : 'giao hàng'} ${created.code} — chọn phương thức để thu tiền`)
      await onCreated(created)
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Không tạo được đơn tại quầy'
      setError(msg)
      toast(msg, true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="posc-workspace" aria-label="Tạo đơn mang về tại quầy">
      <header className="posc-topbar">
        <div className="posc-topbar-left">
          <button type="button" className="ap-secondary posc-back-btn" onClick={onCancel}>
            <ArrowLeft size={15} /> Quay lại danh sách
          </button>
          <div className="posc-title-group">
            <h2>Tạo đơn tại quầy</h2>
            <span className="posc-branch-pill">{branchLabel}</span>
          </div>
        </div>
        <div className="posc-topbar-right">
          <div className="ad-seg" role="radiogroup" aria-label="Loại đơn tại quầy">
            <button
              type="button"
              role="radio"
              aria-checked={orderType === 'TAKEAWAY'}
              className={orderType === 'TAKEAWAY' ? 'is-on' : ''}
              onClick={() => setOrderType('TAKEAWAY')}
            >
              <ShoppingBag size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} />
              Mang về
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={orderType === 'DELIVERY'}
              className={orderType === 'DELIVERY' ? 'is-on' : ''}
              onClick={() => setOrderType('DELIVERY')}
            >
              <Truck size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} />
              Giao hàng
            </button>
          </div>
          <button type="button" className="ap-secondary" onClick={onCancel} aria-label="Đóng tạo đơn">
            <X size={15} /> Đóng
          </button>
        </div>
      </header>

      {error && (
        <div className="posc-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Ẩn thông báo lỗi"><X size={14} /></button>
        </div>
      )}

      <div className="posc-grid">
        {/* LEFT COLUMN: LIVE ORDER BILL TABLE */}
        <div className="posc-bill">
          <div className="posc-bill-head">
            <div className="posc-bill-meta">
              <span className={`posc-type-badge ${orderType === 'DELIVERY' ? 'is-delivery' : 'is-takeaway'}`}>
                {orderType === 'TAKEAWAY' ? 'MANG VỀ' : 'GIAO HÀNG'}
              </span>
              <strong>{cart.length} món · {totalQty} phần</strong>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                className="ap-text-button posc-clear-btn"
                onClick={() => { setCart([]); setPromoCheck(null); setEditingNoteId(null) }}
              >
                <Trash2 size={14} /> Xóa giỏ
              </button>
            )}
          </div>

          <div className="posc-bill-body">
            {cart.length === 0 ? (
              <div className="posc-empty">
                <ShoppingBag size={36} strokeWidth={1.5} />
                <strong>Chưa có món nào trong đơn</strong>
                <p>Chạm vào hình món ăn ở thực đơn bên phải để thêm nhanh vào hóa đơn.</p>
              </div>
            ) : (
              <table className="posc-table">
                <thead>
                  <tr>
                    <th>Món ăn</th>
                    <th className="is-center">ĐVT</th>
                    <th className="is-center">SL</th>
                    <th className="is-right">Đơn giá</th>
                    <th className="is-right">Thành tiền</th>
                    <th aria-label="Xóa" />
                  </tr>
                </thead>
                <tbody>
                  {cart.map((c) => {
                    const noteOpen = editingNoteId === c.menuItemId
                    return (
                      <tr key={c.menuItemId} className={noteOpen ? 'is-note-open' : ''}>
                        <td colSpan={noteOpen ? 1 : 1} className="posc-td-dish">
                          <div className="posc-line-main">
                            <div className="posc-line-thumb">
                              <DishCardPhoto src={c.imageUrl} name={c.name} />
                            </div>
                            <div className="posc-line-info">
                              <strong>{c.name}</strong>
                              <button
                                type="button"
                                className={`posc-note-trigger${c.notes || c.allergyNote ? ' has-note' : ''}`}
                                onClick={() => setEditingNoteId(noteOpen ? null : c.menuItemId)}
                              >
                                <MessageSquarePlus size={12} />
                                {c.notes || c.allergyNote
                                  ? [c.notes, c.allergyNote ? `Dị ứng: ${c.allergyNote}` : ''].filter(Boolean).join(' · ')
                                  : 'Ghi chú món'}
                              </button>
                            </div>
                          </div>
                          {noteOpen && (
                            <div className="posc-inline-note">
                              <div className="posc-note-chips">
                                {NOTE_PRESETS.map((preset) => (
                                  <button
                                    key={preset}
                                    type="button"
                                    className={c.notes === preset ? 'is-on' : ''}
                                    onClick={() => updateLine(c.menuItemId, { notes: c.notes === preset ? '' : preset })}
                                  >
                                    {preset}
                                  </button>
                                ))}
                              </div>
                              <input
                                value={c.notes}
                                maxLength={240}
                                placeholder="Ghi chú chế biến cho bếp…"
                                aria-label={`Ghi chú ${c.name}`}
                                onChange={(e) => updateLine(c.menuItemId, { notes: e.target.value })}
                              />
                              <input
                                value={c.allergyNote}
                                maxLength={255}
                                placeholder="Lưu ý dị ứng (hiển thị nổi bật tại bếp)…"
                                aria-label={`Dị ứng ${c.name}`}
                                onChange={(e) => updateLine(c.menuItemId, { allergyNote: e.target.value })}
                              />
                            </div>
                          )}
                        </td>
                        <td className="is-center posc-td-unit">
                          <span>{c.unit || 'Phần'}</span>
                        </td>
                        <td className="is-center">
                          <div className="posc-qty">
                            <button type="button" aria-label={`Giảm ${c.name}`} onClick={() => changeQty(c.menuItemId, -1)}>
                              <Minus size={13} />
                            </button>
                            <span>{c.quantity}</span>
                            <button type="button" aria-label={`Tăng ${c.name}`} onClick={() => changeQty(c.menuItemId, 1)}>
                              <Plus size={13} />
                            </button>
                          </div>
                        </td>
                        <td className="is-right posc-num">{vnd(c.price)}</td>
                        <td className="is-right posc-num posc-line-total">{vnd(c.price * c.quantity)}</td>
                        <td className="is-center">
                          <button
                            type="button"
                            className="posc-del-btn"
                            aria-label={`Xóa ${c.name}`}
                            onClick={() => removeLine(c.menuItemId)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* CUSTOMER, PROMOTION & ORDER NOTES */}
          <div className="posc-extras">
            {canManageCustomer && (
              <div className="posc-extra-row">
                <UserRound size={15} className="posc-extra-icon" />
                {customer ? (
                  <div className="posc-customer-chip">
                    <span>
                      <strong>{customer.fullName ?? customer.phone}</strong>
                      <small>{customer.phone} · {customer.points ?? 0} điểm</small>
                    </span>
                    {(customer.points ?? 0) > 0 && (
                      <label className="posc-points-field">
                        Dùng điểm
                        <input
                          type="number"
                          min={0}
                          max={customer.points}
                          value={pointsToUse}
                          onChange={(e) => setPointsToUse(Math.max(0, Math.min(customer.points ?? 0, Number(e.target.value) || 0)))}
                        />
                      </label>
                    )}
                    <button
                      type="button"
                      className="ap-text-button"
                      onClick={() => { setCustomer(null); setPointsToUse(0); setPhone('') }}
                    >
                      Đổi
                    </button>
                  </div>
                ) : (
                  <div className="posc-inline-control">
                    <input
                      inputMode="tel"
                      value={phone}
                      onChange={(e) => { setPhone(e.target.value); setCustomerNotFound(false) }}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void lookupCustomer() } }}
                      placeholder="SĐT khách thành viên (tích điểm)…"
                      aria-label="Số điện thoại khách hàng"
                    />
                    <button type="button" className="ap-secondary" disabled={!phone.trim()} onClick={() => void lookupCustomer()}>
                      Tra cứu
                    </button>
                  </div>
                )}
              </div>
            )}

            {canManageCustomer && customerNotFound && (
              <div className="posc-extra-row posc-new-customer">
                <input
                  value={newCustomerName}
                  onChange={(e) => setNewCustomerName(e.target.value)}
                  placeholder="Khách mới — nhập họ tên để tạo nhanh…"
                  aria-label="Họ tên khách hàng mới"
                />
                <button type="button" className="ap-secondary" disabled={!newCustomerName.trim() || busy} onClick={() => void createCustomer()}>
                  Tạo khách
                </button>
              </div>
            )}

            <div className="posc-extra-split">
              {canApplyDiscount && (
                <div className="posc-inline-control">
                  <Ticket size={15} className="posc-extra-icon" />
                  <input
                    value={promoCode}
                    onChange={(e) => { setPromoCode(e.target.value.toUpperCase()); setPromoCheck(null) }}
                    placeholder="Mã khuyến mãi…"
                    aria-label="Mã khuyến mãi"
                  />
                  <button
                    type="button"
                    className="ap-secondary"
                    disabled={!promoCode.trim() || subtotal <= 0 || promoBusy}
                    onClick={() => void verifyPromo()}
                  >
                    {promoBusy ? '…' : 'Áp mã'}
                  </button>
                </div>
              )}
              <input
                className="posc-order-note"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ghi chú chung của đơn (VD: lấy đũa muỗng, giao sảnh…)"
                aria-label="Ghi chú đơn mang về"
              />
            </div>

            {promoCheck && (
              <div className="posc-promo-ok">
                <Check size={14} /> Đã áp mã <strong>{promoCheck.name}</strong>: giảm {vnd(promoCheck.discount)}
              </div>
            )}
          </div>

          {/* FINANCIAL SUMMARY + PRIMARY ACTIONS */}
          <div className="posc-summary">
            <div className="posc-sum-row">
              <span>Tổng tiền món ({totalQty} phần)</span>
              <strong className="posc-num">{vnd(subtotal)}</strong>
            </div>
            {promoDiscount > 0 && (
              <div className="posc-sum-row is-discount">
                <span>Mã khuyến mãi ({promoCheck?.name})</span>
                <span className="posc-num">−{vnd(promoDiscount)}</span>
              </div>
            )}
            {pointsDiscount > 0 && (
              <div className="posc-sum-row is-discount">
                <span>Điểm thành viên ({pointsToUse} điểm)</span>
                <span className="posc-num">−{vnd(pointsDiscount)}</span>
              </div>
            )}
            <div className="posc-sum-row is-muted">
              <span>Thuế VAT</span>
              <span>Hệ thống tự tính khi tạo đơn</span>
            </div>
            <div className="posc-grand-row">
              <span>Tạm tính (chưa VAT)</span>
              <span className="posc-grand-pill">{vnd(netBeforeVat)}</span>
            </div>

            <div className="posc-actions">
              <button type="button" className="ap-secondary posc-cancel-btn" onClick={onCancel}>
                Hủy
              </button>
              <button
                type="button"
                className="posc-submit-btn"
                disabled={busy || cart.length === 0}
                onClick={() => void submit()}
              >
                <Wallet size={17} />
                {busy ? 'Đang tạo đơn…' : 'Tạo đơn & Chuyển sang thu tiền'}
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: VISUAL PHOTO MENU GRID */}
        <div className="posc-menu">
          <div className="posc-menu-tools">
            <label className="posc-search">
              <Search size={16} aria-hidden="true" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm tên món, mã món…"
                aria-label="Tìm món tại quầy"
              />
              {query && (
                <button type="button" className="posc-search-clear" aria-label="Xóa từ khóa" onClick={() => setQuery('')}>
                  <X size={14} />
                </button>
              )}
            </label>
            <label className="posc-toggle-soldout">
              <input
                type="checkbox"
                checked={showUnavailable}
                onChange={(e) => setShowUnavailable(e.target.checked)}
              />
              Hiện món tạm hết
            </label>
          </div>

          <div className="posc-cats" role="tablist" aria-label="Danh mục thực đơn">
            <button
              type="button"
              role="tab"
              aria-selected={activeCat === 'ALL'}
              className={activeCat === 'ALL' ? 'is-on' : ''}
              onClick={() => setActiveCat('ALL')}
            >
              Tất cả
              <span>{menu.filter((m) => showUnavailable || (m.available !== false && m.outOfStock !== true && m.takeawayAvailable !== false)).length}</span>
            </button>
            {visibleCategories.map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={activeCat === c.id}
                className={activeCat === c.id ? 'is-on' : ''}
                onClick={() => setActiveCat(c.id!)}
              >
                {c.name}
                <span>{categoryCounts.get(c.id!) ?? 0}</span>
              </button>
            ))}
          </div>

          <div className="posc-menu-scroll">
            {loading ? (
              <div className="posc-empty">Đang tải thực đơn chi nhánh…</div>
            ) : filteredMenu.length === 0 ? (
              <div className="posc-empty">Không có món mang về phù hợp với bộ lọc.</div>
            ) : (
              <div className="posc-dish-grid">
                {filteredMenu.map((m) => {
                  const qty = qtyByItem.get(m.menuItemId!) ?? 0
                  const unavailable = m.available === false || m.outOfStock === true || m.takeawayAvailable === false
                  return (
                    <button
                      key={m.menuItemId}
                      type="button"
                      disabled={unavailable}
                      className={`posc-dish-card${qty > 0 ? ' is-selected' : ''}${unavailable ? ' is-disabled' : ''}`}
                      onClick={() => addItem(m)}
                    >
                      <div className="posc-dish-media">
                        <DishCardPhoto src={m.imageUrl} name={m.name} />
                        <span className="posc-price-badge">{vnd(m.price)}</span>
                        {qty > 0 && <span className="posc-qty-badge" aria-label={`Đã chọn ${qty}`}>×{qty}</span>}
                        {unavailable && (
                          <span className="posc-soldout-mask">
                            {m.takeawayAvailable === false ? 'CHỈ TẠI BÀN' : 'HẾT MÓN'}
                          </span>
                        )}
                      </div>
                      <div className="posc-dish-footer">
                        <strong className="posc-dish-name">{m.name}</strong>
                        <span className="posc-dish-meta">{m.unit || 'Phần'}{m.code ? ` · ${m.code}` : ''}</span>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
