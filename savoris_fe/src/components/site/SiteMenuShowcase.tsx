import { CheckCircle2, ChevronLeft, ChevronRight, Plus, ShoppingBag, Star, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ApiError, get } from '../../api/client'
import { mediaUrl } from '../../api/site'
import {
  deleteDishReview,
  fetchDishReviews,
  fetchEligibleReviewDishIds,
  fetchReviewSummary,
  getCustomerSession,
  onCustomerSessionChange,
  submitDishReview,
  type CustomerSession,
  type DishRatingSummary,
  type DishReviewFeed,
} from '../../api/customer-client'
import { websiteContent, type WebsiteBranch } from '../../content/website'
import { cloudinaryDeliveryUrl } from '../../lib/cloudinary'
import { money } from '../../lib/format'
import { cartTotals, useTakeawayCart } from '../../lib/takeaway-cart'
import { TakeawayOrderModal, type SelectedTakeawayDish } from './TakeawayOrderModal'
import './site-menu.css'

type MenuDish = { id: number; categoryId: number; name: string; description?: string; imageUrl?: string; price: number; unit?: string; available: boolean; takeawayAvailable: boolean }
type MenuCategory = { id: number; name: string }
type MenuState = { status: 'loading' | 'ready' | 'error'; categories: MenuCategory[]; dishes: MenuDish[] }

type ChainMenu = { categories?: MenuCategory[]; dishes?: { id: number; categoryId: number; name: string; description?: string; imageUrl?: string; unit?: string; price: number; takeawayAvailable?: boolean }[] }
type BranchMenu = { categories?: MenuCategory[]; menu?: { menuItemId: number; categoryId: number; name: string; imageUrl?: string; unit?: string; price: number; available?: boolean; outOfStock?: boolean; takeawayAvailable?: boolean }[] }
type PublicBranchRow = { id: number; code: string }

async function loadMenu(branch?: WebsiteBranch): Promise<Omit<MenuState, 'status'>> {
  const chain = await get<ChainMenu>('/public/menu')
  const chainDishes = Array.isArray(chain.dishes) ? chain.dishes : []
  const chainCategories = Array.isArray(chain.categories) ? chain.categories : []
  if (!branch) {
    return { categories: chainCategories, dishes: chainDishes.map(dish => ({ ...dish, price: Number(dish.price), available: true, takeawayAvailable: dish.takeawayAvailable !== false })) }
  }
  const rows = await get<PublicBranchRow[]>('/public/branches')
  const row = (Array.isArray(rows) ? rows : []).find(item => item.code?.toUpperCase() === branch.code.toUpperCase())
  if (!row) return { categories: chainCategories, dishes: chainDishes.map(dish => ({ ...dish, price: Number(dish.price), available: true, takeawayAvailable: dish.takeawayAvailable !== false })) }
  const local = await get<BranchMenu>(`/public/branches/${row.id}/menu`)
  const descriptions = new Map(chainDishes.map(dish => [dish.id, dish.description]))
  return {
    categories: Array.isArray(local.categories) ? local.categories : chainCategories,
    dishes: (Array.isArray(local.menu) ? local.menu : []).map(item => ({
      id: item.menuItemId, categoryId: item.categoryId, name: item.name, imageUrl: item.imageUrl, unit: item.unit,
      description: descriptions.get(item.menuItemId), price: Number(item.price), available: item.available !== false && !item.outOfStock,
      takeawayAvailable: item.takeawayAvailable !== false,
    })),
  }
}

const photo = (src?: string, width = 900) => (src ? mediaUrl(cloudinaryDeliveryUrl(src, `f_auto,q_auto,w_${width}`)) : undefined)

// The dish the category opens with: the priciest one that is available and has a photo
function pickFeature(dishes: MenuDish[]) {
  const ranked = [...dishes].sort((a, b) => Number(b.available) - Number(a.available) || Number(!!b.imageUrl) - Number(!!a.imageUrl) || b.price - a.price)
  return ranked[0]
}

