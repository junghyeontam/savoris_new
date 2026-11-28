import {
  AlertCircle,
  ArrowLeft,
  Award,
  CheckCircle2,
  Clock,
  Landmark,
  MapPin,
  Minus,
  Plus,
  Search,
  Send,
  ShoppingBag,
  Tag,
  Trash2,
  User,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ApiError, get, post } from '../api/client'
import {
  getCustomerSession,
  onCustomerSessionChange,
  placeCustomerTakeawayOrder,
  type CustomerSession,
} from '../api/customer-client'
import { branchLabel, formatBranchAddress } from '../api/site'
import type {
  BranchMenuItemResponse,
  GuestTableResponse,
  PromotionCheckResponse,
  PublicBranchResponse,
  TakeawayEstimateResponse,
  WebTakeawayResponse,
} from '../api/types'
import { Empty, ErrorNotice, Loading } from '../components/Feedback'
import { WebsiteFooter, WebsiteHeader } from '../components/site/RestaurantWebsite'
import '../components/site/takeaway-site.css'
import { findWebsiteBranch } from '../content/website'
import { cloudinaryDeliveryUrl } from '../lib/cloudinary'
import { money } from '../lib/format'
import { applySeo } from '../lib/seo'
import {
  addItemToCart,
  branchSlugOf,
  cartTotals,
  clearTakeawayCart,
  getTakeawayCart,
  removeCartItem,
  setCartMeta,
  syncCartWithBranchMenu,
  toCartBranch,
  updateCartItemNotes,
  updateCartItemQty,
  useTakeawayCart,
} from '../lib/takeaway-cart'
import { rememberTakeaway } from '../lib/takeaway-memory'
import { useData } from '../lib/useData'

const POINT_VALUE = 1000

