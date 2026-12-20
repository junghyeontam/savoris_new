import { useEffect, useMemo, useState, type ClipboardEvent, type DragEvent, type FormEvent } from 'react'
import { ImagePlus, Layers, Plus, Save, Trash2, UtensilsCrossed, X } from 'lucide-react'
import { ApiError, del, get, post, put, upload } from '../api/client'
import { mediaUrl } from '../api/site'
import type { BranchMenuItemResponse, BranchResponse, MenuCategoryResponse, MenuItemResponse } from '../api/types'
import { useOptionalAuth } from '../auth'
import { useLiveBranch } from '../admin/shared'
import { confirmDialog } from '../components/ui/Dialog'
import { readIntInput } from '../lib/number-input'
import './menu-management-page.css'

type CategoryDraft = { id?: number; name: string; sortOrder: string; isActive: boolean }
type ItemDraft = {
  id?: number; code: string; name: string; description: string; categoryId: number; basePrice: string; branchPrice: string
  imageUrl: string; unit: string; isActive: boolean; needsKitchen: boolean; takeawayAvailable: boolean
  // Which screen prepares it: the kitchen, or the bar for drinks
  station: 'KITCHEN' | 'BAR'
}
const emptyItem = (): ItemDraft => ({ code: '', name: '', description: '', categoryId: 0, basePrice: '', branchPrice: '', imageUrl: '', unit: 'phần', isActive: true, needsKitchen: true, takeawayAvailable: true, station: 'KITCHEN' })

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024

function MenuRowThumb({ src }: { src?: string }) {
  const resolved = mediaUrl(src)
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  if (resolved && failedSrc !== resolved) {
    return <img src={resolved} alt="" loading="lazy" onError={() => setFailedSrc(resolved)} />
  }
  return <span className="menu-no-image">Ảnh</span>
}

function inferStationFromCategory(categoryName?: string): 'KITCHEN' | 'BAR' {
  if (!categoryName) return 'KITCHEN'
  const norm = categoryName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
  if (
    norm.includes('do uong') ||
    norm.includes('thuc uong') ||
    norm.includes('nuoc uong') ||
    norm.includes('pha che') ||
    norm.includes('tra ') ||
    norm.includes('ca phe') ||
    norm.includes('sinh to') ||
    norm.includes('bia') ||
    /\bbar\b/.test(norm)
  ) {
    return 'BAR'
  }
  return 'KITCHEN'
}

