import { useEffect, useState, type FormEvent } from 'react'
import { Award, History, Plus, Search } from 'lucide-react'
import { ApiError, get, post } from '../api/client'
import type { CustomerProfile } from '../api/customer-client'
import { ErrorNotice } from '../components/Feedback'
import { useToast } from '../components/Toast'
import { VN_PHONE_ERROR, isValidVnPhone, normalizeVnPhone } from '../lib/phone'
import { PageHeading, dayTime, vnd } from './shared'

interface PointTx {
  id: number
  points: number
  type: string
  note?: string
  orderId?: number
  createdAt: string
}

const TIER_LABEL: Record<string, string> = {
  BRONZE: 'Đồng',
  SILVER: 'Bạc',
  GOLD: 'Vàng',
  PLATINUM: 'Bạch Kim',
}

export function CustomersAdminPage() {
  const toast = useToast()
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<CustomerProfile[]>([])
  const [selected, setSelected] = useState<CustomerProfile | null>(null)
  const [history, setHistory] = useState<PointTx[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [newName, setNewName] = useState('')
  const [newPhone, setNewPhone] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [creating, setCreating] = useState(false)

  async function search(term: string) {
    setLoading(true); setError('')
    try {
      const list = await get<CustomerProfile[]>(`/customers/search?q=${encodeURIComponent(term)}`)
      setRows(list ?? [])
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không tìm được khách hàng')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void search('') }, [])

  async function openHistory(c: CustomerProfile) {
    setSelected(c)
    try {
      setHistory(await get<PointTx[]>(`/customers/${c.id}/points`))
    } catch {
      setHistory([])
    }
  }

  async function createCustomer(e: FormEvent) {
    e.preventDefault()
    if (creating || !newName.trim() || !newPhone.trim()) return
    if (!isValidVnPhone(newPhone)) {
      setError(VN_PHONE_ERROR)
      return
    }
    setCreating(true); setError('')
    try {
      await post('/customers', { fullName: newName.trim(), phone: normalizeVnPhone(newPhone), email: newEmail.trim() || undefined })
      setNewName(''); setNewPhone(''); setNewEmail('')
      toast('Đã tạo hồ sơ khách hàng')
      await search(q)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không tạo được khách hàng')
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="ap-page">
      <PageHeading
        kicker="SAVORIS · KHÁCH HÀNG & LOYALTY"
        title="Khách hàng & Hội viên"
        subtitle="Tra cứu khách hàng, theo dõi hạng thành viên (Đồng / Bạc / Vàng / Bạch Kim), hệ số tích điểm và lịch sử điểm thưởng."
      />
      {error && <ErrorNotice message={error} />}

      <section className="ad-panel" style={{ marginBottom: 20 }}>
        <h2 style={{ marginTop: 0 }}>Thêm hồ sơ khách hàng mới</h2>
        <form className="ad-row" onSubmit={createCustomer} style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <label className="ad-field">
            Họ tên
            <input required value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Nguyễn Văn A" />
          </label>
          <label className="ad-field">
            Số điện thoại
            <input required type="tel" maxLength={15} value={newPhone} onChange={(e) => setNewPhone(e.target.value)} placeholder="0901234567" />
          </label>
          <label className="ad-field">
            Email (tùy chọn)
            <input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="khach@email.com" />
          </label>
          <button type="submit" className="ap-primary" disabled={creating}><Plus size={15} /> Thêm khách</button>
        </form>
      </section>

      <form className="ad-row" onSubmit={(e) => { e.preventDefault(); void search(q) }} style={{ marginBottom: 16 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm theo tên hoặc số điện thoại…" style={{ flex: 1 }} />
        <button type="submit" className="ap-secondary"><Search size={15} /> Tìm kiếm</button>
      </form>

      <div className="ap-table-wrap">
        <table className="ap-table">
          <thead>
            <tr>
              <th>Khách hàng</th>
              <th>Số điện thoại</th>
              <th>Hạng thành viên</th>
              <th>Hệ số</th>
              <th>Điểm khả dụng</th>
              <th>Tổng chi tiêu</th>
              <th>Lịch sử điểm</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                <td><strong>{c.fullName || 'Khách hàng'}</strong><small>{c.email || '—'}</small></td>
                <td>{c.phone}</td>
                <td><span className="ap-status active"><Award size={12} style={{ marginRight: 4, verticalAlign: '-1px' }} /> {TIER_LABEL[c.tier] ?? c.tier}</span></td>
                <td>×{c.earnMultiplier ?? 1}</td>
                <td><b>{(c.points ?? 0).toLocaleString('vi-VN')}</b> điểm</td>
                <td>{vnd(c.totalSpent)}</td>
                <td>
                  <button className="ap-text-button" onClick={() => void openHistory(c)}><History size={14} /> Xem điểm</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {loading ? <div className="ap-empty">Đang tải danh sách khách hàng…</div> : rows.length === 0 ? <div className="ap-empty">Không tìm thấy khách hàng nào.</div> : null}
      </div>

      {selected && (
        <section className="ad-panel" style={{ marginTop: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h2 style={{ margin: 0 }}>Lịch sử điểm · {selected.fullName} ({selected.phone})</h2>
            <button className="ap-secondary" onClick={() => setSelected(null)}>Đóng</button>
          </div>
          {history.length === 0 ? <p className="ad-muted">Chưa có giao dịch điểm nào.</p> : (
            <table className="ap-table">
              <thead><tr><th>Thời gian</th><th>Loại</th><th>Biến động</th><th>Ghi chú</th></tr></thead>
              <tbody>
                {history.map((tx) => (
                  <tr key={tx.id}>
                    <td>{dayTime(tx.createdAt)}</td>
                    <td>{tx.type}</td>
                    <td style={{ color: tx.points >= 0 ? '#059669' : '#dc2626', fontWeight: 600 }}>{tx.points >= 0 ? `+${tx.points}` : tx.points}</td>
                    <td>{tx.note || (tx.orderId ? `Đơn #${tx.orderId}` : '—')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </div>
  )
}
