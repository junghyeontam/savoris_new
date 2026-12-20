import { AlertCircle, CheckCircle2, Minus, Plus, ShoppingBag, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ApiError, get } from '../../api/client'
import { branchLabel, formatBranchAddress, mediaUrl, resolvePublicBranches } from '../../api/site'
import type { BranchMenuItemResponse, GuestTableResponse, PublicBranchResponse } from '../../api/types'
import { type WebsiteBranch } from '../../content/website'
import { cloudinaryDeliveryUrl } from '../../lib/cloudinary'
import { money } from '../../lib/format'
import {
  addItemToCart,
  branchSlugOf,
  cartTotals,
  syncCartWithBranchMenu,
  toCartBranch,
  useTakeawayCart,
} from '../../lib/takeaway-cart'
import './takeaway-site.css'

export interface SelectedTakeawayDish {
  id: number
  name: string
  categoryName?: string
  imageUrl?: string
  unit?: string
  price: number
  available?: boolean
  takeawayAvailable?: boolean
}

export function TakeawayOrderModal({
  dish,
  branch: contextBranch,
  onClose,
}: {
  dish: SelectedTakeawayDish | null
  branch?: WebsiteBranch
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const navigate = useNavigate()
  const cart = useTakeawayCart()
  const totals = cartTotals(cart)

  const [branches, setBranches] = useState<PublicBranchResponse[]>([])
  const [branchesLoading, setBranchesLoading] = useState(false)
  const [branchesError, setBranchesError] = useState('')
  const [selectedBranchId, setSelectedBranchId] = useState<number | ''>('')
  const [branchMenu, setBranchMenu] = useState<BranchMenuItemResponse[] | null>(null)
  const [menuLoading, setMenuLoading] = useState(false)
  const [menuError, setMenuError] = useState('')

  const [quantity, setQuantity] = useState(1)
  const [note, setNote] = useState('')
  const [addedFeedback, setAddedFeedback] = useState('')
  const [failedPhotoSrc, setFailedPhotoSrc] = useState<string | null>(null)

  useEffect(() => {
    const el = dialogRef.current
    if (!el) return
    if (dish && !el.open) el.showModal?.()
    if (!dish && el.open) el.close?.()
  }, [dish])

  // Load active branches when modal opens
  useEffect(() => {
    if (!dish) return
    setQuantity(1)
    setNote('')
    setAddedFeedback('')
    setBranchesLoading(true)
    setBranchesError('')
    let alive = true
    get<PublicBranchResponse[]>('/public/branches')
      .then((rows) => {
        if (!alive) return
        const list = resolvePublicBranches(Array.isArray(rows) ? rows : [])
        setBranches(list)
        // Prefer: (1) current branch page context, (2) existing cart branch, (3) blank so customer actively chooses
        if (contextBranch) {
          const hit = list.find((b) => b.code?.toUpperCase() === contextBranch.code.toUpperCase())
          if (hit?.id) {
            setSelectedBranchId(hit.id)
            return
          }
        }
        if (cart.branch?.id && list.some((b) => b.id === cart.branch?.id)) {
          setSelectedBranchId(cart.branch.id)
          return
        }
        setSelectedBranchId('')
      })
      .catch((err) => {
        if (alive) setBranchesError(err instanceof ApiError ? err.message : 'Không tải được danh sách chi nhánh.')
      })
      .finally(() => {
        if (alive) setBranchesLoading(false)
      })
    return () => {
      alive = false
    }
  }, [dish?.id, contextBranch?.code])

  // Load live branch menu whenever branch changes to verify availability & real backend price
  useEffect(() => {
    if (!dish || !selectedBranchId) {
      setBranchMenu(null)
      setMenuError('')
      return
    }
    let alive = true
    setMenuLoading(true)
    setMenuError('')
    get<GuestTableResponse>(`/public/branches/${selectedBranchId}/menu`)
      .then((res) => {
        if (alive) setBranchMenu(Array.isArray(res.menu) ? res.menu : [])
      })
      .catch((err) => {
        if (alive) {
          setBranchMenu(null)
          setMenuError(err instanceof ApiError ? err.message : 'Không kiểm tra được thực đơn chi nhánh.')
        }
      })
      .finally(() => {
        if (alive) setMenuLoading(false)
      })
    return () => {
      alive = false
    }
  }, [dish?.id, selectedBranchId])

  const selectedBranch = useMemo(
    () => branches.find((b) => b.id === Number(selectedBranchId)) ?? null,
    [branches, selectedBranchId],
  )

  const liveDish = useMemo(() => {
    if (!dish || !branchMenu) return null
    return branchMenu.find((m) => m.menuItemId === dish.id) ?? null
  }, [dish, branchMenu])

  const effectivePrice = liveDish?.price != null ? Number(liveDish.price) : dish?.price ?? 0
  const branchSwitching = Boolean(
    selectedBranch?.id && cart.branch?.id && cart.items.length > 0 && selectedBranch.id !== cart.branch.id,
  )

  const availability = useMemo(() => {
    if (!dish) return { ok: false, tone: 'warn' as const, text: '' }
    if (dish.takeawayAvailable === false) {
      return { ok: false, tone: 'bad' as const, text: 'Món này chỉ phục vụ dùng tại nhà hàng, không hỗ trợ mang về.' }
    }
    if (!selectedBranch) {
      return { ok: false, tone: 'warn' as const, text: 'Vui lòng chọn chi nhánh nhận món để kiểm tra giá và tình trạng còn món.' }
    }
    if (selectedBranch.transferAvailable === false) {
      return { ok: false, tone: 'bad' as const, text: 'Chi nhánh này chưa cấu hình tài khoản chuyển khoản riêng (VietQR), hiện tạm khóa đặt mang về trực tuyến.' }
    }
    if (selectedBranch.acceptingTakeaway === false) {
      return { ok: false, tone: 'bad' as const, text: 'Chi nhánh này hiện tạm ngưng nhận đơn mang về hoặc bếp đang quá tải.' }
    }
    if (menuLoading) {
      return { ok: false, tone: 'warn' as const, text: 'Đang kiểm tra giá và tình trạng món tại chi nhánh…' }
    }
    if (menuError) {
      return { ok: false, tone: 'bad' as const, text: menuError }
    }
    if (branchMenu && !liveDish) {
      return { ok: false, tone: 'bad' as const, text: 'Món này hiện không bán tại chi nhánh đã chọn.' }
    }
    if (liveDish?.takeawayAvailable === false) {
      return { ok: false, tone: 'bad' as const, text: 'Món này chỉ phục vụ tại bàn, không bán mang về.' }
    }
    if (liveDish && (liveDish.available === false || liveDish.outOfStock)) {
      return { ok: false, tone: 'bad' as const, text: 'Món đang tạm hết tại chi nhánh này.' }
    }
    return {
      ok: true,
      tone: 'ok' as const,
      text: `Đang mở bán mang về tại ${selectedBranch.code} · ${selectedBranch.name}${selectedBranch.estimatedWaitMinutes ? ` (chờ khoảng ${selectedBranch.estimatedWaitMinutes} phút)` : ''}.`,
    }
  }, [dish, selectedBranch, menuLoading, menuError, branchMenu, liveDish])

  function handleAddToCart() {
    if (!dish || !selectedBranch || !branchMenu || !availability.ok) return
    const targetBranch = toCartBranch(selectedBranch)
    if (cart.branch?.id && cart.branch.id !== targetBranch.id && cart.items.length > 0) {
      syncCartWithBranchMenu(targetBranch, branchMenu)
    }
    addItemToCart(targetBranch, {
      menuItemId: dish.id,
      name: liveDish?.name ?? dish.name,
      categoryName: dish.categoryName,
      imageUrl: liveDish?.imageUrl ?? dish.imageUrl,
      unit: liveDish?.unit ?? dish.unit,
      price: effectivePrice,
      quantity,
      notes: note,
    })
    setAddedFeedback(`Đã thêm ${quantity} × ${dish.name} vào giỏ mang về.`)
  }

  function openCartPage() {
    const targetSlug = selectedBranch ? branchSlugOf(selectedBranch) : cart.branch?.slug
    onClose()
    navigate(targetSlug ? `/mang-ve/${targetSlug}` : '/mang-ve')
  }

  const photoUrl = dish?.imageUrl ? mediaUrl(cloudinaryDeliveryUrl(dish.imageUrl, 'f_auto,q_auto,w_320')) : undefined

  return (
    <dialog
      ref={dialogRef}
      className="svt-dialog"
      aria-label={dish ? `Đặt món mang về: ${dish.name}` : 'Đặt món mang về'}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      {dish && (
        <div className="svt-modal">
          <div className="svt-modal-head">
            <div>
              <span className="svt-kicker">SAVORIS — TAKEAWAY</span>
              <h2>Đặt món mang về</h2>
            </div>
            <div className="svt-head-right">
              {totals.totalCount > 0 && (
                <button type="button" className="svt-cart-chip" onClick={openCartPage} aria-label="Xem giỏ hàng">
                  <ShoppingBag size={14} /> {totals.totalCount}
                </button>
              )}
              <button type="button" className="svt-close-btn" onClick={onClose} aria-label="Đóng">
                <X size={18} />
              </button>
            </div>
          </div>

          <div className="svt-dish-card">
            <div className="svt-dish-thumb">
              {photoUrl && failedPhotoSrc !== photoUrl ? (
                <img src={photoUrl} alt={dish.name} onError={() => setFailedPhotoSrc(photoUrl)} />
              ) : (
                dish.name.charAt(0)
              )}
            </div>
            <div className="svt-dish-meta">
              <h3>{liveDish?.name ?? dish.name}</h3>
              <p className="svt-dish-sub">
                {[dish.categoryName, liveDish?.unit ?? dish.unit].filter(Boolean).join(' · ') || 'Món ăn Savoris'}
              </p>
              <div className="svt-dish-price">
                {money(effectivePrice)}
              </div>
            </div>
          </div>

          <div className="svt-divider" />

          <div className="svt-field">
            <label htmlFor="svt-branch-select">Chi nhánh nhận món</label>
            <select
              id="svt-branch-select"
              className="svt-select"
              value={selectedBranchId}
              disabled={branchesLoading}
              onChange={(e) => {
                setSelectedBranchId(e.target.value ? Number(e.target.value) : '')
                setAddedFeedback('')
              }}
            >
              <option value="">{branchesLoading ? 'Đang tải chi nhánh…' : 'Chọn chi nhánh nhận món'}</option>
              {branches.map((b) => {
                const addr = b.address && b.name && b.address.trim().toLowerCase() === b.name.trim().toLowerCase()
                  ? formatBranchAddress(undefined, b.city)
                  : formatBranchAddress(b.address, b.city)
                return (
                  <option key={b.id} value={b.id}>
                    {branchLabel(b)}{addr ? ` — ${addr}` : ''}{b.acceptingTakeaway === false ? ' (Tạm ngưng mang về)' : ''}
                  </option>
                )
              })}
            </select>
            {branchesError && <div className="svt-status-pill svt-status-pill--bad"><AlertCircle size={14} /> {branchesError}</div>}
            {!branchesError && availability.text && (
              <div className={`svt-status-pill svt-status-pill--${availability.tone}`}>
                {availability.tone === 'ok' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                <span>{availability.text}</span>
              </div>
            )}
          </div>

          <div className="svt-qty-row">
            <span>Số lượng</span>
            <div className="svt-qty-ctrl">
              <button
                type="button"
                className="svt-qty-btn"
                aria-label="Giảm số lượng"
                disabled={quantity <= 1}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              >
                <Minus size={15} />
              </button>
              <span className="svt-qty-val" data-testid="takeaway-modal-qty">{quantity}</span>
              <button
                type="button"
                className="svt-qty-btn"
                aria-label="Tăng số lượng"
                disabled={quantity >= 50}
                onClick={() => setQuantity((q) => Math.min(50, q + 1))}
              >
                <Plus size={15} />
              </button>
            </div>
          </div>

          <div className="svt-field">
            <label htmlFor="svt-item-note">Ghi chú món ăn</label>
            <textarea
              id="svt-item-note"
              className="svt-textarea"
              maxLength={255}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ví dụ: Không hành, để riêng mắm tôm, ít cay…"
            />
          </div>

          <div className="svt-subtotal-row">
            <span>Tạm tính ({quantity} phần)</span>
            <strong>{money(effectivePrice * quantity)}</strong>
          </div>

          {addedFeedback && (
            <div className="svt-status-pill svt-status-pill--ok" role="status">
              <CheckCircle2 size={14} /> <span>{addedFeedback}</span>
            </div>
          )}

          <button
            type="button"
            className="svt-btn svt-btn--gold"
            disabled={!availability.ok}
            onClick={handleAddToCart}
          >
            <ShoppingBag size={16} /> {branchSwitching ? 'Chuyển chi nhánh & thêm vào giỏ' : 'Thêm vào giỏ hàng'}
          </button>

          <div className="svt-btn-row">
            <button type="button" className="svt-btn svt-btn--outline" onClick={onClose}>
              Tiếp tục chọn món
            </button>
            <button
              type="button"
              className="svt-btn svt-btn--outline"
              disabled={totals.totalCount === 0 && !selectedBranch}
              onClick={openCartPage}
            >
              Xem giỏ hàng{totals.totalCount > 0 ? ` (${totals.totalCount})` : ''}
            </button>
          </div>
        </div>
      )}
    </dialog>
  )
}
