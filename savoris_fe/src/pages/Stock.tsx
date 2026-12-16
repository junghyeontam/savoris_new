import { Check, CreditCard, FileSpreadsheet, Flame, History, Package, PackageCheck, Plus, Save, Send, ShoppingBag, Trash2, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { ViewOnlyBadge, downloadExcel, todayIso } from '../admin/shared'
import { isOwner } from '../lib/access'
import { ApiError, get, post, put } from '../api/client'
import type { BranchResponse, IngredientResponse, InventoryResponse, PurchaseOrderResponse, SupplierResponse } from '../api/types'
import type { StockMovementResponse } from '../api/admin-types'
import { useAuth } from '../auth'
import { Empty, ErrorNotice, Loading } from '../components/Feedback'
import { Chip } from '../components/State'
import { useToast } from '../components/Toast'
import { Badge } from '../components/ui/Badge'
import { confirmDialog } from '../components/ui/Dialog'
import { Icon } from '../components/ui/Icon'
import { RowMenu } from '../components/ui/RowMenu'
import { dateTime, money, quantity } from '../lib/format'
import { VN_PHONE_ERROR, isValidVnPhone, normalizeVnPhone } from '../lib/phone'
import { useData } from '../lib/useData'
import { StockImport } from './StockImport'

type POView = Omit<PurchaseOrderResponse, 'status'> & {
  branchName?: string
  supplierName?: string
  status?: 'DRAFT' | 'ORDERED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED'
  receivedAmount?: number
  paidAmount?: number
  payableAmount?: number
  paymentStatus?: 'UNPAID' | 'PARTIAL' | 'PAID'
}

type InventoryView = InventoryResponse & {
  branchName?: string
  avgUnitCost?: number
}

type StockTab = 'stock' | 'import' | 'history'

interface DirectReceivePayload {
  branchId: number
  supplierId: number | null
  note?: string
  paid: boolean
  paymentMethod?: string
  items: { ingredientId: number; quantity: number; unitPrice: number }[]
}

const PO_STATUS: Record<string, { label: string; tone: 'neutral' | 'info' | 'ok' | 'bad' }> = {
  DRAFT: { label: 'Nháp, chờ duyệt', tone: 'neutral' },
  ORDERED: { label: 'Đã đặt, chờ hàng', tone: 'info' },
  PARTIALLY_RECEIVED: { label: 'Nhận một phần', tone: 'info' },
  RECEIVED: { label: 'Đã nhập kho', tone: 'ok' },
  CANCELLED: { label: 'Đã huỷ', tone: 'bad' },
}

const MOVEMENT_TYPE: Record<string, { label: string; tone: 'neutral' | 'info' | 'ok' | 'bad' }> = {
  IMPORT: { label: 'Nhập hàng', tone: 'ok' },
  ADJUSTMENT: { label: 'Kiểm kho', tone: 'info' },
  WASTE: { label: 'Báo hủy', tone: 'bad' },
  EXPORT_KITCHEN: { label: 'Xuất bếp', tone: 'neutral' },
  EXPORT_USAGE: { label: 'Xuất dùng', tone: 'neutral' },
  TRANSFER_IN: { label: 'Nhận chuyển kho', tone: 'ok' },
  TRANSFER_OUT: { label: 'Xuất chuyển kho', tone: 'info' },
}

const stockKey = (bId?: number, ingId?: number) => `${bId ?? 0}:${ingId ?? 0}`

export function Stock() {
  const { branchId, branches, can } = useAuth()
  const toast = useToast()
  const canManage = can('STOCK_MANAGE')
  const canExport = can('REPORT_EXPORT') || canManage
  const isChainView = branchId == null
  const branch = branches.find((b) => b.id === branchId)

  const ingredients = useData(() => get<IngredientResponse[]>('/ingredients'), [])
  const stock = useData(
    () => get<InventoryView[]>(branchId != null ? `/inventory/branch/${branchId}` : '/inventory'),
    [branchId],
  )
  const low = useData(
    () => get<InventoryView[]>(branchId != null ? `/inventory/branch/${branchId}/low-stock` : '/inventory/low-stock'),
    [branchId],
  )
  const orders = useData(
    () => get<POView[]>(branchId != null ? `/purchase-orders/branch/${branchId}` : '/purchase-orders'),
    [branchId],
  )
  const movements = useData(
    () => get<StockMovementResponse[]>(branchId != null ? `/inventory/branch/${branchId}/movements` : '/inventory/movements'),
    [branchId],
  )
  const suppliers = useData(() => get<SupplierResponse[]>('/suppliers'), [])

  const [tab, setTab] = useState<StockTab>('stock')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Tab 1: Stock filters, inline count drafts, waste modal, declaration modal
  const [searchText, setSearchText] = useState('')
  const [onlyLow, setOnlyLow] = useState(false)
  const [stockBranchFilter, setStockBranchFilter] = useState('ALL')
  const [countDrafts, setCountDrafts] = useState<Record<string, string>>({})
  const [wasteTarget, setWasteTarget] = useState<{ branchId: number; branchName?: string; ingredientId: number; name: string; unit?: string; maxQty: number } | null>(null)
  const [wasteQty, setWasteQty] = useState('')
  const [wasteReason, setWasteReason] = useState('')
  const [wasteError, setWasteError] = useState<string | null>(null)
  const [importModalOpen, setImportModalOpen] = useState(false)
  const [importTargetBranchId, setImportTargetBranchId] = useState<string>('')

  // Tab 2 & Tab 3 branch filters when in Toàn chuỗi mode
  const [ordersBranchFilter, setOrdersBranchFilter] = useState('ALL')
  const [historyBranchFilter, setHistoryBranchFilter] = useState('ALL')
  const [historyType, setHistoryType] = useState('ALL')
  const [historyIngredientId, setHistoryIngredientId] = useState('ALL')

  const ing = (id?: number) => ingredients.data?.find((i) => i.id === id)
  const branchLabel = (id?: number, fallback?: string | null) =>
    fallback || branches.find((b) => b.id === id)?.name || (id != null ? `#${id}` : '—')

  const lowKeys = new Set(low.data?.map((l) => stockKey(l.branchId ?? branchId, l.ingredientId)))
  const lowIngredientIds = new Set(low.data?.map((l) => l.ingredientId))

  const effectiveImportBranchId = branchId
    ?? (importTargetBranchId ? Number(importTargetBranchId) : branches[0]?.id)

  async function reloadAll() {
    await Promise.all([
      stock.reload(),
      low.reload(),
      orders.reload(),
      movements.reload(),
      ingredients.reload(),
      suppliers.reload(),
    ])
  }

  async function run(fn: () => Promise<unknown>, ok: string) {
    if (busy) return false
    setBusy(true)
    setError(null)
    try {
      await fn()
      toast(ok)
      await reloadAll()
      return true
    } catch (e) {
      setError(e instanceof ApiError ? (e.message || 'Có lỗi xảy ra') : 'Có lỗi xảy ra')
      return false
    } finally {
      setBusy(false)
    }
  }

  async function saveStockCount(targetBranchId: number, ingredientId: number, name: string) {
    const key = stockKey(targetBranchId, ingredientId)
    const raw = (countDrafts[key] ?? '').trim()
    if (!raw) return
    const value = Number(raw)
    if (!Number.isFinite(value) || value < 0) {
      toast('Số lượng kiểm kho phải lớn hơn hoặc bằng 0', true)
      return
    }
    const ok = await run(
      () => put(`/inventory/branch/${targetBranchId}/ingredient/${ingredientId}`, { quantity: value, notes: 'Kiểm kho' }),
      `Đã cập nhật ${name}`,
    )
    if (ok) {
      setCountDrafts((prev) => {
        const next = { ...prev }
        delete next[key]
        return next
      })
    }
  }

  function openWasteModal(targetBranchId: number, branchName: string | undefined, ingredientId: number, name: string, maxQty: number, unit?: string) {
    setWasteTarget({ branchId: targetBranchId, branchName, ingredientId, name, unit, maxQty })
    setWasteQty('')
    setWasteReason('')
    setWasteError(null)
  }

  async function submitWaste(e: FormEvent) {
    e.preventDefault()
    if (!wasteTarget || busy) return
    const qty = Number(wasteQty)
    if (!Number.isFinite(qty) || qty <= 0) {
      setWasteError('Số lượng hủy phải lớn hơn 0.')
      return
    }
    if (qty > wasteTarget.maxQty) {
      setWasteError(`Số lượng hủy không thể vượt quá tồn hiện tại (${quantity(wasteTarget.maxQty, wasteTarget.unit, 3)}).`)
      return
    }
    if (!wasteReason.trim()) {
      setWasteError('Vui lòng nhập lý do hủy.')
      return
    }
    const target = wasteTarget
    setBusy(true)
    setWasteError(null)
    try {
      await post(`/inventory/branch/${target.branchId}/waste`, {
        ingredientId: target.ingredientId,
        quantity: qty,
        reason: wasteReason.trim(),
      })
      toast(`Đã ghi nhận hủy ${target.name}`)
      setWasteTarget(null)
      await reloadAll()
    } catch (err) {
      setWasteError(err instanceof ApiError ? (err.message || 'Không ghi nhận được hao hụt') : 'Không ghi nhận được hao hụt')
    } finally {
      setBusy(false)
    }
  }

  async function settleSupplier(o: POView) {
    const remaining = o.payableAmount ?? Math.max(0, (o.receivedAmount ?? o.totalAmount ?? 0) - (o.paidAmount ?? 0))
    if (remaining <= 0) return
    const confirmed = await confirmDialog({
      title: `Thanh toán đủ cho ${o.code}?`,
      message: `Ghi nhận đã thanh toán ${money(remaining)} cho nhà cung cấp.`,
      confirmLabel: 'Thanh toán đủ',
      cancelLabel: 'Đóng',
    })
    if (!confirmed) return
    await run(
      () => post(`/purchase-orders/${o.id}/payments`, { amount: remaining, method: 'CASH' }),
      `Đã thanh toán đủ ${money(remaining)} cho ${o.code}`,
    )
  }

  const normalizedQuery = searchText.trim().toLowerCase()
  const filteredStock = [...(stock.data ?? [])]
    .sort((a, b) => {
      const aLow = Number(lowKeys.has(stockKey(a.branchId ?? branchId, a.ingredientId)))
      const bLow = Number(lowKeys.has(stockKey(b.branchId ?? branchId, b.ingredientId)))
      if (bLow !== aLow) return bLow - aLow
      return (a.branchId ?? 0) - (b.branchId ?? 0)
    })
    .filter((s) => {
      const rowBranchId = s.branchId ?? branchId
      if (isChainView && stockBranchFilter !== 'ALL' && String(rowBranchId) !== stockBranchFilter) return false
      const i = ing(s.ingredientId)
      const isLowOrOut = lowKeys.has(stockKey(rowBranchId, s.ingredientId)) || (s.quantity ?? 0) <= 0
      if (onlyLow && !isLowOrOut) return false
      if (!normalizedQuery) return true
      return (i?.name ?? '').toLowerCase().includes(normalizedQuery)
        || (i?.code ?? '').toLowerCase().includes(normalizedQuery)
        || (isChainView && branchLabel(rowBranchId, s.branchName).toLowerCase().includes(normalizedQuery))
    })

  const filteredOrders = (orders.data ?? []).filter((o) => {
    if (isChainView && ordersBranchFilter !== 'ALL' && String(o.branchId) !== ordersBranchFilter) return false
    return true
  })

  const filteredMovements = (movements.data ?? []).filter((m) => {
    if (isChainView && historyBranchFilter !== 'ALL' && String(m.branchId) !== historyBranchFilter) return false
    if (historyIngredientId !== 'ALL' && String(m.ingredientId) !== historyIngredientId) return false
    if (historyType === 'ALL') return true
    if (historyType === 'EXPORT') return m.type === 'EXPORT_KITCHEN' || m.type === 'EXPORT_USAGE'
    return m.type === historyType
  })
  const loadError = stock.error || orders.error || movements.error || low.error || ''

  function handleExportExcel() {
    const scopeSlug = branch ? (branch.code ?? `cn-${branch.id}`).toLowerCase() : 'toan-chuoi'
    if (tab === 'stock') {
      if (filteredStock.length === 0) {
        toast('Không có dữ liệu để xuất Excel', true)
        return
      }
      const rows = filteredStock.map((s) => {
        const rowBranchId = s.branchId ?? branchId
        const i = ing(s.ingredientId)
        const key = stockKey(rowBranchId, s.ingredientId)
        const isLow = lowKeys.has(key)
        const isOut = (s.quantity ?? 0) <= 0
        return [
          branchLabel(rowBranchId, s.branchName),
          i?.code ?? '',
          i?.name ?? `#${s.ingredientId}`,
          i?.unit ?? '',
          s.quantity ?? 0,
          i?.minStock ?? null,
          s.avgUnitCost ?? null,
          isOut ? 'Hết hàng' : isLow ? 'Sắp hết' : 'Đủ hàng',
        ]
      })
      downloadExcel(
        `ton-kho-${scopeSlug}-${todayIso()}`,
        'Tồn kho',
        ['Chi nhánh', 'Mã NL', 'Nguyên liệu', 'Đơn vị', 'Tồn hiện tại', 'Tồn tối thiểu', 'Giá vốn BQ (VND)', 'Trạng thái'],
        rows,
      )
      toast('Đã xuất file Excel')
      return
    }

    if (tab === 'import') {
      if (filteredOrders.length === 0) {
        toast('Không có dữ liệu để xuất Excel', true)
        return
      }
      const rows = filteredOrders.map((o) => {
        const payable = o.payableAmount ?? Math.max(0, (o.receivedAmount ?? o.totalAmount ?? 0) - (o.paidAmount ?? 0))
        const supName = o.supplierName ?? suppliers.data?.find((x) => x.id === o.supplierId)?.name ?? (o.supplierId != null ? `#${o.supplierId}` : 'Khách lẻ / Tự nhập')
        const itemsText = (o.items ?? []).map((it) => `${it.ingredientName ?? ''} (${quantity(it.receivedQuantity ?? it.quantity, it.unit, 3)})`).join('; ')
        const sMeta = PO_STATUS[o.status ?? 'DRAFT'] ?? PO_STATUS.DRAFT
        return [
          branchLabel(o.branchId, o.branchName),
          o.code ?? '',
          supName,
          itemsText,
          o.receivedAmount ?? o.totalAmount ?? 0,
          o.paidAmount ?? 0,
          payable,
          sMeta.label,
          o.paymentStatus === 'PAID' ? 'Đã thanh toán' : `Còn nợ ${payable}`,
          dateTime(o.receivedAt ?? o.createdAt),
        ]
      })
      downloadExcel(
        `phieu-nhap-kho-${scopeSlug}-${todayIso()}`,
        'Phiếu nhập hàng',
        ['Chi nhánh', 'Mã phiếu', 'Nhà cung cấp', 'Hàng đã nhập', 'Tổng tiền (VND)', 'Đã trả (VND)', 'Còn nợ (VND)', 'Trạng thái', 'Thanh toán', 'Thời gian'],
        rows,
      )
      toast('Đã xuất file Excel')
      return
    }

    if (filteredMovements.length === 0) {
      toast('Không có dữ liệu để xuất Excel', true)
      return
    }
    const rows = filteredMovements.map((m) => [
      branchLabel(m.branchId, m.branchName),
      dateTime(m.createdAt),
      (MOVEMENT_TYPE[m.type] ?? { label: m.type }).label,
      m.ingredientName ?? `#${m.ingredientId}`,
      m.unit ?? '',
      m.quantity,
      m.unitCost ?? null,
      m.note ?? '',
      m.createdByName ?? '',
    ])
    downloadExcel(
      `lich-su-kho-${scopeSlug}-${todayIso()}`,
      'Lịch sử kho',
      ['Chi nhánh', 'Thời gian', 'Loại', 'Nguyên liệu', 'Đơn vị', 'Thay đổi', 'Đơn giá (VND)', 'Ghi chú', 'Người thực hiện'],
      rows,
    )
    toast('Đã xuất file Excel')
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Kho &amp; nhập hàng · {branch ? branch.name : 'Toàn chuỗi'}{isOwner(can) && <ViewOnlyBadge />}</h1>
          <p>
            {isChainView
              ? 'Theo dõi tồn kho, phiếu nhập hàng và lịch sử xuất/nhập của tất cả cửa hàng.'
              : 'Quản lý tồn kho, nhập hàng 1 bước tính giá vốn bình quân, báo hủy và lịch sử xuất/nhập.'}
          </p>
        </div>
        {(canExport || (canManage && (branchId != null || branches.length > 0))) && (
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {canExport && (
              <button type="button" className="btn" onClick={handleExportExcel}>
                <Icon icon={FileSpreadsheet} /> Xuất Excel
              </button>
            )}
            {canManage && (branchId != null || branches.length > 0) && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  if (!importTargetBranchId && (branchId ?? branches[0]?.id) != null) {
                    setImportTargetBranchId(String(branchId ?? branches[0]?.id))
                  }
                  setImportModalOpen(true)
                }}
              >
                <Icon icon={Plus} /> Khai báo nguyên liệu / Excel
              </button>
            )}
          </div>
        )}
      </div>

      {(error || loadError) && <div style={{ marginBottom: 16 }}><ErrorNotice message={error || loadError} onRetry={() => { setError(null); void reloadAll() }} /></div>}

      <div className="stock-tabs-row">
        <div className="ad-tabs" role="tablist" aria-label="Phân mục kho">
          <button type="button" role="tab" aria-selected={tab === 'stock'} className={tab === 'stock' ? 'is-on' : ''} onClick={() => setTab('stock')}>
            <Package size={15} /> Tồn kho ({stock.data?.length ?? 0})
          </button>
          <button type="button" role="tab" aria-selected={tab === 'import'} className={tab === 'import' ? 'is-on' : ''} onClick={() => setTab('import')}>
            <ShoppingBag size={15} /> Nhập hàng ({orders.data?.length ?? 0})
          </button>
          <button type="button" role="tab" aria-selected={tab === 'history'} className={tab === 'history' ? 'is-on' : ''} onClick={() => setTab('history')}>
            <History size={15} /> Lịch sử xuất / nhập
          </button>
        </div>
        {(low.data?.length ?? 0) > 0
          ? <Badge tone="warning">{low.data!.length} nguyên liệu sắp hết</Badge>
          : <Badge tone="success">Đủ hàng</Badge>}
      </div>

      {tab === 'stock' && (
          <div className="panel">
            <div className="stock-toolbar">
              <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                {isChainView && (
                  <select
                    className="select"
                    aria-label="Lọc chi nhánh tồn kho"
                    value={stockBranchFilter}
                    onChange={(e) => setStockBranchFilter(e.target.value)}
                  >
                    <option value="ALL">Tất cả chi nhánh</option>
                    {branches.map((b) => (
                      <option key={b.id} value={String(b.id)}>{b.name}</option>
                    ))}
                  </select>
                )}
                <input
                  className="input"
                  type="search"
                  placeholder="Tìm nguyên liệu..."
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  style={{ width: 240 }}
                />
                {(low.data?.length ?? 0) > 0 && (
                  <label className="row" style={{ gap: 6, fontSize: 13, cursor: 'pointer' }}>
                    <input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} />
                    Chỉ xem sắp hết / hết
                  </label>
                )}
              </div>
              <span className="muted" style={{ fontSize: 13 }}>
                {filteredStock.length} dòng tồn kho
              </span>
            </div>

            {stock.loading ? <Loading /> : (stock.data?.length ?? 0) === 0 ? (
              <Empty
                title={isChainView ? 'Chưa có tồn kho ở cửa hàng nào' : 'Chi nhánh chưa có tồn kho'}
                action={canManage && (branchId != null || branches.length > 0) ? (
                  <button type="button" className="btn btn-primary" onClick={() => setImportModalOpen(true)}>
                    Khai báo nguyên liệu ngay
                  </button>
                ) : undefined}
              />
            ) : filteredStock.length === 0 ? (
              <Empty title="Không tìm thấy nguyên liệu phù hợp" />
            ) : (
              <table className="data">
                <thead>
                  <tr>
                    {isChainView && <th>Chi nhánh</th>}
                    <th>Nguyên liệu</th>
                    <th className="right">Tồn hiện tại</th>
                    <th className="right">Tồn tối thiểu</th>
                    <th className="right">Giá vốn BQ</th>
                    {canManage && <th>Kiểm kho / Hủy</th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredStock.map((s) => {
                    const rowBranchId = s.branchId ?? branchId!
                    const rowBranchName = branchLabel(rowBranchId, s.branchName)
                    const rowIngId = s.ingredientId!
                    const i = ing(rowIngId)
                    const key = stockKey(rowBranchId, rowIngId)
                    const isLow = lowKeys.has(key)
                    const isOut = (s.quantity ?? 0) <= 0
                    const draft = countDrafts[key] ?? ''
                    return (
                      <tr key={s.id ?? key} className={isOut ? 'row-danger' : isLow ? 'row-warning' : undefined}>
                        {isChainView && <td className="cell-muted">{rowBranchName}</td>}
                        <td>
                          <span className="with-avatar">
                            <span className="cell-strong">{i?.name ?? `#${rowIngId}`}</span>
                            {isOut ? <Badge tone="danger">Hết hàng</Badge> : isLow && <Badge tone="warning">Sắp hết</Badge>}
                          </span>
                        </td>
                        <td className="right cell-strong">{quantity(s.quantity, i?.unit, 3)}</td>
                        <td className="right cell-muted">{i?.minStock != null ? quantity(i.minStock, i?.unit, 3) : '—'}</td>
                        <td className="right cell-muted">{s.avgUnitCost ? money(s.avgUnitCost) : '—'}</td>
                        {canManage && (
                          <td>
                            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                              <input
                                className="input num"
                                type="number"
                                step="any"
                                min={0}
                                placeholder="Số thực tế"
                                style={{ width: 112 }}
                                aria-label={isChainView ? `Số kiểm kho ${i?.name} · ${rowBranchName}` : `Số kiểm kho ${i?.name}`}
                                value={draft}
                                disabled={busy}
                                onChange={(e) => setCountDrafts((prev) => ({ ...prev, [key]: e.target.value }))}
                                onKeyDown={(e) => {
                                  if (e.key !== 'Enter') return
                                  e.preventDefault()
                                  void saveStockCount(rowBranchId, rowIngId, i?.name ?? `#${rowIngId}`)
                                }}
                              />
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={busy || draft.trim() === ''}
                                onClick={() => void saveStockCount(rowBranchId, rowIngId, i?.name ?? `#${rowIngId}`)}
                              >
                                <Icon icon={Save} /> Lưu
                              </button>
                              {(s.quantity ?? 0) > 0 && (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  title="Báo hủy / hao hụt"
                                  disabled={busy}
                                  onClick={() => openWasteModal(rowBranchId, isChainView ? rowBranchName : undefined, rowIngId, i?.name ?? `#${rowIngId}`, s.quantity ?? 0, i?.unit)}
                                >
                                  <Icon icon={Flame} /> Hủy
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
      )}

      {tab === 'import' && (
        <div style={{ display: 'grid', gap: 18 }}>
          {canManage && (ingredients.data?.length ?? 0) === 0 ? (
            <div className="panel panel-pad">
              <Empty
                title="Chưa có nguyên liệu nào để lập phiếu nhập"
                action={(branchId != null || branches.length > 0) ? (
                  <button type="button" className="btn btn-primary" onClick={() => setImportModalOpen(true)}>
                    Khai báo nguyên liệu ngay
                  </button>
                ) : undefined}
              >
                Khai báo nguyên liệu hoặc nhập file Excel trước khi nhập hàng có giá vốn.
              </Empty>
            </div>
          ) : canManage && (branchId != null || branches.length > 0) && (
            <DirectReceiveForm
              branchId={branchId}
              branches={branches}
              ingredients={ingredients.data ?? []}
              suppliers={suppliers.data ?? []}
              lowIds={lowIngredientIds}
              busy={busy}
              onCreateSupplier={async (body) => {
                const created = await post<SupplierResponse>('/suppliers', body)
                toast(`Đã thêm nhà cung cấp ${created.name}`)
                await suppliers.reload()
                return created
              }}
              onSubmit={(body) => run(() => post('/purchase-orders/direct-receive', body), 'Đã nhập hàng vào kho')}
            />
          )}

          <div className="panel">
            <div className="panel-head">
              <h2>Danh sách phiếu nhập</h2>
              <div className="row" style={{ gap: 10 }}>
                {isChainView && (
                  <select
                    className="select"
                    aria-label="Lọc chi nhánh phiếu nhập"
                    value={ordersBranchFilter}
                    onChange={(e) => setOrdersBranchFilter(e.target.value)}
                  >
                    <option value="ALL">Tất cả chi nhánh</option>
                    {branches.map((b) => (
                      <option key={b.id} value={String(b.id)}>{b.name}</option>
                    ))}
                  </select>
                )}
                {!canManage && (
                  <p>
                    {isChainView
                      ? 'Chế độ xem toàn chuỗi — quản lý cơ sở thực hiện nhập hàng tại chi nhánh.'
                      : 'Chế độ chỉ xem — cần quyền quản lý kho để nhập hàng.'}
                  </p>
                )}
              </div>
            </div>
            {orders.loading ? <Loading /> : filteredOrders.length === 0 ? <Empty title="Chưa có phiếu nhập nào" /> : (
              <table className="data">
                <thead>
                  <tr>
                    {isChainView && <th>Chi nhánh</th>}
                    <th>Mã phiếu</th>
                    <th>Nhà cung cấp</th>
                    <th>Hàng đã nhập</th>
                    <th className="right">Tổng tiền</th>
                    <th>Trạng thái / Thanh toán</th>
                    <th>Thời gian</th>
                    {canManage && <th className="actions"><span className="sr-only">Thao tác</span></th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredOrders.map((o) => {
                    const s = PO_STATUS[o.status ?? 'DRAFT'] ?? PO_STATUS.DRAFT
                    const payable = o.payableAmount ?? Math.max(0, (o.receivedAmount ?? o.totalAmount ?? 0) - (o.paidAmount ?? 0))
                    const supName = o.supplierName ?? suppliers.data?.find((x) => x.id === o.supplierId)?.name ?? `#${o.supplierId}`
                    const isDone = o.status === 'RECEIVED' || o.status === 'PARTIALLY_RECEIVED'
                    return (
                      <tr key={o.id}>
                        {isChainView && <td className="cell-muted">{branchLabel(o.branchId, o.branchName)}</td>}
                        <td className="cell-strong num">{o.code}</td>
                        <td>{supName}</td>
                        <td className="po-items">
                          {o.items?.map((it, k) => (
                            <span key={k} className="po-item">
                              {it.ingredientName} <span className="num">{quantity(it.receivedQuantity ?? it.quantity, it.unit, 3)}</span>
                            </span>
                          ))}
                        </td>
                        <td className="right cell-strong">{money(o.receivedAmount ?? o.totalAmount)}</td>
                        <td>
                          <div style={{ display: 'grid', gap: 4 }}>
                            <Chip tone={s.tone}>{s.label}</Chip>
                            {isDone && (
                              <small className="cell-muted">
                                {o.paymentStatus === 'PAID'
                                  ? ((o.receivedAmount ?? o.totalAmount ?? 0) <= 0 ? 'Không phát sinh công nợ' : 'Đã thanh toán')
                                  : `Còn nợ ${money(payable)}`}
                              </small>
                            )}
                          </div>
                        </td>
                        <td className="cell-muted">{dateTime(o.receivedAt ?? o.createdAt)}</td>
                        {canManage && (
                        <td className="actions">
                          <div className="row">
                            {o.status === 'DRAFT' && canManage && (
                              <button disabled={busy} className="btn btn-sm btn-primary" onClick={() => void run(() => put(`/purchase-orders/${o.id}/order`), `Đã đặt hàng ${o.code}`)}>
                                <Icon icon={Send} /> Duyệt &amp; đặt
                              </button>
                            )}
                            {(o.status === 'ORDERED' || o.status === 'PARTIALLY_RECEIVED') && canManage && (
                              <button disabled={busy} className="btn btn-sm btn-primary" onClick={() => void run(() => put(`/purchase-orders/${o.id}/receive`), `Đã nhận đủ hàng ${o.code}`)}>
                                <Icon icon={PackageCheck} /> Nhận đủ
                              </button>
                            )}
                            {isDone && canManage && payable > 0 && (
                              <button disabled={busy} className="btn btn-sm" onClick={() => void settleSupplier(o)}>
                                <Icon icon={CreditCard} /> Thanh toán đủ
                              </button>
                            )}
                            {(o.status === 'DRAFT' || o.status === 'ORDERED') && canManage && (
                              <RowMenu
                                label={`Thao tác khác cho ${o.code}`}
                                items={[{
                                  label: 'Huỷ phiếu',
                                  icon: X,
                                  danger: true,
                                  onSelect: async () => {
                                    if (!(await confirmDialog({
                                      title: `Huỷ phiếu ${o.code}?`,
                                      message: 'Phiếu sẽ không được đặt hoặc nhận hàng nữa.',
                                      confirmLabel: 'Huỷ phiếu',
                                      cancelLabel: 'Giữ phiếu',
                                      danger: true,
                                    }))) return
                                    await run(() => put(`/purchase-orders/${o.id}/cancel`), `Đã huỷ ${o.code}`)
                                  },
                                }]}
                              />
                            )}
                          </div>
                        </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {tab === 'history' && (
        <div className="panel">
          <div className="stock-toolbar">
            <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
              {isChainView && (
                <label className="row" style={{ gap: 6, fontSize: 13 }}>
                  Chi nhánh
                  <select className="select" aria-label="Lọc chi nhánh lịch sử" value={historyBranchFilter} onChange={(e) => setHistoryBranchFilter(e.target.value)}>
                    <option value="ALL">Tất cả chi nhánh</option>
                    {branches.map((b) => (
                      <option key={b.id} value={String(b.id)}>{b.name}</option>
                    ))}
                  </select>
                </label>
              )}
              <label className="row" style={{ gap: 6, fontSize: 13 }}>
                Loại
                <select className="select" value={historyType} onChange={(e) => setHistoryType(e.target.value)}>
                  <option value="ALL">Tất cả loại</option>
                  <option value="IMPORT">Nhập hàng</option>
                  <option value="ADJUSTMENT">Kiểm kho</option>
                  <option value="WASTE">Báo hủy</option>
                  <option value="EXPORT">Xuất bếp</option>
                </select>
              </label>
              <label className="row" style={{ gap: 6, fontSize: 13 }}>
                Nguyên liệu
                <select className="select" value={historyIngredientId} onChange={(e) => setHistoryIngredientId(e.target.value)}>
                  <option value="ALL">Tất cả nguyên liệu</option>
                  {(ingredients.data ?? []).map((g) => (
                    <option key={g.id} value={String(g.id)}>{g.name}</option>
                  ))}
                </select>
              </label>
            </div>
            <span className="muted" style={{ fontSize: 13 }}>
              {filteredMovements.length} bản ghi gần nhất
            </span>
          </div>

          {movements.loading ? <Loading /> : filteredMovements.length === 0 ? (
            <Empty title="Chưa có lịch sử xuất / nhập kho" />
          ) : (
            <table className="data">
              <thead>
                <tr>
                  {isChainView && <th>Chi nhánh</th>}
                  <th>Thời gian</th>
                  <th>Loại</th>
                  <th>Nguyên liệu</th>
                  <th className="right">Thay đổi</th>
                  <th className="right">Đơn giá</th>
                  <th>Ghi chú</th>
                  <th>Người thực hiện</th>
                </tr>
              </thead>
              <tbody>
                {filteredMovements.map((m) => {
                  const meta = MOVEMENT_TYPE[m.type] ?? { label: m.type, tone: 'neutral' as const }
                  const positive = m.quantity > 0
                  const sign = positive ? '+' : ''
                  return (
                    <tr key={m.id}>
                      {isChainView && <td className="cell-muted">{branchLabel(m.branchId, m.branchName)}</td>}
                      <td className="cell-muted">{dateTime(m.createdAt)}</td>
                      <td><Chip tone={meta.tone}>{meta.label}</Chip></td>
                      <td className="cell-strong">{m.ingredientName ?? `#${m.ingredientId}`}</td>
                      <td className={`right num ${positive ? 'stock-diff-pos' : 'stock-diff-neg'}`}>
                        {sign}{quantity(m.quantity, m.unit ?? undefined, 3)}
                      </td>
                      <td className="right num cell-muted">{m.unitCost ? money(m.unitCost) : '—'}</td>
                      <td className="cell-muted">{m.note || '—'}</td>
                      <td>{m.createdByName || '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {importModalOpen && effectiveImportBranchId != null && (
        <div className="ap-dialog" role="dialog" aria-modal="true" aria-labelledby="stock-import-modal-title" onClick={() => setImportModalOpen(false)}>
          <div style={{ width: 'min(760px, 100%)' }} onClick={(e) => e.stopPropagation()}>
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
              <div>
                <h2 id="stock-import-modal-title">Khai báo nguyên liệu &amp; tồn đầu</h2>
                <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                  Tạo nguyên liệu mới hoặc ghi đè số tồn thực tế ban đầu (nhập tay hoặc Excel/CSV).
                </p>
              </div>
              <button type="button" className="icon-btn" aria-label="Đóng" onClick={() => setImportModalOpen(false)}>
                <X size={18} />
              </button>
            </div>
            {isChainView && (
              <label className="field" style={{ marginBottom: 12 }}>
                Chi nhánh áp dụng
                <select
                  className="select"
                  value={String(effectiveImportBranchId)}
                  onChange={(e) => setImportTargetBranchId(e.target.value)}
                >
                  {branches.map((b) => (
                    <option key={b.id} value={String(b.id)}>{b.name}</option>
                  ))}
                </select>
              </label>
            )}
            <StockImport
              embedded
              branchId={effectiveImportBranchId}
              onImported={async () => {
                await reloadAll()
                setImportModalOpen(false)
              }}
            />
          </div>
        </div>
      )}

      {wasteTarget && (
        <div className="ap-dialog" role="dialog" aria-modal="true" aria-labelledby="waste-modal-title" onClick={() => setWasteTarget(null)}>
          <div onClick={(e) => e.stopPropagation()}>
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
              <div>
                <h2 id="waste-modal-title">Báo hủy / hao hụt: {wasteTarget.name}</h2>
                <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                  {wasteTarget.branchName ? `${wasteTarget.branchName} · ` : ''}Tồn hiện tại: <strong>{quantity(wasteTarget.maxQty, wasteTarget.unit, 3)}</strong>
                </p>
              </div>
              <button type="button" className="icon-btn" aria-label="Đóng" onClick={() => setWasteTarget(null)}>
                <X size={18} />
              </button>
            </div>
            <form className="ap-form" onSubmit={submitWaste}>
              {wasteError && <ErrorNotice message={wasteError} />}
              <label className="field">
                Số lượng hủy ({wasteTarget.unit ?? 'đơn vị'})
                <input
                  className="input num"
                  type="number"
                  step="any"
                  min={0.001}
                  required
                  value={wasteQty}
                  onChange={(e) => setWasteQty(e.target.value)}
                  placeholder="VD: 1.5"
                />
              </label>
              <label className="field">
                Lý do hủy
                <input
                  className="input"
                  required
                  value={wasteReason}
                  onChange={(e) => setWasteReason(e.target.value)}
                  placeholder="VD: Hết hạn sử dụng, hư hỏng bảo quản"
                />
              </label>
              <footer>
                <button type="button" className="ap-secondary" onClick={() => setWasteTarget(null)}>Huỷ</button>
                <button type="submit" disabled={busy}>
                  <Icon icon={Flame} /> Ghi nhận hủy
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

function DirectReceiveForm({ branchId, branches, ingredients, suppliers, lowIds, busy, onCreateSupplier, onSubmit }: {
  branchId?: number
  branches: BranchResponse[]
  ingredients: IngredientResponse[]
  suppliers: SupplierResponse[]
  lowIds: Set<number | undefined>
  busy: boolean
  onCreateSupplier: (body: { name: string; phone?: string }) => Promise<SupplierResponse>
  onSubmit: (body: DirectReceivePayload) => Promise<boolean>
}) {
  const [targetBranchId, setTargetBranchId] = useState(String(branchId ?? branches[0]?.id ?? ''))
  const [supplierId, setSupplierId] = useState('')
  const [lines, setLines] = useState<{ ingredientId: string; quantity: string; unitPrice: string }[]>([
    { ingredientId: '', quantity: '', unitPrice: '' },
  ])
  const [paid, setPaid] = useState(true)
  const [paymentMethod, setPaymentMethod] = useState('CASH')
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Quick add supplier
  const [showAddSupplier, setShowAddSupplier] = useState(false)
  const [supName, setSupName] = useState('')
  const [supPhone, setSupPhone] = useState('')
  const [supError, setSupError] = useState<string | null>(null)
  const [supBusy, setSupBusy] = useState(false)

  const effectiveBranchId = branchId ?? (targetBranchId ? Number(targetBranchId) : branches[0]?.id)
  const total = lines.reduce((s, l) => s + Number(l.quantity || 0) * Number(l.unitPrice || 0), 0)

  async function saveQuickSupplier() {
    setSupError(null)
    if (!supName.trim()) {
      setSupError('Vui lòng nhập tên nhà cung cấp.')
      return
    }
    const cleanPhone = supPhone.trim() ? normalizeVnPhone(supPhone) : ''
    if (cleanPhone && !isValidVnPhone(cleanPhone)) {
      setSupError(VN_PHONE_ERROR)
      return
    }
    setSupBusy(true)
    try {
      const created = await onCreateSupplier({
        name: supName.trim(),
        phone: cleanPhone || undefined,
      })
      if (created.id != null) setSupplierId(String(created.id))
      setSupName('')
      setSupPhone('')
      setShowAddSupplier(false)
    } catch (e) {
      setSupError(e instanceof ApiError ? e.message : 'Không thêm được nhà cung cấp')
    } finally {
      setSupBusy(false)
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (submitting || busy || effectiveBranchId == null) return
    const validLines = lines
      .filter((l) => l.ingredientId)
      .map((l) => ({
        ingredientId: Number(l.ingredientId),
        quantity: Number(l.quantity),
        unitPrice: Number(l.unitPrice || 0),
      }))
    if (validLines.length === 0) return

    setSubmitting(true)
    try {
      const ok = await onSubmit({
        branchId: effectiveBranchId,
        supplierId: supplierId ? Number(supplierId) : null,
        note: note.trim() || undefined,
        paid,
        paymentMethod: paid ? paymentMethod : undefined,
        items: validLines,
      })
      if (ok) {
        setLines([{ ingredientId: '', quantity: '', unitPrice: '' }])
        setNote('')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="panel panel-pad" style={{ display: 'grid', gap: 14 }} onSubmit={submit}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 className="card-title" style={{ margin: 0 }}>Nhập hàng vào kho</h2>
          <p className="muted" style={{ margin: '2px 0 0', fontSize: 13 }}>
            Cộng tồn kho và tính lại giá vốn bình quân ngay trong một bước.
          </p>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => setShowAddSupplier((v) => !v)}>
          <Icon icon={Plus} /> {showAddSupplier ? 'Đóng thêm NCC' : 'Thêm NCC'}
        </button>
      </div>

      {showAddSupplier && (
        <div className="stock-supplier-add">
          <label className="field">
            Tên nhà cung cấp
            <input
              className="input"
              placeholder="VD: Thực phẩm Sạch Hà Nội"
              value={supName}
              onChange={(e) => setSupName(e.target.value)}
            />
          </label>
          <label className="field">
            Số điện thoại (không bắt buộc)
            <input
              className="input"
              placeholder="0912345678"
              value={supPhone}
              onChange={(e) => setSupPhone(e.target.value)}
            />
          </label>
          <button type="button" className="btn btn-primary" disabled={supBusy} onClick={() => void saveQuickSupplier()}>
            <Icon icon={Check} /> {supBusy ? 'Đang lưu...' : 'Lưu NCC'}
          </button>
          {supError && <div style={{ gridColumn: '1 / -1' }}><ErrorNotice message={supError} /></div>}
        </div>
      )}

      <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
        {branchId == null && (
          <label className="field" style={{ flex: 1, minWidth: 190 }}>
            Nhập vào chi nhánh
            <select
              className="select"
              required
              value={String(effectiveBranchId ?? '')}
              onChange={(e) => setTargetBranchId(e.target.value)}
            >
              {branches.map((b) => (
                <option key={b.id} value={String(b.id)}>{b.name}</option>
              ))}
            </select>
          </label>
        )}
        <label className="field" style={{ flex: 2, minWidth: 220 }}>
          Nhà cung cấp
          <select className="select" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
            <option value="">Mua lẻ trực tiếp (không chọn NCC)</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
      </div>

      {lines.map((l, i) => {
        const pickedOthers = new Set(lines.filter((_, j) => j !== i).map((x) => x.ingredientId).filter(Boolean))
        return (
          <div key={i} className="row" style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <label className="field" style={{ flex: 2, minWidth: 170 }}>
              Nguyên liệu
              <select
                className="select"
                required
                value={l.ingredientId}
                onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, ingredientId: e.target.value } : x)))}
              >
                <option value="">Chọn nguyên liệu</option>
                {ingredients.map((g) => (
                  <option key={g.id} value={g.id} disabled={pickedOthers.has(String(g.id))}>
                    {g.name} ({g.unit}){lowIds.has(g.id) ? ' · sắp hết' : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="field" style={{ flex: 1, minWidth: 90 }}>
              Số lượng
              <input
                className="input num"
                required
                type="number"
                min={0.001}
                step="any"
                value={l.quantity}
                onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))}
              />
            </label>
            <label className="field" style={{ flex: 1, minWidth: 110 }}>
              Đơn giá (đ)
              <input
                className="input num"
                required
                type="number"
                min={0}
                step="any"
                value={l.unitPrice}
                onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, unitPrice: e.target.value } : x)))}
              />
            </label>
            <button
              type="button"
              className="icon-btn"
              aria-label="Bỏ dòng"
              disabled={lines.length === 1}
              onClick={() => setLines(lines.filter((_, j) => j !== i))}
            >
              <Trash2 size={16} />
            </button>
          </div>
        )
      })}

      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setLines([...lines, { ingredientId: '', quantity: '', unitPrice: '' }])}
        >
          <Plus size={14} aria-hidden="true" /> Thêm dòng
        </button>
        <span className="po-total">
          Thành tiền <strong className="num">{money(total)}</strong>
        </span>
      </div>

      <div className="row" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label className="row" style={{ gap: 6, fontSize: 13, cursor: 'pointer', minHeight: 36 }}>
          <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />
          Đã thanh toán ngay
        </label>
        {paid && (
          <label className="field" style={{ minWidth: 160 }}>
            Hình thức trả
            <select className="select" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
              <option value="CASH">Tiền mặt</option>
              <option value="BANK_TRANSFER">Chuyển khoản</option>
              <option value="CARD">Thẻ</option>
            </select>
          </label>
        )}
        <label className="field" style={{ flex: 1, minWidth: 200 }}>
          Ghi chú (không bắt buộc)
          <input
            className="input"
            placeholder="VD: Giao buổi sáng, hóa đơn #12"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
      </div>

      <button type="submit" className="btn btn-primary btn-lg" disabled={submitting || busy}>
        {submitting ? 'Đang nhập kho…' : 'Nhập kho ngay'}
      </button>
    </form>
  )
}