function DishTile({ dish, feature, rating, onOpen }: { dish: MenuDish; feature?: boolean; rating?: DishRatingSummary; onOpen: (dish: MenuDish) => void }) {
  const imgSrc = photo(dish.imageUrl, feature ? 1200 : 700)
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  return <button type="button" className={`svm-tile${feature ? ' svm-tile--feature' : ''}${dish.available ? '' : ' svm-tile--out'}`} onClick={() => onOpen(dish)} aria-label={`${dish.name}, ${money(dish.price)}. Xem chi tiết`}>
    {imgSrc && failedSrc !== imgSrc ? <img src={imgSrc} alt="" loading="lazy" decoding="async" onError={() => setFailedSrc(imgSrc)}/> : <span className="svm-tile-empty" aria-hidden="true">{dish.name.charAt(0)}</span>}
    <span className="svm-tile-shade" aria-hidden="true"/>
    {feature && <span className="svm-badge" aria-hidden="true"><span>Món ưa<br/>chuộng</span></span>}
    {!dish.available && <span className="svm-soldout">Tạm hết</span>}
    {dish.available && rating && rating.count > 0 && (
      <span className="svm-rating-pill" aria-label={`Đánh giá ${rating.average} trên 5 sao từ ${rating.count} lượt`}>
        <Star size={12} fill="currentColor" /> {rating.average.toFixed(1)} <i>({rating.count})</i>
      </span>
    )}
    <span className="svm-tile-info">
      <span className="svm-tile-name">{dish.name}</span>
      <span className="svm-tile-price">{money(dish.price)}</span>
    </span>
    <span className="svm-tile-plus" aria-hidden="true"><Plus size={feature ? 22 : 17} strokeWidth={1.4}/></span>
  </button>
}

