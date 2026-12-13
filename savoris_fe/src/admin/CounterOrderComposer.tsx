import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  CakeSlice,
  Calendar,
  Check,
  Clock,
  CupSoda,
  Flame,
  LayoutGrid,
  MessageSquarePlus,
  Minus,
  Pencil,
  Plus,
  ReceiptText,
  Salad,
  Search,
  ShoppingBag,
  StickyNote,
  Ticket,
  Trash2,
  Truck,
  UserRound,
  Utensils,
  UtensilsCrossed,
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
import { VN_PHONE_ERROR, isValidVnPhone, normalizeVnPhone } from '../lib/phone'
import { readIntInput } from '../lib/number-input'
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

function categoryIcon(name?: string) {
  const n = (name ?? '').toLowerCase()
  if (n.includes('khai vị') || n.includes('salad') || n.includes('gỏi')) return Salad
  if (n.includes('lẩu') || n.includes('nướng')) return Flame
  if (n.includes('tráng miệng') || n.includes('bánh') || n.includes('chè')) return CakeSlice
  if (n.includes('uống') || n.includes('trà') || n.includes('cà phê') || n.includes('nước')) return CupSoda
  if (n.includes('chính') || n.includes('cơm') || n.includes('phở') || n.includes('bún')) return UtensilsCrossed
  return Utensils
}

function categoryTone(categoryId?: number | null): string {
  const tones = ['tone-blue', 'tone-amber', 'tone-rose', 'tone-violet', 'tone-emerald', 'tone-sky']
  if (categoryId == null) return tones[0]
  return tones[Math.abs(categoryId) % tones.length]
}

function formatPosDate(d: Date): string {
  const days = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  return `${days[d.getDay()]}, ${dd}/${mm}/${d.getFullYear()}`
}