export function MenuManagementPage() {
  const auth = useOptionalAuth()
  const canManageChain = auth ? (auth.can('MENU_MANAGE') && auth.chainWide) : true
  const canToggleAvailability = auth ? auth.can('MENU_AVAILABILITY') : false
  const fixedBranchId = !canManageChain && auth?.branchId ? auth.branchId : null

  const [tab, setTab] = useState<'items' | 'categories'>('items')
  const [categories, setCategories] = useState<MenuCategoryResponse[]>([])
  const [items, setItems] = useState<MenuItemResponse[]>([])
  const [branches, setBranches] = useState<BranchResponse[]>([])
  const [branchId, setBranchId] = useState<number | null>(fixedBranchId)
  const [branchMenu, setBranchMenu] = useState<BranchMenuItemResponse[]>([])
  const [editingCategory, setEditingCategory] = useState<CategoryDraft | null>(null)
  const [itemDraft, setItemDraft] = useState<ItemDraft | null>(null)
  const [offeredBranchIds, setOfferedBranchIds] = useState<number[]>([])
  const [imageUploading, setImageUploading] = useState(false)
  const [previewFailed, setPreviewFailed] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [modalError, setModalError] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})

  async function load() {
    setError('')
    try {
      const [categoryRows, itemRows, branchRows] = await Promise.all([
        get<MenuCategoryResponse[]>('/menu-categories/search?q='),
        get<MenuItemResponse[]>('/menu-items/search?q='),
        get<BranchResponse[]>('/branches'),
      ])
      setCategories(categoryRows.filter((category) => category.isActive !== false).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)))
      setItems(itemRows.filter((item) => item.isActive !== false).sort((a, b) => (a.categoryId ?? 0) - (b.categoryId ?? 0) || (a.name ?? '').localeCompare(b.name ?? '', 'vi')))
      setBranches(branchRows)
      setBranchId((current) => fixedBranchId ?? current ?? branchRows[0]?.id ?? null)
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Không tải được thực đơn') }
    finally { setLoading(false) }
  }

  async function refreshBranchMenu(id = branchId) {
    if (!id) { setBranchMenu([]); return }
    try { setBranchMenu(await get<BranchMenuItemResponse[]>(`/branches/${id}/menu`)) }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Không tải được menu chi nhánh') }
  }

  useEffect(() => { void load() }, [])
  useEffect(() => {
    void refreshBranchMenu(branchId)
  }, [branchId])
  useLiveBranch(branchId ?? undefined, () => { void refreshBranchMenu(branchId) })

  const orderedCategories = useMemo(() => categories, [categories])
  const categoryName = (id?: number) => categories.find((category) => category.id === id)?.name ?? 'Chưa có danh mục'

  async function saveCategory(event: FormEvent) {
    event.preventDefault()
    if (!editingCategory) return
    setBusy(true); setError('')
    try {
      const payload = { name: editingCategory.name.trim(), sortOrder: editingCategory.sortOrder.trim() === '' ? 0 : Number(editingCategory.sortOrder), isActive: editingCategory.isActive }
      if (editingCategory.id) await put(`/menu-categories/${editingCategory.id}`, payload)
      else await post('/menu-categories', payload)
      setEditingCategory(null); await load()
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Không lưu được danh mục') }
    finally { setBusy(false) }
  }

  async function removeCategory(category: MenuCategoryResponse) {
    if (!category.id || !(await confirmDialog({
      title: `Ẩn danh mục "${category.name}"?`,
      message: 'Các món trong danh mục sẽ ngừng hiển thị trên thực đơn.',
      confirmLabel: 'Ẩn danh mục',
      danger: true,
    }))) return
    try { await del(`/menu-categories/${category.id}`); await load() }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Không xóa được danh mục') }
  }

  function validateItem(draft: ItemDraft): Record<string, string> {
    const err: Record<string, string> = {}
    if (!draft.code.trim()) err.code = 'Vui lòng nhập mã món'
    if (!draft.name.trim()) err.name = 'Vui lòng nhập tên món'
    if (!draft.categoryId) err.categoryId = 'Vui lòng chọn danh mục'
    if (draft.basePrice === '' || Number(draft.basePrice) <= 0) err.basePrice = 'Giá phải lớn hơn 0'
    if (draft.branchPrice.trim() !== '' && (!Number.isFinite(Number(draft.branchPrice)) || Number(draft.branchPrice) < 0)) err.branchPrice = 'Giá chi nhánh không hợp lệ'
    const url = draft.imageUrl.trim()
    if (url) {
      if (url.length > 500) err.imageUrl = 'Đường dẫn ảnh tối đa 500 ký tự'
      else if (!/^(https?:\/\/|\/)/i.test(url)) err.imageUrl = 'Hãy bấm "Tải ảnh từ máy" hoặc dán link ảnh bắt đầu bằng https://'
    }
    return err
  }

  async function saveItem(event: FormEvent) {
    event.preventDefault()
    if (!itemDraft) return
    const errs = validateItem(itemDraft)
    if (Object.keys(errs).length > 0) { setErrors(errs); return }
    setErrors({})
    setBusy(true); setModalError('')
    try {
      const { id, branchPrice, ...fields } = itemDraft
      const payload = { ...fields, imageUrl: fields.imageUrl.trim(), basePrice: Number(fields.basePrice) }
      const savedItem = id
        ? await put<MenuItemResponse>(`/menu-items/${id}`, payload)
        : await post<MenuItemResponse>('/menu-items', payload)
      const itemId = savedItem.id ?? id
      if (itemId && itemDraft.isActive) await put(`/menu-items/${itemId}/branches`, { branchIds: offeredBranchIds })
      if (itemId && id && branchId && offeredBranchIds.includes(branchId)) {
        const before = branchMenu.find((row) => row.menuItemId === id)?.branchPrice
        const next = branchPrice.trim() === '' ? null : Number(branchPrice)
        if (next !== (before ?? null)) await put(`/branches/${branchId}/menu/${itemId}/price`, { price: next })
      }
      setItemDraft(null); setModalError(''); setDragOver(false); await load(); await refreshBranchMenu()
    } catch (e) { setModalError(e instanceof ApiError ? e.message : 'Không lưu được món') }
    finally { setBusy(false) }
  }

  async function editItem(item: MenuItemResponse) {
    if (!item.id) return
    setError(''); setModalError(''); setErrors({})
    setPreviewFailed(false)
    setDragOver(false)
    try {
      const offered = item.isActive !== false
        ? await get<{ branchId: number; offered: boolean }[]>(`/menu-items/${item.id}/branches`)
        : []
      setOfferedBranchIds(offered.filter((branch) => branch.offered).map((branch) => branch.branchId))
      setItemDraft({ id: item.id, code: item.code ?? '', name: item.name ?? '', description: item.description ?? '', categoryId: item.categoryId ?? 0, basePrice: item.basePrice != null ? String(item.basePrice) : '', branchPrice: branchMenu.find((row) => row.menuItemId === item.id)?.branchPrice?.toString() ?? '', imageUrl: item.imageUrl ?? '', unit: item.unit ?? 'phần', isActive: item.isActive !== false, needsKitchen: item.needsKitchen !== false, takeawayAvailable: item.takeawayAvailable !== false, station: item.station ?? 'KITCHEN' })
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Không tải được món') }
  }

  async function removeItem(item: MenuItemResponse) {
    if (!item.id || !(await confirmDialog({
      title: `Ẩn món "${item.name}"?`,
      message: 'Lịch sử đơn hàng sẽ được giữ lại.',
      confirmLabel: 'Ẩn món',
      danger: true,
    }))) return
    try { await del(`/menu-items/${item.id}`); await load(); await refreshBranchMenu() }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Không xóa được món') }
  }

  async function toggleOffered(item: MenuItemResponse, offered: boolean) {
    if (!item.id) return
    setBusy(true); setError('')
    try {
      const rows = await get<{ branchId: number; offered: boolean }[]>(`/menu-items/${item.id}/branches`)
      const selected = new Set(rows.filter((row) => row.offered).map((row) => row.branchId))
      if (branchId == null) return
      offered ? selected.add(branchId) : selected.delete(branchId)
      await put(`/menu-items/${item.id}/branches`, { branchIds: [...selected] })
      await load(); await refreshBranchMenu()
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Không cập nhật được chi nhánh bán món') }
    finally { setBusy(false) }
  }

  async function toggleAvailability(item: MenuItemResponse, nextAvailable: boolean) {
    if (!item.id || !branchId) return
    setBusy(true); setError('')
    try {
      await put(`/branches/${branchId}/menu/${item.id}/availability`, { available: nextAvailable })
      await refreshBranchMenu()
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Không cập nhật được tình trạng món') }
    finally { setBusy(false) }
  }

  async function uploadPhoto(file?: File) {
    if (!file) return
    if (file.size > MAX_UPLOAD_BYTES) {
      setModalError('Dung lượng ảnh vượt quá 5 MB — vui lòng chọn ảnh nhỏ hơn 5 MB.')
      return
    }
    setImageUploading(true); setModalError('')
    try {
      const response = await upload<{ url: string }>('/images', file, 'POST')
      setPreviewFailed(false)
      setErrors((prev) => {
        if (!prev.imageUrl) return prev
        const { imageUrl: _, ...rest } = prev
        return rest
      })
      setItemDraft((draft) => draft ? { ...draft, imageUrl: response.url } : draft)
    } catch (e) { setModalError(e instanceof ApiError ? e.message : 'Tải ảnh lên thất bại') }
    finally { setImageUploading(false) }
  }

  function handlePhotoDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault()
    setDragOver(false)
    if (imageUploading) return
    void uploadPhoto(event.dataTransfer.files?.[0])
  }

  function handlePhotoPaste(event: ClipboardEvent<HTMLElement>) {
    const items = event.clipboardData?.items
    if (!items) return
    for (const entry of Array.from(items)) {
      if (entry.type.startsWith('image/')) {
        const file = entry.getAsFile()
        if (file) {
          event.preventDefault()
          if (!imageUploading) void uploadPhoto(file)
        }
        break
      }
    }
  }

  if (loading) return <div className="ap-page"><div className="ap-empty">Đang tải thực đơn…</div></div>
  const visibleItems = canManageChain ? items : items.filter((item) => branchMenu.some((row) => row.menuItemId === item.id))
  return <div className="ap-page menu-page">
      <div className="ap-heading"><div><span className="ap-kicker">SAVORIS · QUẢN LÝ SẢN PHẨM</span><h1>Thực đơn</h1><p>{canManageChain ? 'Một giá chuẩn cho toàn chuỗi; đổi giá chỉ áp dụng cho đơn mới. Chọn chi nhánh để cài món được bán tại điểm đó.' : 'Bật hoặc tắt tình trạng còn món / hết món ngay tại chi nhánh; thay đổi áp dụng tức thì cho khách đặt online và POS.'}</p></div><div className="menu-head-actions">{tab === 'items' && canManageChain && <label className="menu-branch-scope"><span>Chi nhánh đang chỉnh</span><select aria-label="Chi nhánh đang chỉnh thực đơn" value={branchId ?? ''} onChange={(e) => setBranchId(Number(e.target.value) || null)}>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.code} · {branch.name}</option>)}</select></label>}{canManageChain && (tab === 'items' ? <button className="ap-primary" onClick={() => { setPreviewFailed(false); setDragOver(false); setModalError(''); setErrors({}); setItemDraft(emptyItem()); setOfferedBranchIds(branchId ? [branchId] : []) }}><Plus size={16}/> Thêm món</button> : <button className="ap-primary" onClick={() => setEditingCategory({ name: '', sortOrder: String(categories.length + 1), isActive: true })}><Plus size={16}/> Thêm danh mục</button>)}</div></div>

    {canManageChain && (
      <div className="ad-tabs menu-tabs" role="tablist" aria-label="Phân mục quản lý thực đơn">
        <button type="button" role="tab" aria-selected={tab === 'items'} className={tab === 'items' ? 'is-on' : ''} onClick={() => setTab('items')}>
          <UtensilsCrossed size={15} style={{ verticalAlign: '-2px', marginRight: 6 }} /> Món ăn ({items.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'categories'} className={tab === 'categories' ? 'is-on' : ''} onClick={() => setTab('categories')}>
          <Layers size={15} style={{ verticalAlign: '-2px', marginRight: 6 }} /> Danh mục ({categories.length})
        </button>
      </div>
    )}

    {error && <div className="menu-message is-error" role="alert">{error}</div>}

    {canManageChain && tab === 'categories' ? (
      <section className="menu-panel"><div className="menu-section-head"><div><h2>Danh mục</h2><p>Sắp xếp thứ tự hiển thị bằng số thứ tự. Ẩn danh mục sẽ đồng thời ẩn nhóm món trên trang khách.</p></div></div>
        {editingCategory && <form className="menu-category-form" onSubmit={saveCategory}><label>Tên danh mục<input required value={editingCategory.name} onChange={(e) => setEditingCategory({ ...editingCategory, name: e.target.value })}/></label><label>Thứ tự<input required type="number" min="0" value={editingCategory.sortOrder} onChange={(e) => setEditingCategory({ ...editingCategory, sortOrder: readIntInput(e) })}/></label><button disabled={busy}><Save size={15}/> Lưu</button><button type="button" className="menu-icon-button" aria-label="Đóng sửa danh mục" onClick={() => setEditingCategory(null)}><X size={16}/></button></form>}
        <div className="menu-category-list">{orderedCategories.map((category) => <div className="menu-category-row" key={category.id}><span>{category.sortOrder ?? 0}</span><strong>{category.name}</strong><button onClick={() => setEditingCategory({ id: category.id, name: category.name ?? '', sortOrder: String(category.sortOrder ?? 0), isActive: true })}>Sửa</button><button className="menu-danger" onClick={() => void removeCategory(category)} aria-label={`Ẩn ${category.name}`}><Trash2 size={15}/></button></div>)}</div>
      </section>
    ) : (
      <section className="menu-panel"><div className="menu-section-head"><div><h2>Món ăn</h2><p>{visibleItems.length} món đang hoạt động; {canManageChain ? 'trạng thái bán được cài riêng theo chi nhánh.' : 'chạm nút Còn món / Hết món để báo hết hàng tức thì.'}</p></div></div>
        <div className="menu-table-wrap"><table className="menu-table"><thead><tr><th>Món</th><th>Danh mục</th><th>Giá</th>{canManageChain && <th>Bán tại</th>}<th>Tình trạng</th>{canManageChain && <th className="menu-col-actions">Thao tác</th>}</tr></thead><tbody>{visibleItems.map((item) => { const branchItem = branchMenu.find((row) => row.menuItemId === item.id); const stationLabel = item.needsKitchen === false ? 'Lấy sẵn tại quầy' : item.station === 'BAR' ? 'Trạm Bar' : 'Trạm Bếp'; return <tr key={item.id}><td><div className="menu-dish-cell"><MenuRowThumb src={item.imageUrl} /><div><strong>{item.name}</strong><small>{item.code} · {stationLabel} · {item.description || 'Chưa có mô tả'}</small></div></div></td><td>{categoryName(item.categoryId)}</td><td className="menu-col-price">{new Intl.NumberFormat('vi-VN').format(branchItem?.price ?? item.basePrice ?? 0)} ₫{branchItem?.branchPrice != null && branchItem.branchPrice !== item.basePrice && <small className="menu-price-override" style={{display:'block'}}>Giá riêng · chuỗi {new Intl.NumberFormat('vi-VN').format(item.basePrice ?? 0)} ₫</small>}</td>{canManageChain && <td><label className="menu-inline-check"><input type="checkbox" checked={!!branchItem} disabled={busy || !branchId} onChange={(e) => void toggleOffered(item, e.target.checked)}/> {branchItem ? 'Đang bán' : 'Không bán'}</label></td>}<td>{branchItem ? (branchItem.outOfStock ? <button type="button" disabled className="menu-stock is-off" title="Món đã hết tồn kho tại chi nhánh — cần nhập thêm ở Kho & Cung ứng">Hết tồn kho</button> : canToggleAvailability ? <button type="button" disabled={busy} className={`menu-stock ${branchItem.available ? 'is-on' : 'is-off'}`} onClick={() => void toggleAvailability(item, !branchItem.available)} title="Bấm để đổi trạng thái còn món / hết món">{branchItem.available ? 'Còn món' : 'Hết món'}</button> : <span className={`menu-stock ${branchItem.available ? 'is-on' : 'is-off'}`} title="Chi nhánh tự báo hết món">{branchItem.available ? 'Còn món' : 'Hết món'}</span>) : <span className="menu-muted">—</span>}</td>{canManageChain && <td className="menu-col-actions"><div className="menu-row-actions"><button onClick={() => void editItem(item)}>Sửa</button><button className="menu-danger" onClick={() => void removeItem(item)} aria-label={`Ẩn món ${item.name}`}><Trash2 size={15}/></button></div></td>}</tr> })}</tbody></table>{visibleItems.length === 0 && <div className="ap-empty">Chưa có món. Hãy thêm danh mục và món đầu tiên.</div>}</div>
      </section>
    )}

    {itemDraft && <div className="menu-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) { setItemDraft(null); setModalError(''); setErrors({}); setDragOver(false) } }}><section className="menu-modal" role="dialog" aria-modal="true" aria-labelledby="menu-item-title"><div className="menu-modal-head"><h2 id="menu-item-title">{itemDraft.id ? 'Sửa món' : 'Thêm món'}</h2><button className="menu-icon-button" aria-label="Đóng" onClick={() => { setItemDraft(null); setModalError(''); setErrors({}); setDragOver(false) }}><X size={18}/></button></div><form onSubmit={saveItem}>
      {modalError && <div className="menu-message is-error" role="alert">{modalError}</div>}
      <div className="menu-form-grid"><label>Mã món<input disabled={!!itemDraft.id} value={itemDraft.code} onChange={(e) => setItemDraft({ ...itemDraft, code: e.target.value.trim().toUpperCase() })}/>{errors.code && <span className="menu-field-error">{errors.code}</span>}</label><label>Tên món<input value={itemDraft.name} onChange={(e) => setItemDraft({ ...itemDraft, name: e.target.value })}/>{errors.name && <span className="menu-field-error">{errors.name}</span>}</label><label>Danh mục<select value={itemDraft.categoryId || ''} onChange={(e) => {
        const nextCatId = Number(e.target.value)
        const cat = categories.find((c) => c.id === nextCatId)
        setItemDraft({
          ...itemDraft,
          categoryId: nextCatId,
          ...(!itemDraft.id ? { station: inferStationFromCategory(cat?.name), needsKitchen: true } : {}),
        })
      }}><option value="" disabled>Chọn danh mục</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select>{errors.categoryId && <span className="menu-field-error">{errors.categoryId}</span>}</label><label>Giá (VND)<input type="number" min="0" step="1000" value={itemDraft.basePrice} onChange={(e) => setItemDraft({ ...itemDraft, basePrice: readIntInput(e) })}/>{errors.basePrice && <span className="menu-field-error">{errors.basePrice}</span>}</label>{itemDraft.id && branchId != null && offeredBranchIds.includes(branchId) && <label>Giá tại chi nhánh {branches.find((b) => b.id === branchId)?.code} (VND)<input type="number" min="0" step="1000" placeholder="Để trống = giá chuỗi" value={itemDraft.branchPrice} onChange={(e) => setItemDraft({ ...itemDraft, branchPrice: readIntInput(e) })}/>{errors.branchPrice && <span className="menu-field-error">{errors.branchPrice}</span>}</label>}<label>Đơn vị<input value={itemDraft.unit} onChange={(e) => setItemDraft({ ...itemDraft, unit: e.target.value })}/></label><label className="menu-span-2">Mô tả<textarea rows={3} value={itemDraft.description} onChange={(e) => setItemDraft({ ...itemDraft, description: e.target.value })}/></label></div>
      <div className="menu-photo-field" onPaste={handlePhotoPaste}>
        <span>Ảnh món</span>
        <label
          className={`menu-photo-dropzone${dragOver ? ' is-dragover' : ''}`}
          onDragOver={(e) => { e.preventDefault(); if (!dragOver) setDragOver(true) }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handlePhotoDrop}
        >
          <ImagePlus size={18} />
          <span className="menu-photo-dropzone-copy">
            <strong>{imageUploading ? 'Đang tải lên…' : itemDraft.imageUrl ? 'Tải ảnh khác' : 'Tải ảnh từ máy'}</strong>
            <small>JPG, PNG, WebP, GIF tối đa 5 MB — bấm chọn, kéo-thả hoặc Ctrl+V dán ảnh</small>
          </span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            disabled={imageUploading}
            onChange={(e) => {
              void uploadPhoto(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
        {itemDraft.imageUrl.trim() && !previewFailed && (
          <img
            src={mediaUrl(itemDraft.imageUrl.trim())}
            alt="Ảnh xem trước món"
            onError={() => setPreviewFailed(true)}
          />
        )}
        {itemDraft.imageUrl.trim().startsWith('/api/v1/public/images/menu/') && !previewFailed && (
          <small className="menu-photo-ok">Đã tải ảnh lên hệ thống.</small>
        )}
        {itemDraft.imageUrl.trim() && previewFailed && (
          <div className="menu-photo-warn">
            {/^\/images\//i.test(itemDraft.imageUrl.trim())
              ? `Đường dẫn nội bộ "${itemDraft.imageUrl.trim()}" không tồn tại trên máy chủ. Để dùng ảnh trong máy tính, hãy bấm "Tải ảnh từ máy" (hoặc kéo-thả file ảnh vào khung trên) thay vì tự gõ tên file.`
              : 'Không tải được ảnh xem trước từ link này — hãy bấm "Tải ảnh từ máy" để tải file ảnh trực tiếp, hoặc dán link ảnh công khai (.jpg, .png, .webp, .gif).'}
          </div>
        )}
        <div className="menu-photo-url-row">
          <label className="menu-photo-url-label">
            Đường dẫn ảnh
            <input
              type="text"
              maxLength={500}
              placeholder="Hoặc dán link ảnh trực tiếp https://..."
              value={itemDraft.imageUrl}
              onChange={(e) => {
                setPreviewFailed(false)
                setItemDraft({ ...itemDraft, imageUrl: e.target.value })
              }}
            />
          </label>
          {itemDraft.imageUrl && (
            <button
              type="button"
              className="menu-secondary"
              onClick={() => {
                setPreviewFailed(false)
                setItemDraft({ ...itemDraft, imageUrl: '' })
              }}
            >
              Xóa ảnh
            </button>
          )}
        </div>
        {errors.imageUrl && <span className="menu-field-error menu-span-2">{errors.imageUrl}</span>}
      </div>
      <div className="menu-options"><label><input type="checkbox" checked={itemDraft.takeawayAvailable} onChange={(e) => setItemDraft({ ...itemDraft, takeawayAvailable: e.target.checked })}/> Bán mang về</label><label><input type="checkbox" checked={itemDraft.needsKitchen} onChange={(e) => setItemDraft({ ...itemDraft, needsKitchen: e.target.checked })}/> Qua màn hình Bếp / Bar (bỏ chọn nếu lấy sẵn tại quầy)</label><label>Trạm <select disabled={!itemDraft.needsKitchen} value={itemDraft.station} onChange={(e) => setItemDraft({ ...itemDraft, station: e.target.value as 'KITCHEN' | 'BAR' })}><option value="KITCHEN">Bếp</option><option value="BAR">Bar</option></select></label><label><input type="checkbox" checked={itemDraft.isActive} onChange={(e) => setItemDraft({ ...itemDraft, isActive: e.target.checked })}/> Đang hoạt động</label></div>
      <fieldset className="menu-branches"><legend>Chi nhánh bán món</legend>{branches.map((branch) => <label key={branch.id}><input type="checkbox" checked={offeredBranchIds.includes(branch.id!)} onChange={(e) => setOfferedBranchIds((ids) => e.target.checked ? [...ids, branch.id!] : ids.filter((id) => id !== branch.id))}/>{branch.code} · {branch.name}</label>)}<small>{itemDraft.id ? 'Bật thêm chi nhánh bán món này.' : 'Chọn chi nhánh sẽ bán món này.'}</small></fieldset>
      <div className="menu-modal-actions"><button type="button" className="menu-secondary" onClick={() => { setItemDraft(null); setModalError(''); setErrors({}); setDragOver(false) }}>Hủy</button><button disabled={busy || imageUploading || categories.length === 0}><Save size={15}/>{busy ? 'Đang lưu…' : 'Lưu món'}</button></div>
    </form></section></div>}
  </div>
}
