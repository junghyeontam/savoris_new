import { useEffect, useState } from 'react'
import { Building2, Percent, Save, ShieldCheck } from 'lucide-react'
import { ApiError, get, put } from '../api/client'
import { useAuth } from '../auth'
import { useToast } from '../components/Toast'
import { ErrorNotice } from '../components/Feedback'
import { PageHeading } from './shared'

interface PercentSetting { percent: number }
interface BankAccountSetting { bank: string; accountNumber: string; accountName: string; autoConfirm: boolean; webhookPath: string }

export function SettingsAdminPage() {
  const { branches } = useAuth()
  const toast = useToast()

  const [vat, setVat] = useState('8')
  const [vatBusy, setVatBusy] = useState(false)
  const [sc, setSc] = useState('0')
  const [scBusy, setScBusy] = useState(false)

  const [branchId, setBranchId] = useState<number | ''>('')
  const [bank, setBank] = useState<BankAccountSetting | null>(null)
  const [bankBusy, setBankBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all([
      get<PercentSetting>('/settings/vat').then((r) => setVat(String(r.percent ?? 0))),
      get<PercentSetting>('/settings/service-charge').then((r) => setSc(String(r.percent ?? 0))),
    ]).catch((e) => setError(e instanceof ApiError ? e.message : 'Không tải được cấu hình hệ thống'))
  }, [])

  useEffect(() => {
    if (!branchId && branches.length > 0 && branches[0].id) {
      setBranchId(branches[0].id)
    }
  }, [branches, branchId])

  useEffect(() => {
    if (!branchId) { setBank(null); return }
    get<BankAccountSetting>(`/settings/branches/${branchId}/bank-account`)
      .then(setBank)
      .catch(() => setBank({ bank: '', accountNumber: '', accountName: '', autoConfirm: false, webhookPath: '' }))
  }, [branchId])

  async function saveVat() {
    setVatBusy(true); setError('')
    try {
      const saved = await put<PercentSetting>('/settings/vat', { percent: Number(vat) })
      setVat(String(saved.percent))
      toast(`Đã cập nhật thuế VAT thành ${saved.percent}%`)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không lưu được thuế VAT')
    } finally {
      setVatBusy(false)
    }
  }

  async function saveServiceCharge() {
    setScBusy(true); setError('')
    try {
      const saved = await put<PercentSetting>('/settings/service-charge', { percent: Number(sc) })
      setSc(String(saved.percent))
      toast(`Đã cập nhật phí dịch vụ (tại bàn) thành ${saved.percent}%`)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không lưu được phí dịch vụ')
    } finally {
      setScBusy(false)
    }
  }

  async function saveBank() {
    if (!branchId || !bank) return
    setBankBusy(true); setError('')
    try {
      const saved = await put<BankAccountSetting>(`/settings/branches/${branchId}/bank-account`, {
        bank: bank.bank,
        accountNumber: bank.accountNumber,
        accountName: bank.accountName,
      })
      setBank(saved)
      toast('Đã cập nhật tài khoản nhận chuyển khoản')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không lưu được tài khoản ngân hàng')
    } finally {
      setBankBusy(false)
    }
  }

  return (
    <div className="ap-page">
      <PageHeading
        kicker="SAVORIS · CẤU HÌNH CHUỖI"
        title="Cài đặt hệ thống"
        subtitle="Thiết lập thuế VAT, phí dịch vụ ăn tại bàn và tài khoản VietQR theo từng chi nhánh (mọi thay đổi đều được ghi nhật ký kiểm toán)."
      />
      {error && <ErrorNotice message={error} />}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 20, marginBottom: 24 }}>
        <section className="ad-panel">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <Percent size={18} />
            <h2 style={{ margin: 0 }}>Thuế VAT toàn chuỗi</h2>
          </div>
          <p className="ad-muted" style={{ marginBottom: 14 }}>Áp dụng cho hóa đơn tạo mới. Hóa đơn cũ giữ nguyên snapshot thuế tại thời điểm mở.</p>
          <div className="ad-row" style={{ alignItems: 'flex-end' }}>
            <label className="ad-field">
              Thuế suất VAT (%)
              <input type="number" min={0} max={100} step={0.5} value={vat} onChange={(e) => setVat(e.target.value)} />
            </label>
            <button className="ap-primary" disabled={vatBusy} onClick={() => void saveVat()}>
              <Save size={15} /> {vatBusy ? 'Đang lưu…' : 'Lưu VAT'}
            </button>
          </div>
        </section>

        <section className="ad-panel">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <ShieldCheck size={18} />
            <h2 style={{ margin: 0 }}>Phí dịch vụ ăn tại bàn (Service Charge)</h2>
          </div>
          <p className="ad-muted" style={{ marginBottom: 14 }}>Chỉ áp dụng cho đơn <b>Ăn tại bàn (DINE_IN)</b>, không tính vào đơn mang về. Đặt 0% để tắt.</p>
          <div className="ad-row" style={{ alignItems: 'flex-end' }}>
            <label className="ad-field">
              Phí dịch vụ (0 – 30%)
              <input type="number" min={0} max={30} step={0.5} value={sc} onChange={(e) => setSc(e.target.value)} />
            </label>
            <button className="ap-primary" disabled={scBusy} onClick={() => void saveServiceCharge()}>
              <Save size={15} /> {scBusy ? 'Đang lưu…' : 'Lưu phí dịch vụ'}
            </button>
          </div>
        </section>
      </div>

      <section className="ad-panel">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Building2 size={18} />
            <h2 style={{ margin: 0 }}>Tài khoản chuyển khoản & VietQR theo chi nhánh</h2>
          </div>
          <select className="ad-select" aria-label="Chọn chi nhánh cấu hình ngân hàng" value={branchId} onChange={(e) => setBranchId(e.target.value ? Number(e.target.value) : '')}>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}
          </select>
        </div>
        {bank ? (
          <div className="ad-row" style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <label className="ad-field">
              Ngân hàng (MBBank, Vietcombank…)
              <input value={bank.bank ?? ''} onChange={(e) => setBank({ ...bank, bank: e.target.value })} placeholder="VD: MBBank" />
            </label>
            <label className="ad-field">
              Số tài khoản
              <input value={bank.accountNumber ?? ''} onChange={(e) => setBank({ ...bank, accountNumber: e.target.value })} placeholder="Chỉ nhập chữ số" />
            </label>
            <label className="ad-field">
              Chủ tài khoản
              <input value={bank.accountName ?? ''} onChange={(e) => setBank({ ...bank, accountName: e.target.value })} placeholder="CONG TY SAVORIS" />
            </label>
            <button className="ap-primary" disabled={bankBusy} onClick={() => void saveBank()}>
              <Save size={15} /> {bankBusy ? 'Đang lưu…' : 'Lưu tài khoản'}
            </button>
          </div>
        ) : <p className="ad-muted">Chọn chi nhánh để cấu hình tài khoản nhận chuyển khoản.</p>}
        {bank && (
          <p className="ad-muted" style={{ marginTop: 12, fontSize: 13 }}>
            Xác nhận tự động SePay: <b>{bank.autoConfirm ? 'Đang bật' : 'Chưa cấu hình SEPAY_API_KEY (thu ngân xác nhận thủ công)'}</b> · Webhook: <code>{bank.webhookPath || '/api/v1/public/sepay/webhook'}</code>
          </p>
        )}
      </section>
    </div>
  )
}