function formatPosTime(d: Date): string {
  const hh = String(d.getHours()).padStart(2, '0')
  const min = String(d.getMinutes()).padStart(2, '0')
  return `${hh}:${min}`
}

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

  const [now, setNow] = useState(() => new Date())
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
  const [showOrderNote, setShowOrderNote] = useState(false)

  // Customer & loyalty points
  const [customerPanelOpen, setCustomerPanelOpen] = useState(false)
  const [phone, setPhone] = useState('')
  const [customer, setCustomer] = useState<CustomerResponse | null>(null)
  const [customerNotFound, setCustomerNotFound] = useState(false)
  const [newCustomerName, setNewCustomerName] = useState('')
  const [pointsInput, setPointsInput] = useState('')
  const pointsToUse = Math.max(0, Math.min(customer?.points ?? 0, Number(pointsInput) || 0))

  // Promotion code
  const [promoCode, setPromoCode] = useState('')
  const [promoCheck, setPromoCheck] = useState<PromotionCheckResponse | null>(null)
  const [promoBusy, setPromoBusy] = useState(false)

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(id)
  }, [])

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

  const categoryNameById = useMemo(() => {
    const map = new Map<number, string>()
    for (const c of categories) {
      if (c.id != null && c.name) map.set(c.id, c.name)
    }
    return map
  }, [categories])

  const qtyByItem = useMemo(() => {
    const map = new Map<number, number>()
    for (const c of cart) map.set(c.menuItemId, c.quantity)
    return map
  }, [cart])

  const allSellableCount = useMemo(
    () =>
      menu.filter(
        (m) => showUnavailable || (m.available !== false && m.outOfStock !== true && m.takeawayAvailable !== false),
      ).length,
    [menu, showUnavailable],
  )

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
    if (!isValidVnPhone(phone)) {
      setError(VN_PHONE_ERROR)
      return
    }
    const cleanPhone = normalizeVnPhone(phone)
    setCustomerNotFound(false)
    setCustomer(null)
    setPointsInput('')
    setError('')
    try {
      const found = await get<CustomerResponse>(`/customers/by-phone?phone=${encodeURIComponent(cleanPhone)}`)
      setCustomer(found)
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setCustomerNotFound(true)
      else setError(e instanceof ApiError ? e.message : 'Không tra cứu được khách hàng')
    }
  }

  async function createCustomer() {
    if (busy || !newCustomerName.trim() || !phone.trim()) return
    if (!isValidVnPhone(phone)) {
      setError(VN_PHONE_ERROR)
      return
    }
    setBusy(true)
    setError('')
    try {
      const created = await post<CustomerResponse>('/customers', {
        fullName: newCustomerName.trim(),
        phone: normalizeVnPhone(phone),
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
      {error && (
        <div className="posc-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Ẩn thông báo lỗi"><X size={14} /></button>
        </div>
      )}

      <div className="posc-shell">
        {/* LEFT PANE: VISUAL POS MENU CATALOG */}
        <div className="posc-catalog">
          <header className="posc-catalog-bar">
            <div className="posc-catalog-bar-left">
              <button
                type="button"
                className="posc-circle-btn"
                onClick={onCancel}
                aria-label="Quay lại danh sách"
                title="Quay lại danh sách"
              >
                <ArrowLeft size={16} />
              </button>
              <div className="posc-datetime-pill">
                <span className="posc-dt-item">
                  <Calendar size={14} />
                  {formatPosDate(now)}
                </span>
                <span className="posc-dt-sep" aria-hidden="true">—</span>
                <span className="posc-dt-item">
                  <Clock size={14} />
                  {formatPosTime(now)}
                </span>
              </div>
              <span className="posc-branch-pill">{branchLabel}</span>
            </div>

            <button
              type="button"
              className="posc-close-pill"
              onClick={onCancel}
              aria-label="Đóng tạo đơn"
            >
              <span className="posc-close-dot" aria-hidden="true" />
              Đóng đơn
              <span className="posc-close-icon" aria-hidden="true"><X size={13} /></span>
            </button>
          </header>

          {/* CATEGORY CARDS ROW */}
          <div className="posc-cat-cards" role="tablist" aria-label="Danh mục thực đơn">
            <button
              type="button"
              role="tab"
              aria-selected={activeCat === 'ALL'}
              className={`posc-cat-card${activeCat === 'ALL' ? ' is-on' : ''}`}
              onClick={() => setActiveCat('ALL')}
            >
              <span className="posc-cat-icon" aria-hidden="true">
                <LayoutGrid size={17} />
              </span>
              <span className="posc-cat-name">Tất cả</span>
              <span className="posc-cat-count">{allSellableCount} món</span>
            </button>

            {visibleCategories.map((c) => {
              const Icon = categoryIcon(c.name)
              const count = categoryCounts.get(c.id!) ?? 0
              return (
                <button
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={activeCat === c.id}
                  className={`posc-cat-card${activeCat === c.id ? ' is-on' : ''}`}
                  onClick={() => setActiveCat(c.id!)}
                >
                  <span className="posc-cat-icon" aria-hidden="true">
                    <Icon size={17} />
                  </span>
                  <span className="posc-cat-name">{c.name}</span>
                  <span className="posc-cat-count">{count} món</span>
                </button>
              )
            })}
          </div>

          {/* SEARCH BAR + UNAVAILABLE TOGGLE */}
          <div className="posc-search-row">
            <label className="posc-search-pill">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm tên món, mã món…"
                aria-label="Tìm món tại quầy"
              />
              {query && (
                <button
                  type="button"
                  className="posc-search-clear"
                  aria-label="Xóa từ khóa"
                  onClick={() => setQuery('')}
                >
                  <X size={14} />
                </button>
              )}
              <span className="posc-search-ic" aria-hidden="true">
                <Search size={16} />
              </span>
            </label>

            <label className="posc-toggle-soldout">
              <input
                type="checkbox"
                checked={showUnavailable}
                onChange={(e) => setShowUnavailable(e.target.checked)}
              />
              <span>Hiện món tạm hết</span>
            </label>
          </div>

          {/* MENU ITEM CARDS GRID */}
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
                  const catName = (m.categoryId != null ? categoryNameById.get(m.categoryId) : undefined) || m.unit || 'Món ăn'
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
                        {qty > 0 && (
                          <span className="posc-qty-badge" aria-label={`Đã chọn ${qty}`}>
                            ×{qty}
                          </span>
                        )}
                        {unavailable && (
                          <span className="posc-soldout-mask">
                            {m.takeawayAvailable === false ? 'CHỈ TẠI BÀN' : 'HẾT MÓN'}
                          </span>
                        )}
                      </div>
                      <div className="posc-dish-info">
                        <strong className="posc-dish-name">{m.name}</strong>
                        <div className="posc-dish-bottom">
                          <span className={`posc-dish-tag ${categoryTone(m.categoryId)}`}>
                            {catName}
                          </span>
                          <span className="posc-dish-price posc-num">{vnd(m.price)}</span>
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT PANE: LIVE RECEIPT / ORDER PANEL */}
        <aside className="posc-receipt" aria-label="Hóa đơn đang tạo">
          {/* RECEIPT HEADER */}
          <div className="posc-receipt-head">
            <button
              type="button"
              className={`posc-circle-btn${cart.length > 0 ? ' has-items' : ''}`}
              onClick={() => {
                if (cart.length > 0) {
                  setCart([])
                  setPromoCheck(null)
                  setEditingNoteId(null)
                }
              }}
              disabled={cart.length === 0}
              title={cart.length > 0 ? 'Xóa toàn bộ giỏ hàng' : 'Đơn hàng mới'}
              aria-label={cart.length > 0 ? 'Xóa giỏ hàng' : 'Đơn hàng mới'}
            >
              {cart.length > 0 ? <Trash2 size={15} /> : <ReceiptText size={16} />}
            </button>

            <div className="posc-receipt-title">
              <h2>{customer ? (customer.fullName || customer.phone) : 'Khách lẻ tại quầy'}</h2>
              <span>
                {customer
                  ? `${customer.phone} · ${customer.points ?? 0} điểm`
                  : `Đơn mới · ${cart.length} món (${totalQty} phần)`}
              </span>
            </div>

            {canManageCustomer ? (
              <button
                type="button"
                className={`posc-circle-btn${customerPanelOpen || customer ? ' is-active' : ''}`}
                onClick={() => setCustomerPanelOpen((v) => !v)}
                title="Tra cứu hoặc tạo khách hàng thành viên"
                aria-label="Thông tin khách hàng"
                aria-expanded={customerPanelOpen}
              >
                <Pencil size={15} />
              </button>
            ) : (
              <span className="posc-circle-spacer" aria-hidden="true" />
            )}
          </div>

          {/* ORDER TYPE & CUSTOMER QUICK PILLS */}
          <div className="posc-receipt-controls">
            <div className="posc-type-switch" role="radiogroup" aria-label="Loại đơn tại quầy">
              <button
                type="button"
                role="radio"
                aria-checked={orderType === 'TAKEAWAY'}
                className={orderType === 'TAKEAWAY' ? 'is-on' : ''}
                onClick={() => setOrderType('TAKEAWAY')}
              >
                <ShoppingBag size={14} />
                Mang về
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={orderType === 'DELIVERY'}
                className={orderType === 'DELIVERY' ? 'is-on' : ''}
                onClick={() => setOrderType('DELIVERY')}
              >
                <Truck size={14} />
                Giao hàng
              </button>
            </div>
          </div>

          {/* COLLAPSIBLE CUSTOMER LOOKUP / LOYALTY PANEL */}
          {canManageCustomer && (customerPanelOpen || customer || customerNotFound) && (
            <div className="posc-customer-box">
              {customer ? (
                <div className="posc-customer-chip">
                  <div className="posc-customer-chip-info">
                    <UserRound size={15} />
                    <div>
                      <strong>{customer.fullName ?? customer.phone}</strong>
                      <small>{customer.phone} · {customer.points ?? 0} điểm</small>
                    </div>
                  </div>
                  <div className="posc-customer-chip-actions">
                    {(customer.points ?? 0) > 0 && (
                      <label className="posc-points-field">
                        <span>Điểm</span>
                        <input
                          type="number"
                          min={0}
                          max={customer.points}
                          placeholder="0"
                          value={pointsInput}
                          onChange={(e) =>
                            setPointsInput(readIntInput(e, { max: customer.points ?? 0 }))
                          }
                        />
                      </label>
                    )}
                    <button
                      type="button"
                      className="posc-link-btn"
                      onClick={() => { setCustomer(null); setPointsInput(''); setPhone('') }}
                    >
                      Đổi
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="posc-inline-control">
                    <UserRound size={15} className="posc-extra-icon" />
                    <input
                      type="tel"
                      inputMode="tel"
                      maxLength={15}
                      value={phone}
                      onChange={(e) => { setPhone(e.target.value); setCustomerNotFound(false) }}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void lookupCustomer() } }}
                      placeholder="SĐT khách thành viên (tích điểm)…"
                      aria-label="Số điện thoại khách hàng"
                    />
                    <button
                      type="button"
                      className="ap-secondary posc-mini-btn"
                      disabled={!phone.trim()}
                      onClick={() => void lookupCustomer()}
                    >
                      Tra cứu
                    </button>
                  </div>
                  {customerNotFound && (
                    <div className="posc-inline-control posc-new-customer">
                      <input
                        value={newCustomerName}
                        onChange={(e) => setNewCustomerName(e.target.value)}
                        placeholder="Khách mới — nhập họ tên để tạo nhanh…"
                        aria-label="Họ tên khách hàng mới"
                      />
                      <button
                        type="button"
                        className="ap-secondary posc-mini-btn"
                        disabled={!newCustomerName.trim() || busy}
                        onClick={() => void createCustomer()}
                      >
                        Tạo khách
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* CART ITEMS LIST */}
          <div className="posc-cart-body">
            {cart.length === 0 ? (
              <div className="posc-cart-empty">
                <p className="posc-cart-empty-title">Chưa có món nào được chọn</p>
                <div className="posc-cart-empty-rule" aria-hidden="true" />
                <span className="posc-cart-empty-hint">
                  Chạm vào món ăn bên trái để thêm nhanh vào hóa đơn.
                </span>
              </div>
            ) : (
              <ul className="posc-cart-list">
                {cart.map((c) => {
                  const noteOpen = editingNoteId === c.menuItemId
                  return (
                    <li key={c.menuItemId} className={`posc-cart-item${noteOpen ? ' is-note-open' : ''}`}>
                      <div className="posc-cart-item-row">
                        <div className="posc-line-thumb">
                          <DishCardPhoto src={c.imageUrl} name={c.name} />
                        </div>

                        <div className="posc-line-info">
                          <div className="posc-line-top">
                            <strong>{c.name}</strong>
                            <span className="posc-line-total posc-num">{vnd(c.price * c.quantity)}</span>
                          </div>

                          <div className="posc-line-sub">
                            <span className="posc-line-unit-price posc-num">
                              {vnd(c.price)} / {c.unit || 'Phần'}
                            </span>
                            <div className="posc-line-controls">
                              <div className="posc-qty">
                                <button
                                  type="button"
                                  aria-label={`Giảm ${c.name}`}
                                  onClick={() => changeQty(c.menuItemId, -1)}
                                >
                                  <Minus size={12} />
                                </button>
                                <span>{c.quantity}</span>
                                <button
                                  type="button"
                                  aria-label={`Tăng ${c.name}`}
                                  onClick={() => changeQty(c.menuItemId, 1)}
                                >
                                  <Plus size={12} />
                                </button>
                              </div>
                              <button
                                type="button"
                                className="posc-del-btn"
                                aria-label={`Xóa ${c.name}`}
                                onClick={() => removeLine(c.menuItemId)}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>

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
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          {/* RECEIPT FOOTER: TOTALS + PROMO/NOTE + PLACE ORDER CTA */}
          <div className="posc-receipt-footer">
            <div className="posc-receipt-tear" aria-hidden="true" />

            <div className="posc-totals">
              <div className="posc-sum-row">
                <span>Tạm tính ({totalQty} phần)</span>
                <span className="posc-num">{vnd(subtotal)}</span>
              </div>
              {promoDiscount > 0 && (
                <div className="posc-sum-row is-discount">
                  <span>Khuyến mãi ({promoCheck?.name})</span>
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
                <span>Tự tính khi tạo đơn</span>
              </div>

              <div className="posc-total-divider" aria-hidden="true" />

              <div className="posc-grand-row">
                <span>TỔNG CỘNG</span>
                <strong className="posc-grand-val posc-num">{vnd(netBeforeVat)}</strong>
              </div>
            </div>

            {promoCheck && (
              <div className="posc-promo-ok">
                <Check size={14} /> Đã áp mã <strong>{promoCheck.name}</strong>: giảm {vnd(promoCheck.discount)}
              </div>
            )}

            <div className="posc-footer-pills">
              {canApplyDiscount && (
                <div className="posc-promo-pill">
                  <input
                    value={promoCode}
                    onChange={(e) => { setPromoCode(e.target.value.toUpperCase()); setPromoCheck(null) }}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void verifyPromo() } }}
                    placeholder="Mã khuyến mãi…"
                    aria-label="Mã khuyến mãi"
                  />
                  <button
                    type="button"
                    className="posc-promo-apply"
                    disabled={!promoCode.trim() || subtotal <= 0 || promoBusy}
                    onClick={() => void verifyPromo()}
                    title="Áp dụng mã khuyến mãi"
                  >
                    {promoBusy ? '…' : <Ticket size={15} />}
                  </button>
                </div>
              )}

              <button
                type="button"
                className={`posc-note-pill-btn${showOrderNote || notes.trim() ? ' is-on' : ''}`}
                onClick={() => setShowOrderNote((v) => !v)}
              >
                <StickyNote size={14} />
                {notes.trim() ? 'Đã có ghi chú' : 'Ghi chú đơn'}
              </button>
            </div>

            {showOrderNote && (
              <input
                className="posc-order-note"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ghi chú chung của đơn (VD: lấy đũa muỗng, giao sảnh…)"
                aria-label="Ghi chú đơn mang về"
              />
            )}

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
        </aside>
      </div>
    </section>
  )
}