function makeIdempotencyKey() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `wt-${crypto.randomUUID()}`
  }
  return `wt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function toLocalDateTimeInput(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function Takeaway() {
  const { branchSlug } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const cart = useTakeawayCart()

  const branches = useData(() => get<PublicBranchResponse[]>('/public/branches'), [], 30000)
  const [pickingBranch, setPickingBranch] = useState(false)
  const [selectedBranchId, setSelectedBranchId] = useState<number | null>(() => cart.branch?.id ?? null)

  useEffect(() => {
    applySeo({
      title: 'Đặt món mang về | Savoris',
      description: 'Đặt món mang về trực tuyến tại hệ thống nhà hàng Savoris — chọn chi nhánh, giữ món trong giỏ hàng và nhận món đúng giờ.',
    })
  }, [])

  const legacySlug = branchSlug?.toLowerCase() === 'tay-ho'
    ? 'hang-giay'
    : branchSlug?.toLowerCase() === 'long-bien'
      ? 'hang-ma'
      : branchSlug?.toLowerCase()

  const branchFromUrl = useMemo(() => {
    if (!branchSlug || !branches.data) return undefined
    const key = branchSlug.toLowerCase()
    const mappedCode = findWebsiteBranch(key)?.code?.toLowerCase()
    return branches.data.find(
      (b) =>
        b.slug?.toLowerCase() === legacySlug ||
        branchSlugOf(b) === key ||
        (b.code && b.code.toLowerCase() === key) ||
        (mappedCode && b.code && b.code.toLowerCase() === mappedCode),
    )
  }, [branchSlug, legacySlug, branches.data])

  const activeBranch = useMemo(() => {
    if (!branches.data) return undefined
    if (branchFromUrl) return branchFromUrl
    if (selectedBranchId) return branches.data.find((b) => b.id === selectedBranchId)
    if (cart.branch?.id) return branches.data.find((b) => b.id === cart.branch?.id)
    return undefined
  }, [branches.data, branchFromUrl, selectedBranchId, cart.branch?.id])

  useEffect(() => {
    if (branchFromUrl?.id) {
      setSelectedBranchId(branchFromUrl.id)
      setPickingBranch(false)
    }
  }, [branchFromUrl?.id])

  function chooseBranch(b: PublicBranchResponse) {
    if (!b.id) return
    setSelectedBranchId(b.id)
    setPickingBranch(false)
    navigate(`/mang-ve/${branchSlugOf(b)}`)
  }

  const preselectDishId = Number(searchParams.get('mon')) || null

  return (
    <div className="sv-site svt-page">
      <WebsiteHeader />
      <main id="sv-main" className="svt-main">
        <div className="svt-shell">
          <div className="svt-hero">
            <div>
              <span className="svt-kicker">SAVORIS — TAKEAWAY</span>
              <h1>Đặt món <em>mang về.</em></h1>
              <p>Chọn chi nhánh nhận món, điều chỉnh giỏ hàng và đặt giờ đến lấy — không phụ thu giao hàng.</p>
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Link to="/thuc-don" className="svt-btn svt-btn--outline">
                <ArrowLeft size={14} /> Xem thực đơn chuỗi
              </Link>
              {activeBranch && (
                <button type="button" className="svt-btn svt-btn--outline" onClick={() => setPickingBranch((v) => !v)}>
                  <MapPin size={14} /> Đổi chi nhánh
                </button>
              )}
            </div>
          </div>

          {branches.loading && !activeBranch && <Loading label="Đang tải danh sách chi nhánh…" />}
          {branches.error && <ErrorNotice message={branches.error} onRetry={branches.reload} />}

          {(!activeBranch || pickingBranch) && branches.data && (
            <section aria-label="Chọn chi nhánh nhận món" style={{ marginBottom: 24 }}>
              <h2 style={{ fontFamily: "'Noto Serif Display Variable', Georgia, serif", fontWeight: 400, fontSize: 22, margin: '0 0 12px' }}>
                {activeBranch ? 'Chuyển sang chi nhánh khác' : 'Chọn chi nhánh nhận món'}
              </h2>
              {cart.items.length > 0 && activeBranch && (
                <div className="svt-status-pill svt-status-pill--warn" style={{ marginBottom: 12 }}>
                  <AlertCircle size={14} />
                  <span>Khi chuyển chi nhánh, giỏ hàng hiện tại sẽ được kiểm tra lại giá bán và tình trạng còn món ở chi nhánh mới (không tự xóa giỏ).</span>
                </div>
              )}
              <div className="svt-branch-picker">
                {branches.data.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    className={`svt-branch-card${activeBranch?.id === b.id ? ' is-selected' : ''}`}
                    onClick={() => chooseBranch(b)}
                  >
                    <strong>{branchLabel(b)}</strong>
                    <small>{formatBranchAddress(b.address, b.city)}</small>
                    <small style={{ color: b.acceptingTakeaway === false ? '#f3a6a0' : '#9be5b8' }}>
                      {b.acceptingTakeaway === false
                        ? 'Tạm ngưng nhận đơn mang về'
                        : `Đang mở nhận mang về${b.estimatedWaitMinutes ? ` · chờ ~${b.estimatedWaitMinutes} phút` : ''}`}
                    </small>
                  </button>
                ))}
              </div>
            </section>
          )}

          {activeBranch && (
            <TakeawayWorkspace
              key={activeBranch.id}
              branch={activeBranch}
              preselectDishId={preselectDishId}
            />
          )}
        </div>
      </main>
      <WebsiteFooter />
    </div>
  )
}

function TakeawayWorkspace({
  branch,
  preselectDishId,
}: {
  branch: PublicBranchResponse
  preselectDishId: number | null
}) {
  const navigate = useNavigate()
  const cart = useTakeawayCart()
  const totals = cartTotals(cart)
  const [customerSession, setCustomerSession] = useState<CustomerSession | null>(getCustomerSession)
  useEffect(() => onCustomerSessionChange(setCustomerSession), [])

  const menu = useData(() => get<GuestTableResponse>(`/public/branches/${branch.id}/menu`), [branch.id])

  const [categoryId, setCategoryId] = useState<number | 'ALL'>('ALL')
  const [search, setSearch] = useState('')
  const [syncNotice, setSyncNotice] = useState('')

  const [guestName, setGuestName] = useState(() => customerSession?.customer.fullName ?? '')
  const [guestPhone, setGuestPhone] = useState(() => customerSession?.customer.phone ?? '')
  const [payMethod, setPayMethod] = useState<'CASH' | 'BANK_TRANSFER'>(branch.transferAvailable ? 'BANK_TRANSFER' : 'CASH')
  const [pointsInput, setPointsInput] = useState(0)

  const [promoInput, setPromoInput] = useState(cart.promotionCode)
  const [promoResult, setPromoResult] = useState<PromotionCheckResponse | null>(null)
  const [promoError, setPromoError] = useState('')
  const [promoChecking, setPromoChecking] = useState(false)

  const [pickupEstimate, setPickupEstimate] = useState<TakeawayEstimateResponse | null>(null)
  const [estimateLoading, setEstimateLoading] = useState(false)
  const [estimateError, setEstimateError] = useState('')

  const [sending, setSending] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [idempotencyKey, setIdempotencyKey] = useState(makeIdempotencyKey)

  useEffect(() => {
    if (customerSession?.customer) {
      setGuestName((prev) => prev || customerSession.customer.fullName || '')
      setGuestPhone((prev) => prev || customerSession.customer.phone || '')
    }
  }, [customerSession?.customer.id])

  useEffect(() => {
    setPayMethod(branch.transferAvailable ? 'BANK_TRANSFER' : 'CASH')
  }, [branch.id, branch.transferAvailable])

  const lastMenuSyncRef = useRef<string>('')
  const menuFingerprint = useMemo(() => {
    const rows = menu.data?.menu
    if (!rows || !branch.id) return ''
    return `${branch.id}|${rows.map((m) => `${m.menuItemId}:${m.price}:${m.available}:${m.outOfStock}:${m.takeawayAvailable}`).join(',')}`
  }, [branch.id, menu.data?.menu])

  // Sync existing cart items against live branch menu prices & availability whenever branch menu changes
  useEffect(() => {
    if (!menuFingerprint || lastMenuSyncRef.current === menuFingerprint || !menu.data?.menu || !branch.id) return
    lastMenuSyncRef.current = menuFingerprint
    const targetBranch = toCartBranch(branch)
    const report = syncCartWithBranchMenu(targetBranch, menu.data.menu)
    const parts: string[] = []
    if (report.unavailableNames.length > 0) {
      parts.push(`Một số món trong giỏ hiện hết hoặc không bán tại ${branch.code}: ${report.unavailableNames.join(', ')}.`)
    }
    if (report.priceChanges.length > 0) {
      parts.push(`Đã cập nhật giá ${report.priceChanges.length} món theo giá thực tế tại ${branch.code}.`)
    }
    setSyncNotice(parts.join(' '))

    // Optional deep-link ?mon=<id>
    if (preselectDishId) {
      const targetDish = menu.data.menu.find((m) => m.menuItemId === preselectDishId)
      if (targetDish && targetDish.available !== false && !targetDish.outOfStock && targetDish.takeawayAvailable !== false) {
        const already = getTakeawayCart().items.some((i) => i.menuItemId === preselectDishId)
        if (!already) {
          addItemToCart(targetBranch, {
            menuItemId: targetDish.menuItemId!,
            name: targetDish.name ?? '',
            imageUrl: targetDish.imageUrl,
            unit: targetDish.unit,
            price: Number(targetDish.price ?? 0),
            quantity: 1,
            notes: '',
          })
        }
      }
    }
  }, [menuFingerprint, branch.id, preselectDishId])

  const validItems = useMemo(() => cart.items.filter((i) => i.available), [cart.items])
  const estimatePayload = useMemo(
    () => validItems.map((i) => ({ menuItemId: i.menuItemId, quantity: i.quantity })),
    [validItems],
  )

  // Reset idempotency key only when the order contents actually change
  const cartSignature = useMemo(
    () =>
      JSON.stringify({
        branchId: branch.id,
        items: validItems.map((i) => [i.menuItemId, i.quantity, i.notes]),
        promo: promoResult?.code ?? '',
        points: pointsInput,
        payMethod,
        pickupMode: cart.pickupMode,
        pickupTime: cart.pickupTime,
      }),
    [branch.id, validItems, promoResult?.code, pointsInput, payMethod, cart.pickupMode, cart.pickupTime],
  )
  useEffect(() => {
    setIdempotencyKey(makeIdempotencyKey())
  }, [cartSignature])

  // Live backend pickup estimate
  useEffect(() => {
    if (estimatePayload.length === 0) {
      setPickupEstimate(null)
      setEstimateError('')
      setEstimateLoading(false)
      return
    }
    let alive = true
    const run = async () => {
      setEstimateLoading(true)
      setEstimateError('')
      try {
        const res = await post<TakeawayEstimateResponse>('/public/takeaway-orders/estimate', {
          branchId: branch.id,
          items: estimatePayload,
        })
        if (alive) {
          setPickupEstimate(res)
          if (!cart.pickupTime && res.pickupAt) {
            setCartMeta({ pickupTime: toLocalDateTimeInput(res.pickupAt) })
          }
        }
      } catch (err) {
        if (alive) {
          setPickupEstimate(null)
          setEstimateError(err instanceof ApiError ? err.message : 'Không ước tính được thời gian nhận món.')
        }
      } finally {
        if (alive) setEstimateLoading(false)
      }
    }
    void run()
    const timer = window.setInterval(run, 30_000)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [branch.id, estimatePayload])

  const takeawayMenu = useMemo(
    () => (menu.data?.menu ?? []).filter((m) => m.takeawayAvailable !== false),
    [menu.data?.menu],
  )

  const filteredMenu = useMemo(() => {
    const q = search.trim().toLowerCase()
    return takeawayMenu.filter((m) => {
      if (categoryId !== 'ALL' && m.categoryId !== categoryId) return false
      if (q && !(m.name ?? '').toLowerCase().includes(q)) return false
      return true
    })
  }, [takeawayMenu, categoryId, search])

  const subtotal = totals.subtotal
  const promoDiscount = promoResult?.discount ?? 0
  const customerPoints = customerSession?.customer.points ?? 0
  const maxUsablePoints = Math.min(customerPoints, Math.floor(Math.max(0, subtotal - promoDiscount) / POINT_VALUE))
  const safePoints = Math.max(0, Math.min(pointsInput, maxUsablePoints))
  const pointsDiscount = safePoints * POINT_VALUE
  const taxable = Math.max(0, subtotal - promoDiscount - pointsDiscount)
  const vatPercent = menu.data?.vatPercent ?? 8
  const vatAmount = Math.round((taxable * vatPercent) / 100)
  const estimatedTotal = taxable + vatAmount

  // Re-validate promo if subtotal changes
  useEffect(() => {
    if (!promoResult?.code) return
    if (subtotal <= 0) {
      setPromoResult(null)
      return
    }
    let alive = true
    get<PromotionCheckResponse>(
      `/public/promotions/check?code=${encodeURIComponent(promoResult.code)}&branchId=${branch.id}&orderAmount=${subtotal}`,
    )
      .then((res) => {
        if (alive) {
          setPromoResult(res)
          setPromoError('')
        }
      })
      .catch((err) => {
        if (alive) {
          setPromoResult(null)
          setPromoError(err instanceof ApiError ? err.message : 'Mã giảm giá không còn đủ điều kiện áp dụng.')
        }
      })
    return () => {
      alive = false
    }
  }, [subtotal, branch.id])

  async function applyPromo() {
    const code = promoInput.trim()
    if (!code || subtotal <= 0) return
    setPromoChecking(true)
    setPromoError('')
    try {
      const res = await get<PromotionCheckResponse>(
        `/public/promotions/check?code=${encodeURIComponent(code)}&branchId=${branch.id}&orderAmount=${subtotal}`,
      )
      setPromoResult(res)
      setCartMeta({ promotionCode: res.code ?? code })
    } catch (err) {
      setPromoResult(null)
      setPromoError(err instanceof ApiError ? err.message : 'Mã khuyến mãi không hợp lệ.')
    } finally {
      setPromoChecking(false)
    }
  }

  function addDish(dish: BranchMenuItemResponse) {
    if (!dish.menuItemId || dish.available === false || dish.outOfStock) return
    addItemToCart(toCartBranch(branch), {
      menuItemId: dish.menuItemId,
      name: dish.name ?? '',
      imageUrl: dish.imageUrl,
      unit: dish.unit,
      price: Number(dish.price ?? 0),
      quantity: 1,
      notes: '',
    })
  }

  async function submitOrder(e: FormEvent) {
    e.preventDefault()
    if (sending) return
    setSubmitError('')

    if (validItems.length === 0) {
      setSubmitError('Giỏ hàng chưa có món hợp lệ để đặt.')
      return
    }
    if (totals.hasUnavailable) {
      setSubmitError('Vui lòng xóa các món đang tạm hết khỏi giỏ hàng trước khi xác nhận đặt.')
      return
    }
    const cleanPhone = guestPhone.replace(/[\s\-.()]/g, '').trim()
    if (!/^0\d{9,10}$/.test(cleanPhone)) {
      setSubmitError('Số điện thoại phải gồm 10–11 chữ số và bắt đầu bằng số 0.')
      return
    }
    if (!guestName.trim()) {
      setSubmitError('Vui lòng nhập họ và tên người nhận món.')
      return
    }
    if (pickupEstimate && !pickupEstimate.canAccept) {
      setSubmitError(pickupEstimate.message || 'Chi nhánh hiện tạm ngưng nhận đơn mang về.')
      return
    }

    let chosenPickupAt: string | undefined = undefined
    if (cart.pickupMode === 'SCHEDULED') {
      if (!cart.pickupTime) {
        setSubmitError('Vui lòng chọn thời gian nhận món cụ thể.')
        return
      }
      chosenPickupAt = cart.pickupTime.length === 16 ? `${cart.pickupTime}:00` : cart.pickupTime
    }

    setSending(true)
    try {
      const created = await placeCustomerTakeawayOrder<WebTakeawayResponse>(
        {
          branchId: branch.id,
          guestName: guestName.trim(),
          guestPhone: cleanPhone,
          payMethod,
          pickupAt: chosenPickupAt,
          notes: cart.orderNote.trim() || undefined,
          promotionCode: promoResult?.code || undefined,
          pointsToUse: customerSession && safePoints > 0 ? safePoints : undefined,
          idempotencyKey,
          items: validItems.map((i) => ({
            menuItemId: i.menuItemId,
            quantity: i.quantity,
            notes: i.notes.trim() || undefined,
          })),
        },
        idempotencyKey,
      )
      rememberTakeaway({ token: created.token!, code: created.code!, branchName: branchLabel(branch) })
      clearTakeawayCart(true)
      navigate(`/don-mang-ve/${created.token}`)
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Không thể tạo đơn mang về lúc này, vui lòng thử lại.')
      menu.reload()
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      <div className="svt-status-pill svt-status-pill--ok" style={{ marginBottom: 18, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <span>
          <strong>{branchLabel(branch)}</strong>
          {branch.address && branch.address !== 'Chưa cập nhật' ? ` · ${formatBranchAddress(branch.address, branch.city)}` : ''}
        </span>
        <span style={{ fontSize: 12, opacity: 0.85 }}>Giá &amp; tình trạng món cập nhật trực tiếp từ chi nhánh</span>
      </div>

      {branch.acceptingTakeaway === false && (
        <div className="svt-status-pill svt-status-pill--bad" style={{ marginBottom: 16 }}>
          <AlertCircle size={15} />
          <span>Chi nhánh này hiện tạm ngưng nhận đơn mang về trực tuyến hoặc bếp đang quá tải. Bạn có thể chọn chi nhánh khác.</span>
        </div>
      )}

      {syncNotice && (
        <div className="svt-status-pill svt-status-pill--warn" style={{ marginBottom: 16, justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <AlertCircle size={15} /> <span>{syncNotice}</span>
          </span>
          {totals.hasUnavailable && (
            <button
              type="button"
              className="svt-cart-chip"
              onClick={() => {
                cart.items.filter((i) => !i.available).forEach((i) => removeCartItem(i.menuItemId))
              }}
            >
              <Trash2 size={13} /> Xóa các món tạm hết
            </button>
          )}
        </div>
      )}

      <div className="svt-layout">
        {/* Left: Live Branch Menu */}
        <section aria-label="Thực đơn mang về chi nhánh">
          <div className="svt-catalog-head">
            <div style={{ position: 'relative', flex: '1 1 220px' }}>
              <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#8f8a80' }} />
              <input
                className="svt-input"
                style={{ paddingLeft: 36 }}
                placeholder="Tìm món ăn tại chi nhánh…"
                aria-label="Tìm món mang về"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="svt-cat-pills" role="group" aria-label="Lọc danh mục">
              <button type="button" className={categoryId === 'ALL' ? 'is-active' : ''} onClick={() => setCategoryId('ALL')}>
                Tất cả ({takeawayMenu.length})
              </button>
              {(menu.data?.categories ?? []).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={categoryId === c.id ? 'is-active' : ''}
                  onClick={() => setCategoryId(c.id!)}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>

          {menu.error && <ErrorNotice message={menu.error} onRetry={menu.reload} />}
          {menu.loading ? (
            <Loading label="Đang tải thực đơn chi nhánh…" />
          ) : filteredMenu.length === 0 ? (
            <Empty title="Không tìm thấy món mang về phù hợp" />
          ) : (
            <div className="svt-menu-grid">
              {filteredMenu.map((m) => {
                const inCart = cart.items.find((x) => x.menuItemId === m.menuItemId)
                const soldOut = m.available === false || Boolean(m.outOfStock)
                const thumb = m.imageUrl ? cloudinaryDeliveryUrl(m.imageUrl, 'f_auto,q_auto,w_480') : undefined
                return (
                  <article key={m.menuItemId} className={`svt-menu-card${soldOut ? ' is-out' : ''}`}>
                    <div className="svt-menu-photo">
                      {thumb ? (
                        <img src={thumb} alt={m.name ?? ''} loading="lazy" />
                      ) : (
                        <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', color: '#c1a16d55', fontSize: 32 }}>
                          {(m.name ?? 'S').charAt(0)}
                        </div>
                      )}
                      {soldOut && <span className="svm-soldout">Tạm hết</span>}
                    </div>
                    <div className="svt-menu-body">
                      <h3>{m.name}</h3>
                      <span style={{ fontSize: 12, color: '#9a948a' }}>{m.unit ? `Đơn vị: ${m.unit}` : 'Phần tiêu chuẩn'}</span>
                      <div className="svt-menu-foot">
                        <strong style={{ color: '#d4b47c', fontSize: 15.5 }}>{money(m.price)}</strong>
                        {soldOut ? (
                          <span style={{ fontSize: 12, color: '#e59a8f' }}>Tạm hết</span>
                        ) : inCart ? (
                          <div className="svt-qty-ctrl" style={{ gap: 6 }}>
                            <button type="button" className="svt-qty-btn" style={{ width: 28, height: 28 }} aria-label={`Bớt ${m.name}`} onClick={() => updateCartItemQty(m.menuItemId!, -1)}>
                              <Minus size={13} />
                            </button>
                            <span className="svt-qty-val" style={{ fontSize: 14 }}>{inCart.quantity}</span>
                            <button type="button" className="svt-qty-btn" style={{ width: 28, height: 28 }} aria-label={`Thêm ${m.name}`} onClick={() => addDish(m)}>
                              <Plus size={13} />
                            </button>
                          </div>
                        ) : (
                          <button type="button" className="svt-cart-chip" onClick={() => addDish(m)}>
                            <Plus size={13} /> Thêm
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>

        {/* Right: Persistent Cart & Checkout */}
        <aside className="svt-checkout-box" aria-label="Giỏ hàng và xác nhận đặt mang về">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2>Giỏ mang về ({totals.totalCount})</h2>
            {cart.items.length > 0 && (
              <button
                type="button"
                className="svt-cart-chip"
                onClick={() => {
                  clearTakeawayCart(true)
                  setPromoResult(null)
                }}
              >
                <Trash2 size={13} /> Xóa giỏ
              </button>
            )}
          </div>

          {cart.items.length === 0 ? (
            <div style={{ padding: '18px 0', color: '#9c978d', fontSize: 14, textAlign: 'center' }}>
              <ShoppingBag size={28} style={{ opacity: 0.4, marginBottom: 8 }} />
              <p style={{ margin: 0 }}>Giỏ hàng đang trống. Chọn món bên trái để bắt đầu đặt mang về.</p>
            </div>
          ) : (
            <form onSubmit={submitOrder} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="svt-cart-list">
                {cart.items.map((item) => (
                  <div key={item.menuItemId} className={`svt-cart-item${item.available ? '' : ' is-invalid'}`}>
                    <div className="svt-cart-top">
                      <div>
                        <strong style={{ fontSize: 14.5 }}>{item.name}</strong>
                        <div style={{ fontSize: 12.5, color: '#c1a16d' }}>{money(item.price)} {item.unit ? `/ ${item.unit}` : ''}</div>
                        {!item.available && (
                          <small style={{ color: '#f3a6a0', display: 'block', marginTop: 2 }}>{item.unavailableReason ?? 'Tạm hết món'}</small>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <button type="button" className="svt-qty-btn" style={{ width: 26, height: 26 }} aria-label={`Giảm ${item.name}`} onClick={() => updateCartItemQty(item.menuItemId, -1)}>
                          <Minus size={12} />
                        </button>
                        <span className="svt-qty-val" style={{ fontSize: 13.5, minWidth: 20 }}>{item.quantity}</span>
                        <button type="button" className="svt-qty-btn" style={{ width: 26, height: 26 }} aria-label={`Tăng ${item.name}`} disabled={!item.available} onClick={() => updateCartItemQty(item.menuItemId, 1)}>
                          <Plus size={12} />
                        </button>
                        <button type="button" className="svt-qty-btn" style={{ width: 26, height: 26 }} aria-label={`Xóa ${item.name}`} onClick={() => removeCartItem(item.menuItemId)}>
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                    <input
                      className="svt-cart-note-input"
                      maxLength={255}
                      placeholder="Ghi chú món (không hành, ít cay, để riêng nước chấm…)"
                      aria-label={`Ghi chú cho ${item.name}`}
                      value={item.notes}
                      onChange={(e) => updateCartItemNotes(item.menuItemId, e.target.value)}
                    />
                  </div>
                ))}
              </div>

              {/* Member status / points */}
              <div style={{ padding: '10px 12px', borderRadius: 9, background: '#141818', border: '1px solid #ffffff16', fontSize: 13 }}>
                {customerSession ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span><Award size={14} style={{ verticalAlign: '-2px', color: '#c1a16d' }} /> Hội viên <strong>{customerSession.customer.fullName}</strong></span>
                      <strong style={{ color: '#c1a16d' }}>{customerPoints.toLocaleString('vi-VN')} điểm</strong>
                    </div>
                    {maxUsablePoints > 0 && (
                      <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 12.5, color: '#cfc9be' }}>
                        <span>Đổi điểm (tối đa {maxUsablePoints} điểm = {money(maxUsablePoints * POINT_VALUE)})</span>
                        <input
                          type="number"
                          className="svt-input"
                          style={{ width: 96, padding: '5px 8px' }}
                          min={0}
                          max={maxUsablePoints}
                          value={safePoints}
                          onChange={(e) => setPointsInput(Math.max(0, Math.min(maxUsablePoints, Number(e.target.value) || 0)))}
                        />
                      </label>
                    )}
                  </div>
                ) : (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <span style={{ color: '#b4afa5' }}><User size={13} style={{ verticalAlign: '-2px' }} /> Đăng nhập hội viên để tích &amp; đổi điểm thưởng (giỏ hàng được giữ nguyên).</span>
                    <Link
                      className="svt-cart-chip"
                      to={`/tai-khoan?next=${encodeURIComponent(`/mang-ve/${branchSlugOf(branch)}`)}`}
                    >
                      Đăng nhập
                    </Link>
                  </div>
                )}
              </div>

              {/* Voucher */}
              <div className="svt-field">
                <span><Tag size={13} style={{ verticalAlign: '-2px' }} /> Mã giảm giá (Voucher)</span>
                <div className="svt-promo-row">
                  <input
                    className="svt-input"
                    placeholder="Nhập mã khuyến mãi"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                  />
                  <button type="button" className="svt-btn svt-btn--outline" style={{ padding: '0 14px' }} disabled={promoChecking || !promoInput.trim()} onClick={() => void applyPromo()}>
                    {promoChecking ? '…' : 'Áp dụng'}
                  </button>
                </div>
                {promoResult && (
                  <div className="svt-status-pill svt-status-pill--ok">
                    <CheckCircle2 size={14} /> Đã áp mã <strong>{promoResult.code}</strong>: giảm {money(promoResult.discount)}
                  </div>
                )}
                {promoError && <div className="svt-status-pill svt-status-pill--bad"><AlertCircle size={14} /> {promoError}</div>}
              </div>

              {/* Recipient info */}
              <div className="svt-field">
                <label htmlFor="svt-guest-name">Họ và tên người nhận</label>
                <input id="svt-guest-name" className="svt-input" required maxLength={100} autoComplete="name" placeholder="Nguyễn Văn A" value={guestName} onChange={(e) => setGuestName(e.target.value)} />
              </div>

              <div className="svt-field">
                <label htmlFor="svt-guest-phone">Số điện thoại liên hệ</label>
                <input id="svt-guest-phone" className="svt-input" required inputMode="tel" autoComplete="tel" placeholder="0912345678" value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} />
              </div>

              {/* Pickup time */}
              <div className="svt-field">
                <span><Clock size={13} style={{ verticalAlign: '-2px' }} /> Thời gian nhận món tại chi nhánh</span>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <label className={`svt-pay-option${cart.pickupMode === 'ASAP' ? ' is-on' : ''}`}>
                    <input type="radio" name="pickupMode" checked={cart.pickupMode === 'ASAP'} onChange={() => setCartMeta({ pickupMode: 'ASAP' })} />
                    <span>
                      <strong>Sớm nhất có thể</strong>
                      <span>{pickupEstimate?.estimatedMinutes ? `~${pickupEstimate.estimatedMinutes} phút` : 'Theo tải bếp'}</span>
                    </span>
                  </label>
                  <label className={`svt-pay-option${cart.pickupMode === 'SCHEDULED' ? ' is-on' : ''}`}>
                    <input type="radio" name="pickupMode" checked={cart.pickupMode === 'SCHEDULED'} onChange={() => setCartMeta({ pickupMode: 'SCHEDULED' })} />
                    <span>
                      <strong>Chọn giờ nhận</strong>
                      <span>Trong giờ mở cửa</span>
                    </span>
                  </label>
                </div>
                {cart.pickupMode === 'SCHEDULED' && (
                  <input
                    type="datetime-local"
                    className="svt-input"
                    aria-label="Giờ nhận món cụ thể"
                    value={cart.pickupTime}
                    onChange={(e) => setCartMeta({ pickupTime: e.target.value })}
                    required
                  />
                )}
                {estimateLoading && <small style={{ color: '#9c978d' }}>Đang kiểm tra tải bếp và khung giờ mở cửa…</small>}
                {pickupEstimate && (
                  <small style={{ color: pickupEstimate.canAccept ? '#9be5b8' : '#f3a6a0' }}>
                    {pickupEstimate.pickupAt
                      ? `Dự kiến sớm nhất: ${new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(pickupEstimate.pickupAt))} · `
                      : ''}
                    {pickupEstimate.message}
                  </small>
                )}
                {estimateError && <small style={{ color: '#f3a6a0' }}>{estimateError}</small>}
              </div>

              {/* General order note */}
              <div className="svt-field">
                <label htmlFor="svt-order-note">Ghi chú chung của đơn hàng</label>
                <input
                  id="svt-order-note"
                  className="svt-input"
                  maxLength={500}
                  placeholder="Cần thêm đũa/thìa, đóng hộp riêng từng món…"
                  value={cart.orderNote}
                  onChange={(e) => setCartMeta({ orderNote: e.target.value })}
                />
              </div>

              {/* Payment method */}
              <fieldset style={{ border: 0, margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <legend style={{ fontSize: 13.5, fontWeight: 500, color: '#e4dfd5', marginBottom: 4 }}>Phương thức thanh toán</legend>
                <label className={`svt-pay-option${payMethod === 'CASH' ? ' is-on' : ''}`}>
                  <input type="radio" name="payMethod" value="CASH" checked={payMethod === 'CASH'} onChange={() => setPayMethod('CASH')} />
                  <ShoppingBag size={18} style={{ color: '#c1a16d', flex: 'none', marginTop: 2 }} />
                  <span>
                    <strong>Thanh toán tại quầy (Tiền mặt / Thẻ)</strong>
                    <span>Đặt trước trực tuyến, thanh toán khi đến chi nhánh nhận món</span>
                  </span>
                </label>
                <label className={`svt-pay-option${payMethod === 'BANK_TRANSFER' ? ' is-on' : ''}${branch.transferAvailable ? '' : ' is-off'}`}>
                  <input
                    type="radio"
                    name="payMethod"
                    value="BANK_TRANSFER"
                    disabled={!branch.transferAvailable}
                    checked={payMethod === 'BANK_TRANSFER'}
                    onChange={() => setPayMethod('BANK_TRANSFER')}
                  />
                  <Landmark size={18} style={{ color: '#c1a16d', flex: 'none', marginTop: 2 }} />
                  <span>
                    <strong>Chuyển khoản trực tuyến (VietQR)</strong>
                    <span>{branch.transferAvailable ? 'Quét mã VietQR theo đúng mã đơn sau khi xác nhận đặt' : 'Chi nhánh chưa bật tài khoản chuyển khoản'}</span>
                  </span>
                </label>
              </fieldset>

              {/* Price proof */}
              <div className="svt-money-lines">
                <div><span>Tiền món ăn ({totals.validCount} phần)</span><span>{money(subtotal)}</span></div>
                {promoDiscount > 0 && <div><span>Giảm giá mã {promoResult?.code}</span><span style={{ color: '#9be5b8' }}>−{money(promoDiscount)}</span></div>}
                {pointsDiscount > 0 && <div><span>Đổi {safePoints} điểm hội viên</span><span style={{ color: '#9be5b8' }}>−{money(pointsDiscount)}</span></div>}
                <div><span>Phí giao hàng (Mang về)</span><span>0 ₫</span></div>
                <div><span>Thuế VAT ({vatPercent}%)</span><span>{money(vatAmount)}</span></div>
                <div className="svt-grand"><span>Tổng thanh toán</span><strong>{money(estimatedTotal)}</strong></div>
              </div>

              {submitError && (
                <div className="svt-status-pill svt-status-pill--bad" role="alert">
                  <AlertCircle size={15} /> <span>{submitError}</span>
                </div>
              )}

              <button
                type="submit"
                className="svt-btn svt-btn--gold"
                disabled={
                  sending ||
                  validItems.length === 0 ||
                  totals.hasUnavailable ||
                  branch.acceptingTakeaway === false ||
                  (pickupEstimate !== null && !pickupEstimate.canAccept)
                }
              >
                <Send size={15} />
                {sending ? 'Đang gửi đơn hàng…' : 'Xác nhận đặt món mang về'}
              </button>
            </form>
          )}
        </aside>
      </div>
    </>
  )
}
