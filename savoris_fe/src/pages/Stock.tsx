import { ArrowLeftRight, CreditCard, Flame, PackageCheck, Plus, Send, Trash2, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { ApiError, get, post, put } from '../api/client'
import type { IngredientResponse, InventoryResponse, PurchaseOrderResponse, SupplierResponse } from '../api/types'
import type { InventoryBatchResponse, StockTransferResponse } from '../api/admin-types'
import { useAuth } from '../auth'
import { Empty, ErrorNotice, Loading } from '../components/Feedback'
import { Chip } from '../components/State'
import { useToast } from '../components/Toast'
import { dateTime, money, quantity } from '../lib/format'
import { Badge } from '../components/ui/Badge'
import { confirmDialog, promptDialog } from '../components/ui/Dialog'
import { Icon } from '../components/ui/Icon'
import { RowMenu } from '../components/ui/RowMenu'
import { useData } from '../lib/useData'
import { StockImport } from './StockImport'

type POView = Omit<PurchaseOrderResponse, 'status'> & {
  status?: 'DRAFT' | 'ORDERED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED'
  receivedAmount?: number
  paidAmount?: number
  payableAmount?: number
  paymentStatus?: 'UNPAID' | 'PARTIAL' | 'PAID'
}

type InventoryView = InventoryResponse & {
  avgUnitCost?: number
}

const PO_STATUS: Record<string, { label: string; tone: 'neutral' | 'info' | 'ok' | 'bad' }> = {
  DRAFT: { label: 'Nháp, chờ duyệt', tone: 'neutral' },
  ORDERED: { label: 'Đã đặt, chờ hàng', tone: 'info' },
  PARTIALLY_RECEIVED: { label: 'Nhận một phần', tone: 'info' },
  RECEIVED: { label: 'Đã nhận đủ', tone: 'ok' },
  CANCELLED: { label: 'Đã huỷ', tone: 'bad' },
}

const TRANSFER_STATUS: Record<string, { label: string; tone: 'neutral' | 'info' | 'ok' | 'bad' }> = {
  REQUESTED: { label: 'Chờ nguồn duyệt', tone: 'neutral' },
  APPROVED: { label: 'Đã duyệt', tone: 'info' },
  IN_TRANSIT: { label: 'Đang vận chuyển', tone: 'info' },
  RECEIVED: { label: 'Đã nhận', tone: 'ok' },
  CANCELLED: { label: 'Đã huỷ', tone: 'bad' },
}

export function Stock() {
  const { branchId, branches, can } = useAuth()
  const toast = useToast()
  const canManage = can('STOCK_MANAGE')
  const branch = branches.find((b) => b.id === branchId)
  const ingredients = useData(() => get<IngredientResponse[]>('/ingredients'), [])
  const stock = useData(() => get<InventoryView[]>(`/inventory/branch/${branchId}`), [branchId])
  const low = useData(() => get<InventoryView[]>(`/inventory/branch/${branchId}/low-stock`), [branchId])
  const batches = useData(() => get<InventoryBatchResponse[]>(`/inventory/branch/${branchId}/batches`), [branchId])
  const orders = useData(() => get<POView[]>(`/purchase-orders/branch/${branchId}`), [branchId])
  const transfers = useData(() => get<StockTransferResponse[]>(`/stock-transfers?branchId=${branchId}`), [branchId])
  const suppliers = useData(() => get<SupplierResponse[]>('/suppliers'), [])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const ing = (id?: number) => ingredients.data?.find((i) => i.id === id)
  const lowIds = new Set(low.data?.map((l) => l.ingredientId))

  async function run(fn: () => Promise<unknown>, ok: string) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await fn()
      toast(ok)
      await Promise.all([stock.reload(), low.reload(), batches.reload(), orders.reload(), transfers.reload()])
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Có lỗi xảy ra')
    } finally {
      setBusy(false)
    }
  }

  async function recordWaste(ingredientId: number, name: string) {
    const qtyRaw = await promptDialog({ title: `Báo hủy / hao hụt: ${name}`, label: 'Số lượng hủy', confirmLabel: 'Tiếp tục', type: 'number' })
    if (!qtyRaw || Number(qtyRaw) <= 0) return
    const reason = await promptDialog({ title: `Lý do hủy ${name}`, label: 'Lý do (vd: Hết hạn, hư hỏng)', confirmLabel: 'Ghi nhận hủy' })
    if (!reason?.trim()) return
    await run(() => post(`/inventory/branch/${branchId}/waste`, { ingredientId, quantity: Number(qtyRaw), reason: reason.trim() }), `Đã ghi nhận hủy ${name}`)
  }

  async function paySupplier(o: POView) {
    const remaining = o.payableAmount ?? Math.max(0, (o.receivedAmount ?? o.totalAmount ?? 0) - (o.paidAmount ?? 0))
    const raw = await promptDialog({ title: `Thanh toán NCC · ${o.code}`, label: `Số tiền trả (còn nợ ${money(remaining)})`, confirmLabel: 'Ghi nhận thanh toán', type: 'number' })
    if (!raw || Number(raw) <= 0) return
    await run(() => post(`/purchase-orders/${o.id}/payments`, { amount: Number(raw), method: 'BANK_TRANSFER' }), `Đã thanh toán ${money(Number(raw))} cho ${o.code}`)
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Kho & nhập hàng {branch ? `· ${branch.name}` : ''}</h1>
          <p>Nguyên liệu tự trừ theo công thức & lô FEFO khi bếp nấu; hỗ trợ nhận từng phần, công nợ NCC, báo hủy và chuyển kho.</p>
        </div>
      </div>
      {error && <div style={{ marginBottom: 16 }}><ErrorNotice message={error} /></div>}
      {canManage && (
        <div style={{ marginBottom: 18 }}>
          <StockImport branchId={branchId!} onImported={async () => { await Promise.all([stock.reload(), low.reload(), batches.reload(), ingredients.reload()]) }} />
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: 18, alignItems: 'start' }}>
        <div className="panel">
          <div className="panel-head">
            <h2>Tồn kho & giá vốn bình quân</h2>
            {(low.data?.length ?? 0) > 0 ? <Badge tone="warning">{low.data!.length} nguyên liệu sắp hết</Badge> : <Badge tone="success">Đủ hàng</Badge>}
          </div>
          {stock.loading ? <Loading /> : (stock.data?.length ?? 0) === 0 ? <Empty title="Chi nhánh chưa có tồn kho" /> : (
            <table className="data">
              <thead><tr><th>Nguyên liệu</th><th className="right">Tồn</th><th className="right">Giá vốn BQ</th><th>Kiểm kho / Hủy</th></tr></thead>
              <tbody>
                {[...stock.data!].sort((a, b) => Number(lowIds.has(b.ingredientId)) - Number(lowIds.has(a.ingredientId))).map((s) => {
                  const i = ing(s.ingredientId)
                  const isLow = lowIds.has(s.ingredientId)
                  const isOut = (s.quantity ?? 0) <= 0
                  return (
                    <tr key={s.id} className={isOut ? 'row-danger' : isLow ? 'row-warning' : undefined}>
                      <td><span className="with-avatar"><span className="cell-strong">{i?.name ?? `#${s.ingredientId}`}</span>{isOut ? <Badge tone="danger">Hết hàng</Badge> : isLow && <Badge tone="warning">Sắp hết</Badge>}</span></td>
                      <td className="right cell-strong">{quantity(s.quantity, i?.unit, 3)}</td>
                      <td className="right cell-muted">{s.avgUnitCost ? money(s.avgUnitCost) : '—'}</td>
                      <td>
                        <div className="row" style={{ gap: 6 }}>
                          {canManage && (
                            <input className="input num" type="number" step="0.1" min={0} placeholder="Số thực tế" style={{ width: 112 }}
                              aria-label={`Số kiểm kho ${i?.name}`}
                              disabled={busy}
                              onKeyDown={(e) => {
                                if (e.key !== 'Enter') return
                                const raw = (e.target as HTMLInputElement).value.trim()
                                if (!raw) return
                                const value = Number(raw)
                                if (!Number.isFinite(value) || value < 0) return
                                void run(() => put(`/inventory/branch/${branchId}/ingredient/${s.ingredientId}`, { quantity: value, notes: 'Kiểm kho' }), `Đã cập nhật ${i?.name}`)
                              }} />
                          )}
                          {canManage && (s.quantity ?? 0) > 0 && (
                            <button type="button" className="btn btn-sm" title="Báo hủy / hao hụt" onClick={() => void recordWaste(s.ingredientId!, i?.name ?? `#${s.ingredientId}`)}>
                              <Icon icon={Flame} /> Hủy
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        {canManage && (
          <NewPurchaseOrder
            branchId={branchId!}
            ingredients={ingredients.data ?? []}
            suppliers={suppliers.data ?? []}
            lowIds={lowIds}
            onCreate={(body) => run(() => post('/purchase-orders', body), 'Đã lập phiếu nhập')}
          />
        )}
      </div>

      {/* FEFO Batches */}
      <div className="panel" style={{ marginTop: 18 }}>
        <div className="panel-head">
          <h2>Lô hàng đang tồn (ưu tiên xuất FEFO)</h2>
          <Badge tone="info">{batches.data?.length ?? 0} lô</Badge>
        </div>
        {batches.loading ? <Loading /> : (batches.data?.length ?? 0) === 0 ? <Empty title="Chưa có lô hàng nào được nhập qua phiếu nhập hoặc chuyển kho" /> : (
          <table className="data">
            <thead><tr><th>Mã lô</th><th>Nguyên liệu</th><th className="right">Còn lại / Nhập</th><th className="right">Giá vốn lô</th><th>Hạn sử dụng</th></tr></thead>
            <tbody>
              {batches.data!.map((b) => (
                <tr key={b.id} className={b.expired ? 'row-danger' : undefined}>
                  <td className="cell-strong num">{b.batchCode}</td>
                  <td>{b.ingredientName ?? `#${b.ingredientId}`}</td>
                  <td className="right num">{quantity(b.remainingQuantity, b.unit, 3)} / {quantity(b.receivedQuantity, b.unit, 3)}</td>
                  <td className="right num">{money(b.unitCost)}</td>
                  <td>{b.expiryDate ? (b.expired ? <Badge tone="danger">Hết hạn ({b.expiryDate})</Badge> : b.expiryDate) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Purchase Orders + Supplier AP */}
      <div className="panel" style={{ marginTop: 18 }}>
        <div className="panel-head"><h2>Phiếu nhập & công nợ nhà cung cấp</h2>{!canManage && <p>Cần quyền quản lý kho để duyệt/nhận hàng</p>}</div>
        {orders.loading ? <Loading /> : (orders.data?.length ?? 0) === 0 ? <Empty title="Chưa có phiếu nhập" /> : (
          <table className="data">
            <thead><tr><th>Mã phiếu</th><th>Nhà cung cấp</th><th>Hàng</th><th className="right">Đã nhận / Đã trả</th><th>Trạng thái</th><th>Lập lúc</th><th className="actions"><span className="sr-only">Thao tác</span></th></tr></thead>
            <tbody>
              {orders.data!.map((o) => {
                const s = PO_STATUS[o.status ?? 'DRAFT'] ?? PO_STATUS.DRAFT
                const payable = o.payableAmount ?? Math.max(0, (o.receivedAmount ?? 0) - (o.paidAmount ?? 0))
                return (
                  <tr key={o.id}>
                    <td className="cell-strong num">{o.code}</td>
                    <td>{suppliers.data?.find((x) => x.id === o.supplierId)?.name ?? `#${o.supplierId}`}</td>
                    <td className="po-items">
                      {o.items?.map((it, k) => (
                        <span key={k} className="po-item">{it.ingredientName} <span className="num">{quantity(it.receivedQuantity ?? it.quantity, it.unit, 3)}</span></span>
                      ))}
                    </td>
                    <td className="right">
                      <div className="cell-strong">{money(o.receivedAmount ?? o.totalAmount)}</div>
                      {(o.status === 'RECEIVED' || o.status === 'PARTIALLY_RECEIVED') && (
                        <small className="cell-muted">Đã trả {money(o.paidAmount ?? 0)} · {o.paymentStatus === 'PAID' ? 'Hết nợ' : `Còn ${money(payable)}`}</small>
                      )}
                    </td>
                    <td><Chip tone={s.tone}>{s.label}</Chip></td>
                    <td className="cell-muted">{dateTime(o.createdAt)}</td>
                    <td className="actions">
                      <div className="row">
                        {o.status === 'DRAFT' && canManage && <button disabled={busy} className="btn btn-sm btn-primary" onClick={() => void run(() => put(`/purchase-orders/${o.id}/order`), `Đã đặt hàng ${o.code}`)}><Icon icon={Send} /> Duyệt & đặt</button>}
                        {(o.status === 'ORDERED' || o.status === 'PARTIALLY_RECEIVED') && canManage && <button disabled={busy} className="btn btn-sm btn-primary" onClick={() => void run(() => put(`/purchase-orders/${o.id}/receive`), `Đã nhận đủ hàng ${o.code}`)}><Icon icon={PackageCheck} /> Nhận đủ</button>}
                        {(o.status === 'RECEIVED' || o.status === 'PARTIALLY_RECEIVED') && canManage && payable > 0 && (
                          <button disabled={busy} className="btn btn-sm" onClick={() => void paySupplier(o)}><Icon icon={CreditCard} /> Trả NCC</button>
                        )}
                        {(o.status === 'DRAFT' || o.status === 'ORDERED') && canManage && (
                          <RowMenu label={`Thao tác khác cho ${o.code}`} items={[{
                            label: 'Huỷ phiếu', icon: X, danger: true,
                            onSelect: async () => {
                              if (!(await confirmDialog({ title: `Huỷ phiếu ${o.code}?`, message: 'Phiếu sẽ không được đặt hoặc nhận hàng nữa.', confirmLabel: 'Huỷ phiếu', cancelLabel: 'Giữ phiếu', danger: true }))) return
                              run(() => put(`/purchase-orders/${o.id}/cancel`), `Đã huỷ ${o.code}`)
                            },
                          }]} />
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Stock Transfers */}
      {branches.length > 1 && (
        <div className="panel" style={{ marginTop: 18 }}>
          <div className="panel-head">
            <h2><Icon icon={ArrowLeftRight} /> Điều chuyển kho giữa chi nhánh</h2>
          </div>
          {canManage && (
            <NewStockTransfer
              branchId={branchId!}
              branches={branches}
              ingredients={ingredients.data ?? []}
              onCreate={(body) => run(() => post('/stock-transfers', body), 'Đã tạo phiếu chuyển kho')}
            />
          )}
          {transfers.loading ? <Loading /> : (transfers.data?.length ?? 0) === 0 ? <Empty title="Chưa có phiếu chuyển kho" /> : (
            <table className="data" style={{ marginTop: 12 }}>
              <thead><tr><th>Mã</th><th>Từ → Đến</th><th>Hàng</th><th>Trạng thái</th><th className="actions">Thao tác</th></tr></thead>
              <tbody>
                {transfers.data!.map((t) => {
                  const st = TRANSFER_STATUS[t.status] ?? TRANSFER_STATUS.REQUESTED
                  return (
                    <tr key={t.id}>
                      <td className="cell-strong num">{t.code}</td>
                      <td>{t.fromBranchName ?? `#${t.fromBranchId}`} → {t.toBranchName ?? `#${t.toBranchId}`}</td>
                      <td className="po-items">{t.items.map((it) => <span key={it.id} className="po-item">{it.ingredientName} <span className="num">{quantity(it.requestedQuantity, it.unit, 3)}</span></span>)}</td>
                      <td><Chip tone={st.tone}>{st.label}</Chip></td>
                      <td className="actions">
                        <div className="row">
                          {t.status === 'REQUESTED' && t.fromBranchId === branchId && canManage && (
                            <button disabled={busy} className="btn btn-sm btn-primary" onClick={() => void run(() => put(`/stock-transfers/${t.id}/approve`), `Đã duyệt ${t.code}`)}>Duyệt</button>
                          )}
                          {t.status === 'APPROVED' && t.fromBranchId === branchId && canManage && (
                            <button disabled={busy} className="btn btn-sm btn-primary" onClick={() => void run(() => put(`/stock-transfers/${t.id}/dispatch`), `Đã xuất kho ${t.code}`)}>Xuất hàng</button>
                          )}
                          {t.status === 'IN_TRANSIT' && t.toBranchId === branchId && canManage && (
                            <button disabled={busy} className="btn btn-sm btn-primary" onClick={() => void run(() => put(`/stock-transfers/${t.id}/receive`), `Đã nhận hàng ${t.code}`)}>Xác nhận nhận</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  )
}

function NewStockTransfer({ branchId, branches, ingredients, onCreate }: {
  branchId: number; branches: { id?: number; name?: string }[]; ingredients: IngredientResponse[]
  onCreate: (body: unknown) => Promise<void>
}) {
  const others = branches.filter((b) => b.id !== branchId)
  const [fromBranchId, setFromBranchId] = useState(String(others[0]?.id ?? ''))
  const [ingredientId, setIngredientId] = useState('')
  const [qty, setQty] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (submitting || !fromBranchId || !ingredientId || Number(qty) <= 0) return
    setSubmitting(true)
    try {
      await onCreate({
        fromBranchId: Number(fromBranchId),
        toBranchId: branchId,
        items: [{ ingredientId: Number(ingredientId), quantity: Number(qty) }],
      })
      setIngredientId('')
      setQty('')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="panel-pad row" style={{ gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }} onSubmit={submit}>
      <label className="field">Chi nhánh xuất
        <select className="select" required value={fromBranchId} onChange={(e) => setFromBranchId(e.target.value)}>
          {others.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </label>
      <label className="field">Nguyên liệu
        <select className="select" required value={ingredientId} onChange={(e) => setIngredientId(e.target.value)}>
          <option value="">Chọn nguyên liệu</option>
          {ingredients.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.unit})</option>)}
        </select>
      </label>
      <label className="field">Số lượng
        <input className="input num" required type="number" min={0.001} step="0.1" value={qty} onChange={(e) => setQty(e.target.value)} />
      </label>
      <button className="btn btn-primary" disabled={submitting}>{submitting ? 'Đang gửi…' : 'Yêu cầu chuyển về đây'}</button>
    </form>
  )
}

function NewPurchaseOrder({ branchId, ingredients, suppliers, lowIds, onCreate }: {
  branchId: number; ingredients: IngredientResponse[]; suppliers: SupplierResponse[]; lowIds: Set<number | undefined>
  onCreate: (body: unknown) => Promise<void>
}) {
  const [supplierId, setSupplierId] = useState('')
  const [lines, setLines] = useState<{ ingredientId: string; quantity: string; unitPrice: string }[]>([{ ingredientId: '', quantity: '', unitPrice: '' }])
  const [submitting, setSubmitting] = useState(false)
  const total = lines.reduce((s, l) => s + Number(l.quantity || 0) * Number(l.unitPrice || 0), 0)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (submitting) return
    setSubmitting(true)
    try {
      await onCreate({
        branchId, supplierId: Number(supplierId),
        items: lines.filter((l) => l.ingredientId).map((l) => ({ ingredientId: Number(l.ingredientId), quantity: Number(l.quantity), unitPrice: Number(l.unitPrice) })),
      })
      setLines([{ ingredientId: '', quantity: '', unitPrice: '' }])
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="panel panel-pad" style={{ display: 'grid', gap: 12 }} onSubmit={submit}>
      <h2 className="card-title">Lập phiếu nhập</h2>
      <label className="field">Nhà cung cấp
        <select className="select" required value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
          <option value="">Chọn nhà cung cấp</option>
          {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      {lines.map((l, i) => (
        <div key={i} className="row" style={{ alignItems: 'flex-end' }}>
          <label className="field" style={{ flex: 2, minWidth: 150 }}>Nguyên liệu
            <select className="select" required value={l.ingredientId} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, ingredientId: e.target.value } : x)))}>
              <option value="">Chọn</option>
              {ingredients.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.unit}){lowIds.has(g.id) ? ' · sắp hết' : ''}</option>)}
            </select>
          </label>
          <label className="field" style={{ flex: 1, minWidth: 80 }}>Số lượng<input className="input num" required type="number" min={0.001} step="0.1" value={l.quantity} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} /></label>
          <label className="field" style={{ flex: 1, minWidth: 100 }}>Đơn giá<input className="input num" required type="number" min={0} step={1000} value={l.unitPrice} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, unitPrice: e.target.value } : x)))} /></label>
          <button type="button" className="icon-btn" aria-label="Bỏ dòng" disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
        </div>
      ))}
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <button type="button" className="btn btn-sm" onClick={() => setLines([...lines, { ingredientId: '', quantity: '', unitPrice: '' }])}><Plus size={14} aria-hidden="true" /> Thêm dòng</button>
        <span className="po-total">Thành tiền <strong className="num">{money(total)}</strong></span>
      </div>
      <button className="btn btn-primary btn-lg" disabled={submitting}>{submitting ? 'Đang lập phiếu…' : 'Lập phiếu (chờ duyệt)'}</button>
    </form>
  )
}
