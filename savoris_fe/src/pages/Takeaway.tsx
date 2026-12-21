import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  MapPin,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ApiError, get, post } from '../api/client'
import { readIntInput } from '../lib/number-input'
import { VN_PHONE_ERROR, isValidVnPhone, normalizeVnPhone } from '../lib/phone'
import {
  fetchCustomerMe,
  getCustomerSession,
  onCustomerSessionChange,
  placeCustomerTakeawayOrder,
  type CustomerSession,
} from '../api/customer-client'
import { branchLabel, formatBranchAddress, mediaUrl, resolvePublicBranches } from '../api/site'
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
import { formatGuestOrderItems, saveGuestOrder, useGuestHistory } from '../lib/guest-history'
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

function TakeawayMenuPhoto({ src, name }: { src?: string | null; name?: string }) {
  const thumb = src ? mediaUrl(cloudinaryDeliveryUrl(src, 'f_auto,q_auto,w_480')) : undefined
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  if (thumb && failedSrc !== thumb) {
    return <img src={thumb} alt={name ?? ''} loading="lazy" onError={() => setFailedSrc(thumb)} />
  }
  return <div className="svt-menu-placeholder">{(name ?? 'S').charAt(0)}</div>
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

  const branchList = useMemo(
    () => (branches.data ? resolvePublicBranches(branches.data) : undefined),
    [branches.data],
  )

  const branchFromUrl = useMemo(() => {
    if (!branchSlug || !branchList) return undefined
    const key = branchSlug.toLowerCase()
    const mappedCode = findWebsiteBranch(key)?.code?.toLowerCase()
    return branchList.find(
      (b) =>
        b.slug?.toLowerCase() === key ||
        branchSlugOf(b) === key ||
        (b.code && b.code.toLowerCase() === key) ||
        (mappedCode && b.code && b.code.toLowerCase() === mappedCode),
    )
  }, [branchSlug, branchList])

  const activeBranch = useMemo(() => {
    if (!branchList) return undefined
    if (branchFromUrl) return branchFromUrl
    if (selectedBranchId) return branchList.find((b) => b.id === selectedBranchId)
    if (cart.branch?.id) return branchList.find((b) => b.id === cart.branch?.id)
    return undefined
  }, [branchList, branchFromUrl, selectedBranchId, cart.branch?.id])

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
            <div className="svt-hero-actions">
              <Link to="/#chi-nhanh" className="svt-btn svt-btn--outline">
                <ArrowLeft size={14} /> Xem thực đơn chuỗi
              </Link>
              <GuestHistoryTakeawayButton />
              {activeBranch && (
                <button type="button" className="svt-btn svt-btn--outline" onClick={() => setPickingBranch((v) => !v)}>
                  <MapPin size={14} /> Đổi chi nhánh
                </button>
              )}
            </div>
          </div>

          {branches.loading && !activeBranch && <Loading label="Đang tải danh sách chi nhánh…" />}
          {branches.error && <ErrorNotice message={branches.error} onRetry={branches.reload} />}

          {(!activeBranch || pickingBranch) && branchList && (
            <section aria-label="Chọn chi nhánh nhận món" style={{ marginBottom: 18 }}>
              <h2 className="svt-section-title">
                {activeBranch ? 'Chuyển sang chi nhánh khác' : 'Chọn chi nhánh nhận món'}
              </h2>
              <div className="svt-branch-picker">
                {branchList.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    className={`svt-branch-card${activeBranch?.id === b.id ? ' is-selected' : ''}`}
                    onClick={() => chooseBranch(b)}
                  >
                    <strong>{branchLabel(b)}</strong>
                    <small>{formatBranchAddress(b.address, b.city)}</small>
                    <small className={!b.transferAvailable || b.acceptingTakeaway === false ? 'svt-branch-status is-closed' : 'svt-branch-status'}>
                      {!b.transferAvailable
                        ? 'Tạm khóa mang về online (chưa cấu hình chuyển khoản)'
                        : b.acceptingTakeaway === false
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

function GuestHistoryTakeawayButton() {
  const [customerSession, setCustomerSession] = useState<CustomerSession | null>(getCustomerSession)
  const guestHistory = useGuestHistory()
  useEffect(() => onCustomerSessionChange(setCustomerSession), [])
  if (customerSession || guestHistory.totalCount === 0) return null
  return (
    <Link to="/tai-khoan#lich-su-thiet-bi" className="svt-btn svt-btn--outline">
      <ShoppingBag size={14} /> Lịch sử đã đặt ({guestHistory.totalCount})
    </Link>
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
  useEffect(() => {
    if (!customerSession?.accessToken) return
    void fetchCustomerMe().catch(() => null)
  }, [customerSession?.accessToken])

  const menu = useData(() => get<GuestTableResponse>(`/public/branches/${branch.id}/menu`), [branch.id])

  const [categoryId, setCategoryId] = useState<number | 'ALL'>('ALL')
  const [search, setSearch] = useState('')

  const [guestName, setGuestName] = useState(() => customerSession?.customer.fullName ?? '')
  const [guestPhone, setGuestPhone] = useState(() => customerSession?.customer.phone ?? '')
  const payMethod = 'BANK_TRANSFER' as const
  const [pointsInput, setPointsInput] = useState('')

  const [promoInput, setPromoInput] = useState(cart.promotionCode)
  const [promoResult, setPromoResult] = useState<PromotionCheckResponse | null>(null)
  const [promoError, setPromoError] = useState('')
  const [promoChecking, setPromoChecking] = useState(false)
  const autoCheckedPromoRef = useRef<string>('')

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
    syncCartWithBranchMenu(targetBranch, menu.data.menu)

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

  const visibleCategories = useMemo(
    () => (menu.data?.categories ?? []).filter((c) => takeawayMenu.some((m) => m.categoryId === c.id)),
    [menu.data?.categories, takeawayMenu],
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
  const parsedPoints = Number(pointsInput) || 0
  const safePoints = Math.max(0, Math.min(parsedPoints, maxUsablePoints))
  const pointsDiscount = safePoints * POINT_VALUE
  const taxable = Math.max(0, subtotal - promoDiscount - pointsDiscount)
  const vatPercent = menu.data?.vatPercent ?? 8
  const vatAmount = Math.round((taxable * vatPercent) / 100)
  const estimatedTotal = taxable + vatAmount

  // Auto-validate a persisted voucher code when branch or subtotal changes while promo is unset
  useEffect(() => {
    const saved = cart.promotionCode.trim()
    if (!saved || promoResult || subtotal <= 0 || !branch.id) return
    const key = `${branch.id}:${saved}:${subtotal}`
    if (autoCheckedPromoRef.current === key) return
    autoCheckedPromoRef.current = key
    let alive = true
    setPromoChecking(true)
    get<PromotionCheckResponse>(
      `/public/promotions/check?code=${encodeURIComponent(saved)}&branchId=${branch.id}&orderAmount=${subtotal}`,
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
      .finally(() => {
        if (alive) setPromoChecking(false)
      })
    return () => {
      alive = false
    }
  }, [cart.promotionCode, promoResult, subtotal, branch.id])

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
      setCartMeta({ promotionCode: '' })
      setPromoError(err instanceof ApiError ? err.message : 'Mã khuyến mãi không hợp lệ.')
    } finally {
      setPromoChecking(false)
    }
  }

  function clearPromo() {
    setPromoResult(null)
    setPromoInput('')
    setPromoError('')
    setCartMeta({ promotionCode: '' })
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
    if (!isValidVnPhone(guestPhone)) {
      setSubmitError(VN_PHONE_ERROR)
      return
    }
    const cleanPhone = normalizeVnPhone(guestPhone)
    if (!guestName.trim()) {
      setSubmitError('Vui lòng nhập họ và tên người nhận món.')
      return
    }
    if (!branch.transferAvailable) {
      setSubmitError('Chi nhánh này chưa cấu hình tài khoản chuyển khoản riêng (VietQR), hiện tạm khóa đặt mang về trực tuyến.')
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
      if (customerSession && safePoints > 0) {
        void fetchCustomerMe().catch(() => null)
      }
      if (!customerSession) {
        const summary = formatGuestOrderItems(
          validItems.map((i) => ({ menuItemName: i.name, quantity: i.quantity })),
        )
        saveGuestOrder(created, {
          branchName: branchLabel(branch),
          itemSummary: summary.summary,
          itemCount: summary.count,
        })
      }
      clearTakeawayCart(true)
      navigate(`/don-mang-ve/${created.token}`)
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Không thể tạo đơn mang về lúc này, vui lòng thử lại.')
      menu.reload()
    } finally {
      setSending(false)
    }
  }

  const branchAddr = branch.address && branch.name && branch.address.trim().toLowerCase() === branch.name.trim().toLowerCase()
    ? formatBranchAddress(undefined, branch.city)
    : formatBranchAddress(branch.address, branch.city)

  return (
    <>
      <div className="svt-branch-tag">
        <MapPin size={13} aria-hidden="true" />
        <strong>{branchLabel(branch)}</strong>
        {branchAddr && (
          <>
            <span className="svt-branch-tag-sep" aria-hidden="true">·</span>
            <span className="svt-branch-tag-addr">{branchAddr}</span>
          </>
        )}
      </div>

      {!branch.transferAvailable ? (
        <div className="svt-status-pill svt-status-pill--bad" style={{ marginBottom: 14 }}>
          <AlertCircle size={15} />
          <span>Chi nhánh này chưa cấu hình tài khoản chuyển khoản riêng (VietQR), hiện tạm khóa đặt mang về trực tuyến. Vui lòng chọn chi nhánh khác.</span>
        </div>
      ) : branch.acceptingTakeaway === false && (
        <div className="svt-status-pill svt-status-pill--bad" style={{ marginBottom: 14 }}>
          <AlertCircle size={15} />
          <span>Chi nhánh này hiện tạm ngưng nhận đơn mang về trực tuyến hoặc bếp đang quá tải. Bạn có thể chọn chi nhánh khác.</span>
        </div>
      )}

      <div className="svt-layout">
        {/* Left: Live Branch Menu */}
        <section aria-label="Thực đơn mang về chi nhánh">
          <div className="svt-catalog-head">
            <div className="svt-search-wrap">
              <Search size={14} className="svt-search-icon" />
              <input
                className="svt-input"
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
              {visibleCategories.map((c) => (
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
                return (
                  <article key={m.menuItemId} className={`svt-menu-card${soldOut ? ' is-out' : ''}`}>
                    <div className="svt-menu-photo">
                      <TakeawayMenuPhoto src={m.imageUrl} name={m.name} />
                      {soldOut && <span className="svm-soldout">Tạm hết</span>}
                    </div>
                    <div className="svt-menu-body">
                      <h3>{m.name}</h3>
                      <span className="svt-menu-unit">{m.unit ? `Đơn vị: ${m.unit}` : 'Phần tiêu chuẩn'}</span>
                      <div className="svt-menu-foot">
                        <strong className="svt-menu-price">{money(m.price)}</strong>
                        {soldOut ? (
                          <span className="svt-menu-soldout">Tạm hết</span>
                        ) : inCart ? (
                          <div className="svt-qty-ctrl">
                            <button type="button" className="svt-qty-btn" aria-label={`Bớt ${m.name}`} onClick={() => updateCartItemQty(m.menuItemId!, -1)}>
                              <Minus size={12} />
                            </button>
                            <span className="svt-qty-val">{inCart.quantity}</span>
                            <button type="button" className="svt-qty-btn" aria-label={`Thêm ${m.name}`} onClick={() => addDish(m)}>
                              <Plus size={12} />
                            </button>
                          </div>
                        ) : (
                          <button type="button" className="svt-cart-chip" onClick={() => addDish(m)}>
                            <Plus size={12} /> Thêm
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
          <div className="svt-cart-head">
            <h2>
              Giỏ mang về <span className="svt-cart-count">{totals.totalCount}</span>
            </h2>
            <div className="svt-cart-actions">
              {totals.hasUnavailable && (
                <button
                  type="button"
                  className="svt-text-action svt-text-action--danger"
                  onClick={() => {
                    cart.items.filter((i) => !i.available).forEach((i) => removeCartItem(i.menuItemId))
                  }}
                >
                  Xóa món tạm hết
                </button>
              )}
              {cart.items.length > 0 && (
                <button
                  type="button"
                  className="svt-text-action"
                  onClick={() => {
                    clearTakeawayCart(true)
                    setPromoResult(null)
                    setPromoInput('')
                    setPromoError('')
                    setPointsInput('')
                    setSubmitError('')
                  }}
                >
                  Xóa giỏ
                </button>
              )}
            </div>
          </div>

          {cart.items.length === 0 ? (
            <div className="svt-cart-empty">
              <ShoppingBag size={20} strokeWidth={1.5} style={{ opacity: 0.45 }} />
              <p>Giỏ hàng đang trống. Chọn món bên trái để bắt đầu đặt mang về.</p>
            </div>
          ) : (
            <form onSubmit={submitOrder} className="svt-cart-form">
              <div className="svt-cart-body">
                {/* 1. Selected dishes */}
                <div className="svt-cart-list">
                  {cart.items.map((item) => (
                    <div key={item.menuItemId} className={`svt-cart-item${item.available ? '' : ' is-invalid'}`}>
                      <div className="svt-cart-row-head">
                        <strong className="svt-cart-item-title">{item.name}</strong>
                        <span className="svt-cart-line-total">{money(item.price * item.quantity)}</span>
                      </div>

                      <div className="svt-cart-row-meta">
                        <div className="svt-cart-unit-meta">
                          <span className="svt-cart-item-price">
                            {money(item.price)}
                            {item.unit ? ` / ${item.unit}` : ''}
                          </span>
                          {!item.available && (
                            <small className="svt-cart-item-err">{item.unavailableReason ?? 'Tạm hết món'}</small>
                          )}
                        </div>

                        <div className="svt-cart-item-controls">
                          <button type="button" className="svt-qty-btn" aria-label={`Giảm ${item.name}`} onClick={() => updateCartItemQty(item.menuItemId, -1)}>
                            <Minus size={11} />
                          </button>
                          <span className="svt-qty-val">{item.quantity}</span>
                          <button type="button" className="svt-qty-btn" aria-label={`Tăng ${item.name}`} disabled={!item.available} onClick={() => updateCartItemQty(item.menuItemId, 1)}>
                            <Plus size={11} />
                          </button>
                          <button type="button" className="svt-qty-btn svt-qty-btn--remove" aria-label={`Xóa ${item.name}`} onClick={() => removeCartItem(item.menuItemId)}>
                            <Trash2 size={11} />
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

                {/* 2. Member & Voucher */}
                <div className="svt-section">
                  <div className="svt-member-strip">
                    {customerSession ? (
                      <>
                        <div className="svt-member-head">
                          <span className="svt-member-name">
                            Hội viên <strong>{customerSession.customer.fullName}</strong>
                          </span>
                          <span className="svt-member-points">{customerPoints.toLocaleString('vi-VN')} điểm</span>
                        </div>
                        {maxUsablePoints > 0 && (
                          <label className="svt-points-row">
                            <span>Đổi điểm (tối đa {maxUsablePoints} = {money(maxUsablePoints * POINT_VALUE)})</span>
                            <input
                              type="number"
                              className="svt-input svt-points-input"
                              min={0}
                              max={maxUsablePoints}
                              placeholder="0"
                              value={pointsInput}
                              onChange={(e) => setPointsInput(readIntInput(e, { max: maxUsablePoints }))}
                            />
                          </label>
                        )}
                      </>
                    ) : (
                      <div className="svt-member-head">
                        <span className="svt-member-guest">Đăng nhập để tích &amp; đổi điểm thưởng.</span>
                        <Link
                          className="svt-text-action svt-text-action--gold"
                          to={`/tai-khoan?next=${encodeURIComponent(`/mang-ve/${branchSlugOf(branch)}`)}`}
                        >
                          Đăng nhập
                        </Link>
                      </div>
                    )}
                  </div>

                  <div className="svt-field">
                    <label htmlFor="svt-promo-code">Mã giảm giá</label>
                    <div className="svt-promo-row">
                      <input
                        id="svt-promo-code"
                        className="svt-input"
                        placeholder="Nhập mã khuyến mãi"
                        value={promoInput}
                        onChange={(e) => {
                          const next = e.target.value.toUpperCase()
                          setPromoInput(next)
                          setPromoError('')
                          if (promoResult && next.trim() !== promoResult.code) {
                            setPromoResult(null)
                            setCartMeta({ promotionCode: '' })
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="svt-btn svt-btn--outline svt-promo-btn"
                        disabled={promoChecking || !promoInput.trim()}
                        onClick={() => void applyPromo()}
                      >
                        {promoChecking ? '…' : 'Áp dụng'}
                      </button>
                    </div>
                    {promoResult && (
                      <div className="svt-inline-note svt-inline-note--ok">
                        <span className="svt-inline-note-text">
                          <CheckCircle2 size={13} /> Đã áp mã <strong>{promoResult.code}</strong>: giảm {money(promoResult.discount)}
                        </span>
                        <button type="button" onClick={clearPromo} className="svt-text-action svt-text-action--gold">
                          Bỏ mã
                        </button>
                      </div>
                    )}
                    {promoError && (
                      <div className="svt-inline-note svt-inline-note--bad">
                        <AlertCircle size={13} /> <span>{promoError}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* 3. Recipient, Pickup & Order Note */}
                <div className="svt-section">
                  <span className="svt-section-kicker">Thông tin nhận món</span>

                  <div className="svt-field-grid">
                    <div className="svt-field">
                      <label htmlFor="svt-guest-name">Họ và tên người nhận</label>
                      <input id="svt-guest-name" className="svt-input" required maxLength={100} autoComplete="name" placeholder="Nhập họ và tên" value={guestName} onChange={(e) => setGuestName(e.target.value)} />
                    </div>

                    <div className="svt-field">
                      <label htmlFor="svt-guest-phone">Số điện thoại liên hệ</label>
                      <input id="svt-guest-phone" className="svt-input" type="tel" required maxLength={15} inputMode="tel" autoComplete="tel" placeholder="Nhập số điện thoại" value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} />
                    </div>
                  </div>

                  <div className="svt-field">
                    <span className="svt-field-label">Thời gian nhận món tại chi nhánh</span>
                    <div className="svt-segment-grid">
                      <label className={`svt-segment-option${cart.pickupMode === 'ASAP' ? ' is-on' : ''}`}>
                        <input
                          type="radio"
                          className="svt-sr-radio"
                          name="pickupMode"
                          checked={cart.pickupMode === 'ASAP'}
                          onChange={() => setCartMeta({ pickupMode: 'ASAP' })}
                        />
                        <strong>Sớm nhất có thể</strong>
                        <span>{pickupEstimate?.estimatedMinutes ? `~${pickupEstimate.estimatedMinutes} phút` : 'Theo tải bếp'}</span>
                      </label>
                      <label className={`svt-segment-option${cart.pickupMode === 'SCHEDULED' ? ' is-on' : ''}`}>
                        <input
                          type="radio"
                          className="svt-sr-radio"
                          name="pickupMode"
                          checked={cart.pickupMode === 'SCHEDULED'}
                          onChange={() => setCartMeta({ pickupMode: 'SCHEDULED' })}
                        />
                        <strong>Chọn giờ nhận</strong>
                        <span>Trong giờ mở cửa</span>
                      </label>
                    </div>
                    {cart.pickupMode === 'SCHEDULED' && (
                      <input
                        type="datetime-local"
                        className="svt-input"
                        aria-label="Giờ nhận món cụ thể"
                        min={toLocalDateTimeInput(new Date(Date.now() + 5 * 60_000).toISOString())}
                        max={toLocalDateTimeInput(new Date(Date.now() + 7 * 24 * 60 * 60_000).toISOString())}
                        value={cart.pickupTime}
                        onChange={(e) => setCartMeta({ pickupTime: e.target.value })}
                        required
                      />
                    )}
                    {estimateLoading && <small className="svt-estimate-note">Đang kiểm tra tải bếp và khung giờ mở cửa…</small>}
                    {pickupEstimate && (
                      <small className={`svt-estimate-note${pickupEstimate.canAccept ? ' is-ok' : ' is-bad'}`}>
                        <i className="svt-estimate-dot" aria-hidden="true" />
                        <span>
                          {pickupEstimate.pickupAt
                            ? `Dự kiến sớm nhất: ${new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(pickupEstimate.pickupAt))} · `
                            : ''}
                          {pickupEstimate.message}
                        </span>
                      </small>
                    )}
                    {estimateError && <small className="svt-estimate-note is-bad"><i className="svt-estimate-dot" aria-hidden="true" /><span>{estimateError}</span></small>}
                  </div>

                  <div className="svt-field">
                    <label htmlFor="svt-order-note">Ghi chú chung của đơn hàng</label>
                    <input
                      id="svt-order-note"
                      className="svt-input"
                      maxLength={500}
                      placeholder="Địa chỉ giao (nếu nhờ quán gọi ship), thêm đũa/thìa, đóng hộp riêng..."
                      value={cart.orderNote}
                      onChange={(e) => setCartMeta({ orderNote: e.target.value })}
                    />
                  </div>
                </div>

                {/* 4. Payment method (prepaid online transfer only) */}
                <div className="svt-section">
                  <fieldset className="svt-pay-fieldset">
                    <legend>Phương thức thanh toán</legend>
                    <label className={`svt-pay-option${branch.transferAvailable ? ' is-on' : ' is-off'}`}>
                      <input
                        type="radio"
                        className="svt-sr-radio"
                        name="payMethod"
                        value="BANK_TRANSFER"
                        disabled={!branch.transferAvailable}
                        checked={Boolean(branch.transferAvailable)}
                        readOnly
                      />
                      <span className="svt-radio-dot" aria-hidden="true" />
                      <span className="svt-pay-copy">
                        <strong>Chuyển khoản trực tuyến (VietQR)</strong>
                        <span>
                          {branch.transferAvailable
                            ? 'Bắt buộc chuyển khoản trước — bếp chỉ bắt đầu chuẩn bị món sau khi thu ngân / SePay xác nhận tiền về'
                            : 'Chi nhánh chưa cấu hình tài khoản chuyển khoản riêng — tạm khóa đặt mang về online'}
                        </span>
                      </span>
                    </label>
                  </fieldset>
                </div>
              </div>

              {/* 5. Price Summary & Submit CTA */}
              <div className="svt-cart-footer">
                <div className="svt-money-lines">
                  <div><span>Tiền món ăn ({totals.validCount} phần)</span><span>{money(subtotal)}</span></div>
                  {promoDiscount > 0 && <div><span>Giảm giá mã {promoResult?.code}</span><span className="svt-discount-val">−{money(promoDiscount)}</span></div>}
                  {pointsDiscount > 0 && <div><span>Đổi {safePoints} điểm hội viên</span><span className="svt-discount-val">−{money(pointsDiscount)}</span></div>}
                  <div><span>Phí giao hàng (Mang về)</span><span>0 ₫</span></div>
                  <div><span>Thuế VAT ({vatPercent}%)</span><span>{money(vatAmount)}</span></div>
                </div>

                <div className="svt-grand-row"><span>Tổng thanh toán</span><strong>{money(estimatedTotal)}</strong></div>

                {submitError && (
                  <div className="svt-inline-note svt-inline-note--bad" role="alert">
                    <AlertCircle size={14} /> <span>{submitError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  className="svt-btn svt-btn--gold svt-submit-btn"
                  disabled={
                    sending ||
                    validItems.length === 0 ||
                    totals.hasUnavailable ||
                    !branch.transferAvailable ||
                    branch.acceptingTakeaway === false ||
                    (pickupEstimate !== null && !pickupEstimate.canAccept)
                  }
                >
                  {sending ? 'Đang gửi đơn hàng…' : 'Xác nhận đặt món mang về'}
                </button>
              </div>
            </form>
          )}
        </aside>
      </div>
    </>
  )
}