function CategoryRail({ dishes, ratings, onOpen }: { dishes: MenuDish[]; ratings: Record<string, DishRatingSummary>; onOpen: (dish: MenuDish) => void }) {
  const rail = useRef<HTMLDivElement>(null)
  const [progress, setProgress] = useState({ start: 0, size: 1 })
  const measure = useCallback(() => {
    const el = rail.current
    if (!el) return
    const size = el.scrollWidth > 0 ? Math.min(1, el.clientWidth / el.scrollWidth) : 1
    const room = el.scrollWidth - el.clientWidth
    setProgress({ size, start: room > 0 ? (el.scrollLeft / room) * (1 - size) : 0 })
  }, [])
  useEffect(() => {
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [measure, dishes.length])
  const scroll = (direction: number) => rail.current?.scrollBy({ left: direction * rail.current.clientWidth * 0.68, behavior: 'smooth' })
  const scrollable = progress.size < 0.999
  return <div className="svm-rail-wrap">
    <div className="svm-rail" ref={rail} onScroll={measure}>{dishes.map(dish => <DishTile key={dish.id} dish={dish} rating={ratings[String(dish.id)]} onOpen={onOpen}/>)}</div>
    <div className={`svm-rail-foot${scrollable ? '' : ' svm-rail-foot--idle'}`}>
      <div className="svm-progress" aria-hidden="true"><span style={{ width: `${progress.size * 100}%`, left: `${progress.start * 100}%` }}/></div>
      <button type="button" onClick={() => scroll(-1)} aria-label="Món trước" disabled={!scrollable}><ChevronLeft size={26} strokeWidth={1.3}/></button>
      <button type="button" onClick={() => scroll(1)} aria-label="Món tiếp theo" disabled={!scrollable}><ChevronRight size={26} strokeWidth={1.3}/></button>
    </div>
  </div>
}

function CategorySection({ category, dishes, ratings, index, total, onOpen }: { category: MenuCategory; dishes: MenuDish[]; ratings: Record<string, DishRatingSummary>; index: number; total: number; onOpen: (dish: MenuDish) => void }) {
  const feature = pickFeature(dishes)
  const rest = dishes.filter(dish => dish !== feature)
  const compact = rest.length < 4
  return <section className="svm-category" id={`danh-muc-${category.id}`} data-category={category.id}>
    <header className="svm-category-head">
      <span className="svm-category-index">{String(index + 1).padStart(2, '0')}<i>/ {String(total).padStart(2, '0')}</i></span>
      <h2>{category.name}</h2>
      <span className="svm-category-count">{dishes.length} món</span>
    </header>
    {compact
      ? <div className="svm-compact" style={{ ['--svm-cols' as string]: Math.max(dishes.length, 2) }}><DishTile dish={feature} feature rating={ratings[String(feature.id)]} onOpen={onOpen}/>{rest.map(dish => <DishTile key={dish.id} dish={dish} rating={ratings[String(dish.id)]} onOpen={onOpen}/>)}</div>
      : <div className="svm-category-body"><DishTile dish={feature} feature rating={ratings[String(feature.id)]} onOpen={onOpen}/><CategoryRail dishes={rest} ratings={ratings} onOpen={onOpen}/></div>}
  </section>
}

function DishDialog({ dish, categoryName, branch, onClose, onOrderTakeaway, onReviewsChanged }: { dish: MenuDish | null; categoryName?: string; branch?: WebsiteBranch; onClose: () => void; onOrderTakeaway: (dish: MenuDish, categoryName?: string) => void; onReviewsChanged: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [customerSession, setCustomerSession] = useState<CustomerSession | null>(getCustomerSession)
  const [eligibleDishIds, setEligibleDishIds] = useState<number[] | null>(null)
  const [feed, setFeed] = useState<DishReviewFeed | null>(null)
  const [rating, setRating] = useState(5)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)
  const [failedDialogImg, setFailedDialogImg] = useState<string | null>(null)

  useEffect(() => onCustomerSessionChange(setCustomerSession), [])

  useEffect(() => {
    const el = dialog.current
    if (!el) return
    if (dish && !el.open) el.showModal?.()
    if (!dish && el.open) el.close?.()
  }, [dish])

  const loadFeed = useCallback(async (dishId: number) => {
    try {
      const next = await fetchDishReviews(dishId)
      setFeed(next)
      const mine = customerSession ? next.reviews.find((r) => r.customerId === customerSession.customer.id) : undefined
      if (mine) {
        setRating(mine.rating)
        setComment(mine.comment ?? '')
      } else {
        setRating(5)
        setComment('')
      }
    } catch {
      setFeed({ menuItemId: dishId, count: 0, average: 0, reviews: [] })
    }
  }, [customerSession])

  useEffect(() => {
    setFeedback('')
    setConfirmDeleteId(null)
    if (!dish) { setFeed(null); return }
    void loadFeed(dish.id)
    if (customerSession) {
      let active = true
      void fetchEligibleReviewDishIds()
        .then((ids) => { if (active) setEligibleDishIds(Array.isArray(ids) ? ids : []) })
        .catch(() => { if (active) setEligibleDishIds([]) })
      return () => { active = false }
    }
    setEligibleDishIds(null)
  }, [dish, customerSession, loadFeed])

  async function handleReviewSubmit(e: FormEvent) {
    e.preventDefault()
    if (!dish) return
    setBusy(true); setFeedback('')
    try {
      await submitDishReview({ menuItemId: dish.id, rating, comment: comment.trim() || undefined })
      setFeedback('Cảm ơn bạn đã chia sẻ đánh giá.')
      await loadFeed(dish.id)
      onReviewsChanged()
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'Không thể gửi đánh giá lúc này')
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete(reviewId: number) {
    if (!dish) return
    setBusy(true); setFeedback('')
    try {
      await deleteDishReview(reviewId)
      setRating(5); setComment(''); setConfirmDeleteId(null)
      setFeedback('Đã xóa đánh giá của bạn.')
      await loadFeed(dish.id)
      onReviewsChanged()
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'Không thể xóa đánh giá')
    } finally {
      setBusy(false)
    }
  }

  const dialogPhotoSrc = dish ? photo(dish.imageUrl, 1400) : undefined
  return <dialog ref={dialog} className="svm-dialog" aria-label={dish?.name ?? 'Chi tiết món'} onClose={onClose} onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    {dish && <div className="svm-dialog-card">
      <button type="button" className="svm-dialog-close" onClick={onClose} aria-label="Đóng"><X size={22}/></button>
      <div className="svm-dialog-photo">{dialogPhotoSrc && failedDialogImg !== dialogPhotoSrc ? <img src={dialogPhotoSrc} alt={dish.name} onError={() => setFailedDialogImg(dialogPhotoSrc)}/> : <span className="svm-tile-empty">{dish.name.charAt(0)}</span>}</div>
      <div className="svm-dialog-copy">
        {categoryName && <span className="sv-eyebrow">{categoryName.toUpperCase()}</span>}
        <h3>{dish.name}</h3>
        {dish.description && <p>{dish.description}</p>}
        <div className="svm-dialog-price"><strong>{money(dish.price)}</strong>{dish.unit && <span>/ {dish.unit}</span>}</div>
        {!dish.available && <p className="svm-dialog-out">Món đang tạm hết tại chi nhánh này.</p>}
        {dish.available && !dish.takeawayAvailable && <p className="svm-dialog-out">Món này chỉ phục vụ dùng tại nhà hàng.</p>}
        <div className="svm-dialog-actions">
          <button
            type="button"
            className="sv-button sv-button--filled"
            disabled={!dish.takeawayAvailable || !dish.available}
            onClick={() => onOrderTakeaway(dish, categoryName)}
          >
            {dish.available ? 'Đặt mang về' : 'Tạm hết món'}
          </button>
          <Link className="sv-button" to={branch ? `/dat-ban?chi-nhanh=${branch.slug}` : '/dat-ban'}>Đặt bàn</Link>
        </div>

        <section className="svm-reviews" aria-label="Đánh giá món ăn">
          <div className="svm-reviews-head">
            <h4>Đánh giá từ thực khách</h4>
            {feed && feed.count > 0 && (
              <span className="svm-reviews-score">
                <Star size={14} fill="currentColor" /> {feed.average.toFixed(1)} · {feed.count} đánh giá
              </span>
            )}
          </div>

          {customerSession ? (
            (eligibleDishIds === null || eligibleDishIds.includes(dish.id) || Boolean(feed?.reviews.some((r) => r.customerId === customerSession.customer.id))) ? (
            <form className="svm-review-form" onSubmit={handleReviewSubmit}>
              <div className="svm-star-picker" role="radiogroup" aria-label="Chọn số sao">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    role="radio"
                    aria-checked={rating === star}
                    aria-label={`${star} sao`}
                    className={star <= rating ? 'is-on' : ''}
                    onClick={() => setRating(star)}
                  >
                    <Star size={18} fill={star <= rating ? 'currentColor' : 'none'} />
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                maxLength={1000}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Chia sẻ cảm nhận của bạn về hương vị, cách trình bày…"
              />
              <div className="svm-review-submit">
                {feedback && <span className="svm-review-feedback">{feedback}</span>}
                <button type="submit" className="sv-button sv-button--small" disabled={busy}>
                  {busy ? 'Đang gửi…' : 'Gửi đánh giá'}
                </button>
              </div>
            </form>
            ) : (
              <p className="svm-review-login">
                Bạn cần đặt và hoàn thành đơn có món này để gửi đánh giá.
              </p>
            )
          ) : (
            <p className="svm-review-login">
              <Link className="sv-text-link" to="/tai-khoan" onClick={onClose}>Đăng nhập hội viên để đánh giá món này</Link>
            </p>
          )}

          {feed && feed.reviews.length > 0 ? (
            <ul className="svm-review-list">
              {feed.reviews.map((rev) => (
                <li key={rev.id} className="svm-review-item">
                  <div className="svm-review-meta">
                    <strong>{rev.customerName}</strong>
                    {rev.verifiedPurchase && <span className="svm-verified"><CheckCircle2 size={12} /> Đã dùng bữa</span>}
                    <span className="svm-review-stars" aria-label={`${rev.rating} sao`}>
                      {'★'.repeat(rev.rating)}{'☆'.repeat(5 - rev.rating)}
                    </span>
                    {customerSession?.customer.id === rev.customerId && (
                      confirmDeleteId === rev.id ? (
                        <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                          <button type="button" className="svm-review-del" style={{ color: '#e59a8f' }} disabled={busy} onClick={() => void handleDelete(rev.id)}>
                            Xóa?
                          </button>
                          <button type="button" className="svm-review-del" disabled={busy} onClick={() => setConfirmDeleteId(null)}>
                            Huỷ
                          </button>
                        </span>
                      ) : (
                        <button type="button" className="svm-review-del" aria-label="Xóa đánh giá của tôi" disabled={busy} onClick={() => setConfirmDeleteId(rev.id)}>
                          <Trash2 size={13} />
                        </button>
                      )
                    )}
                  </div>
                  {rev.comment && <p>{rev.comment}</p>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="svm-review-empty">Chưa có đánh giá nào cho món này. Hãy là người đầu tiên chia sẻ cảm nhận.</p>
          )}
        </section>
      </div>
    </div>}
  </dialog>
}

export function SiteMenuShowcase({ branch }: { branch?: WebsiteBranch }) {
  const [state, setState] = useState<MenuState>({ status: 'loading', categories: [], dishes: [] })
  const [ratings, setRatings] = useState<Record<string, DishRatingSummary>>({})
  const [open, setOpen] = useState<MenuDish | null>(null)
  const [takeawayDish, setTakeawayDish] = useState<SelectedTakeawayDish | null>(null)
  const [activeCategory, setActiveCategory] = useState<number | null>(null)
  const cart = useTakeawayCart()
  const cartSummary = cartTotals(cart)

  const refreshRatings = useCallback(() => {
    fetchReviewSummary().then(setRatings).catch(() => undefined)
  }, [])

  useEffect(() => {
    let alive = true
    setState(current => ({ ...current, status: 'loading' }))
    loadMenu(branch)
      .then(menu => { if (alive) setState({ status: 'ready', ...menu }) })
      .catch(() => { if (alive) setState({ status: 'error', categories: [], dishes: [] }) })
    refreshRatings()
    return () => { alive = false }
  }, [branch, refreshRatings])

  const groups = useMemo(() => state.categories
    .map(category => ({ category, dishes: state.dishes.filter(dish => dish.categoryId === category.id) }))
    .filter(group => group.dishes.length > 0), [state])

  // Highlights the category chip of the section being read
  useEffect(() => {
    if (!groups.length || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(entries => {
      const visible = entries.filter(entry => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
      if (visible) setActiveCategory(Number((visible.target as HTMLElement).dataset.category))
    }, { rootMargin: '-150px 0px -50% 0px' })
    document.querySelectorAll('.svm-category').forEach(section => observer.observe(section))
    return () => observer.disconnect()
  }, [groups])

  const jump = (id: number) => {
    setActiveCategory(id)
    document.getElementById(`danh-muc-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const categoryName = open ? state.categories.find(category => category.id === open.categoryId)?.name : undefined

  return <>
    {groups.length > 0 && (
      <nav className="svm-bar" aria-label="Chọn danh mục món ăn">
        <div className="svm-bar-inner sv-container">
          <div className="svm-cats">{groups.map(({ category }) => <button type="button" key={category.id} className={activeCategory === category.id ? 'is-active' : ''} onClick={() => jump(category.id)}>{category.name}</button>)}</div>
        </div>
      </nav>
    )}

    <div className="svm-menu sv-container">
      {state.status === 'loading' && <div className="svm-skeleton" aria-label="Đang tải thực đơn"><span/><span/><span/><span/><span/></div>}

      {state.status === 'ready' && groups.map((group, index) => <CategorySection key={group.category.id} category={group.category} dishes={group.dishes} ratings={ratings} index={index} total={groups.length} onOpen={setOpen}/>)}

      {(state.status === 'error' || (state.status === 'ready' && groups.length === 0)) && <div className="svm-fallback">
        <p className="svm-fallback-note">{state.status === 'error' ? 'Chưa tải được thực đơn lúc này. Dưới đây là vài món tiêu biểu của Savoris.' : 'Thực đơn đang được cập nhật. Dưới đây là vài món tiêu biểu của Savoris.'}</p>
        <div className="sv-menu-dishes">{websiteContent.dishes.map(dish => <article key={dish.name}><img src={dish.image} alt={dish.alt} loading="lazy"/><div><span className="sv-eyebrow">{dish.category}</span><h2>{dish.name}</h2><p>{dish.description}</p></div></article>)}</div>
      </div>}
    </div>

    <DishDialog
      dish={open}
      categoryName={categoryName}
      branch={branch}
      onClose={() => setOpen(null)}
      onOrderTakeaway={(dish, catName) => {
        setOpen(null)
        setTakeawayDish({
          id: dish.id,
          name: dish.name,
          categoryName: catName,
          imageUrl: dish.imageUrl,
          unit: dish.unit,
          price: dish.price,
          available: dish.available,
          takeawayAvailable: dish.takeawayAvailable,
        })
      }}
      onReviewsChanged={refreshRatings}
    />

    <TakeawayOrderModal
      dish={takeawayDish}
      branch={branch}
      onClose={() => setTakeawayDish(null)}
    />

    {cartSummary.totalCount > 0 && !takeawayDish && (
      <Link
        className="svt-float-cart"
        to={cart.branch?.slug ? `/mang-ve/${cart.branch.slug}` : '/mang-ve'}
        aria-label={`Xem giỏ mang về gồm ${cartSummary.totalCount} món`}
      >
        <ShoppingBag size={16} aria-hidden="true" />
        <span>Giỏ mang về{cart.branch ? ` · ${cart.branch.code}` : ''}</span>
        <span className="svt-float-badge">{cartSummary.totalCount}</span>
        <strong>{money(cartSummary.subtotal)}</strong>
      </Link>
    )}
  </>
}
