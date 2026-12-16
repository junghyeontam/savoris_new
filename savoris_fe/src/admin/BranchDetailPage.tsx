import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ArrowLeft, ChefHat, ReceiptText, ShoppingBag, UserCheck, Utensils } from 'lucide-react'
import { ApiError, get } from '../api/client'
import type { BranchResponse } from '../api/types'
import { FloorPage } from './FloorPage'
import { KitchenScreen } from './KitchenScreen'
import { BillingPage } from './BillingPage'
import { OrdersAdminPage } from './OrdersAdminPage'
import { HrPage } from './HrPage'
import { ViewOnlyBadge } from './shared'

type Tab = 'floor' | 'orders' | 'kitchen' | 'billing' | 'hr'

export function BranchDetailPage() {
  const { branchId: paramId } = useParams()
  const branchId = Number(paramId)
  const navigate = useNavigate()
  const [branch, setBranch] = useState<BranchResponse | null>(null)
  const [tab, setTab] = useState<Tab>('floor')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!branchId) return
    setLoading(true)
    get<BranchResponse>(`/branches/${branchId}`)
      .then((b) => { setBranch(b); setError('') })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Không tải được chi nhánh'))
      .finally(() => setLoading(false))
  }, [branchId])

  if (loading) return <div className="ap-page"><div className="ap-empty">Đang tải chi nhánh…</div></div>
  if (!branch) return <div className="ap-page"><div className="ap-empty">{error || 'Không tìm thấy chi nhánh'}</div></div>

  return (
    <div className="ap-page">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: '1rem', borderBottom: '1px solid #e5e7eb', paddingBottom: '0.85rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
          <button
            className="ap-secondary"
            onClick={() => navigate('/admin/branches')}
            style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', padding: '0.4rem 0.75rem', fontSize: '0.85rem' }}
          >
            <ArrowLeft size={16} /> Quay lại
          </button>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <h2 style={{ margin: 0, color: '#111827' }}>{branch.code} · {branch.name}</h2>
              <ViewOnlyBadge />
            </div>
            <span style={{ fontSize: '0.82rem', color: '#6b7280' }}>
              Quản lý: {branch.managerName || 'Chưa gán'} · SĐT: {branch.phone || '—'} · Giờ chốt: {branch.dayCutoff || '00:00'}
            </span>
          </div>
        </div>

        <div className="ad-tabs" role="tablist" aria-label="Chi tiết chi nhánh" style={{ marginBottom: 0 }}>
          <button role="tab" aria-selected={tab === 'floor'} className={tab === 'floor' ? 'is-on' : ''} onClick={() => setTab('floor')}>
            <Utensils size={15} style={{ verticalAlign: '-2px', marginRight: 5 }} /> Sơ đồ bàn
          </button>
          <button role="tab" aria-selected={tab === 'orders'} className={tab === 'orders' ? 'is-on' : ''} onClick={() => setTab('orders')}>
            <ShoppingBag size={15} style={{ verticalAlign: '-2px', marginRight: 5 }} /> Đơn hàng &amp; Mang về
          </button>
          <button role="tab" aria-selected={tab === 'kitchen'} className={tab === 'kitchen' ? 'is-on' : ''} onClick={() => setTab('kitchen')}>
            <ChefHat size={15} style={{ verticalAlign: '-2px', marginRight: 5 }} /> Bếp & Bar
          </button>
          <button role="tab" aria-selected={tab === 'billing'} className={tab === 'billing' ? 'is-on' : ''} onClick={() => setTab('billing')}>
            <ReceiptText size={15} style={{ verticalAlign: '-2px', marginRight: 5 }} /> Hóa đơn
          </button>
          <button role="tab" aria-selected={tab === 'hr'} className={tab === 'hr' ? 'is-on' : ''} onClick={() => setTab('hr')}>
            <UserCheck size={15} style={{ verticalAlign: '-2px', marginRight: 5 }} /> Nhân sự &amp; Công
          </button>
        </div>
      </div>

      <div style={{ marginTop: '0.5rem' }}>
        {tab === 'floor' && <FloorPage branchId={branchId} viewOnly={true} />}
        {tab === 'orders' && <OrdersAdminPage branchId={branchId} viewOnly={true} />}
        {tab === 'kitchen' && <KitchenScreen branchId={branchId} viewOnly={true} />}
        {tab === 'billing' && <BillingPage branchId={branchId} viewOnly={true} />}
        {tab === 'hr' && <HrPage branchId={branchId} viewOnly={true} />}
      </div>
    </div>
  )
}
