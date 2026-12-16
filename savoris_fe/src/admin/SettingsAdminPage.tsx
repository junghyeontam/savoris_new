import { useEffect, useState } from 'react'
import { AlertTriangle, Building2, CheckCircle2, Copy, Percent, QrCode, Save, ShieldCheck } from 'lucide-react'
import { ApiError, apiOrigin, get, put } from '../api/client'
import { useAuth } from '../auth'
import { useToast } from '../components/Toast'
import { ErrorNotice } from '../components/Feedback'
import { VIETQR_BANKS, bankDisplayName, findVietQrBank, sepayPreviewQrUrl } from '../lib/vietqr-banks'
import { readDecimalInput } from '../lib/number-input'
import { PageHeading } from './shared'

interface PercentSetting { percent: number }
interface BankAccountSetting { bank: string; accountNumber: string; accountName: string; autoConfirm: boolean; webhookPath: string }

const CUSTOM_BANK_VALUE = '__CUSTOM__'

export function SettingsAdminPage() {
  const { branches } = useAuth()
  const toast = useToast()

  const [vat, setVat] = useState('8')
  const [vatBusy, setVatBusy] = useState(false)
  const [sc, setSc] = useState('0')
  const [scBusy, setScBusy] = useState(false)

  const [branchId, setBranchId] = useState<number | ''>('')
  const [bank, setBank] = useState<BankAccountSetting | null>(null)
  const [customBankMode, setCustomBankMode] = useState(false)
  const [qrPreviewError, setQrPreviewError] = useState(false)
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
    if (!branchId) { setBank(null); setCustomBankMode(false); return }
    let cancelled = false
    setBank(null)
    get<BankAccountSetting>(`/settings/branches/${branchId}/bank-account`)
      .then((res) => {
        if (cancelled) return
        const normalized: BankAccountSetting = {
          bank: res.bank ?? '',
          accountNumber: res.accountNumber ?? '',
          accountName: res.accountName ?? '',
          autoConfirm: Boolean(res.autoConfirm),
          webhookPath: res.webhookPath ?? '/api/v1/public/sepay/webhook',
        }
        setBank(normalized)
        setCustomBankMode(Boolean(normalized.bank && !findVietQrBank(normalized.bank)))
        setQrPreviewError(false)
        setError('')
      })
      .catch((e) => {
        if (cancelled) return
        setBank(null)
        setCustomBankMode(false)
        setError(e instanceof ApiError ? e.message : 'Không tải được cấu hình ngân hàng chi nhánh')
      })
    return () => { cancelled = true }
  }, [branchId])

  useEffect(() => {
    setQrPreviewError(false)
  }, [bank?.bank, bank?.accountNumber])

  async function saveVat() {
    if (!vat.trim()) {
      setError('Vui lòng nhập thuế suất VAT (0% – 100%).')
      return
    }
    const num = Number(vat)
    if (!Number.isFinite(num) || num < 0 || num > 100) {
      setError('Thuế VAT phải nằm trong khoảng 0% đến 100%.')
      return
    }
    setVatBusy(true); setError('')
    try {
      const saved = await put<PercentSetting>('/settings/vat', { percent: num })
      setVat(String(saved.percent))
      toast(`Đã cập nhật thuế VAT thành ${saved.percent}%`)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không lưu được thuế VAT')
    } finally {
      setVatBusy(false)
    }
  }

  async function saveServiceCharge() {
    if (!sc.trim()) {
      setError('Vui lòng nhập phí dịch vụ (0% – 30%).')
      return
    }
    const num = Number(sc)
    if (!Number.isFinite(num) || num < 0 || num > 30) {
      setError('Phí dịch vụ phải nằm trong khoảng 0% đến 30%.')
      return
    }
    setScBusy(true); setError('')
    try {
      const saved = await put<PercentSetting>('/settings/service-charge', { percent: num })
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
    const cleanBank = (bank.bank ?? '').replace(/[^A-Za-z0-9]/g, '')
    const cleanAcc = (bank.accountNumber ?? '').replace(/\D/g, '')
    const cleanName = (bank.accountName ?? '').trim()
    if ((cleanBank && !cleanAcc) || (!cleanBank && cleanAcc)) {
      setError('Vui lòng nhập đủ cả ngân hàng và số tài khoản (hoặc xóa cả hai để gỡ cấu hình).')
      return
    }
    setBankBusy(true); setError('')
    try {
      const saved = await put<BankAccountSetting>(`/settings/branches/${branchId}/bank-account`, {
        bank: cleanBank,
        accountNumber: cleanAcc,
        accountName: cleanName,
      })
      setBank({
        bank: saved.bank ?? '',
        accountNumber: saved.accountNumber ?? '',
        accountName: saved.accountName ?? '',
        autoConfirm: Boolean(saved.autoConfirm),
        webhookPath: saved.webhookPath ?? '/api/v1/public/sepay/webhook',
      })
      toast('Đã cập nhật tài khoản nhận chuyển khoản')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không lưu được tài khoản ngân hàng')
    } finally {
      setBankBusy(false)
    }
  }

  async function copyWebhook(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      toast('Đã sao chép địa chỉ Webhook SePay')
    } catch {
      toast('Không sao chép được địa chỉ Webhook', true)
    }
  }

  const matchedBank = findVietQrBank(bank?.bank)
  const bankSelectValue = customBankMode ? CUSTOM_BANK_VALUE : (matchedBank?.code ?? '')
  const canPreviewQr = Boolean(bank?.bank?.trim() && bank?.accountNumber?.replace(/\D/g, ''))
  const previewQrUrl = canPreviewQr ? sepayPreviewQrUrl(bank!.bank, bank!.accountNumber) : ''
  const origin = typeof apiOrigin === 'function' ? apiOrigin() : (typeof window !== 'undefined' ? window.location.origin : '')
  const webhookPath = bank?.webhookPath || '/api/v1/public/sepay/webhook'
  const fullWebhookUrl = origin ? `${origin}${webhookPath}` : webhookPath
  const sepayActive = Boolean(bank?.autoConfirm && canPreviewQr)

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
              <input type="number" min={0} max={100} step={0.5} value={vat} onChange={(e) => setVat(readDecimalInput(e, { max: 100 }))} />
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
              <input type="number" min={0} max={30} step={0.5} value={sc} onChange={(e) => setSc(readDecimalInput(e, { max: 30 }))} />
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
            <h2 style={{ margin: 0 }}>Tài khoản chuyển khoản &amp; VietQR theo chi nhánh</h2>
          </div>
          <select className="ad-select" aria-label="Chọn chi nhánh cấu hình ngân hàng" value={branchId} onChange={(e) => setBranchId(e.target.value ? Number(e.target.value) : '')}>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}
          </select>
        </div>
        {bank ? (
          <div className="ad-bank-grid">
            <div className="ad-bank-form">
              <div className="ad-row" style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <label className="ad-field">
                  Ngân hàng VietQR
                  <select
                    aria-label="Ngân hàng VietQR"
                    value={bankSelectValue}
                    onChange={(e) => {
                      const val = e.target.value
                      if (val === CUSTOM_BANK_VALUE) {
                        setCustomBankMode(true)
                      } else {
                        setCustomBankMode(false)
                        setBank({ ...bank, bank: val })
                      }
                    }}
                  >
                    <option value="">-- Chọn ngân hàng --</option>
                    {VIETQR_BANKS.map((item) => (
                      <option key={item.code} value={item.code}>{item.label}</option>
                    ))}
                    <option value={CUSTOM_BANK_VALUE}>Khác (nhập mã thủ công)…</option>
                  </select>
                </label>
                {customBankMode && (
                  <label className="ad-field">
                    Mã ngân hàng SePay (chữ &amp; số)
                    <input
                      maxLength={30}
                      value={bank.bank ?? ''}
                      onChange={(e) => setBank({ ...bank, bank: e.target.value.replace(/[^A-Za-z0-9]/g, '') })}
                      placeholder="VD: MBBank, KienLongBank…"
                    />
                  </label>
                )}
                <label className="ad-field">
                  Số tài khoản
                  <input
                    inputMode="numeric"
                    maxLength={20}
                    value={bank.accountNumber ?? ''}
                    onChange={(e) => setBank({ ...bank, accountNumber: e.target.value.replace(/\D/g, '') })}
                    placeholder="Chỉ nhập chữ số"
                  />
                </label>
                <label className="ad-field">
                  Chủ tài khoản
                  <input
                    maxLength={100}
                    value={bank.accountName ?? ''}
                    onChange={(e) => setBank({ ...bank, accountName: e.target.value.toUpperCase() })}
                    placeholder="CONG TY SAVORIS"
                  />
                </label>
                <button className="ap-primary" disabled={bankBusy} onClick={() => void saveBank()}>
                  <Save size={15} /> {bankBusy ? 'Đang lưu…' : 'Lưu tài khoản'}
                </button>
              </div>

              <div className={`ad-sepay-box${sepayActive ? ' is-auto' : ''}`}>
                <div className="ad-sepay-head">
                  {sepayActive
                    ? <><CheckCircle2 size={16} /> <strong>Tự động xác nhận SePay đang bật</strong></>
                    : <><AlertTriangle size={16} /> <strong>{bank.autoConfirm ? 'Chưa nhập tài khoản nhận tiền cho chi nhánh này' : 'Chế độ xác nhận thủ công (chưa đặt SEPAY_API_KEY)'}</strong></>}
                </div>
                <p className="ad-muted" style={{ margin: '4px 0 8px', fontSize: 12.5 }}>
                  {sepayActive
                    ? 'Tiền chuyển khoản có mã đơn và đủ số tiền sẽ tự động gạch nợ cho cả đơn ăn tại bàn, mang về tại quầy lẫn đơn web.'
                    : 'Mã VietQR động vẫn tự động hiển thị tại quầy thu ngân và trang khách mang về; thu ngân đối chiếu tiền về rồi bấm xác nhận thu tiền.'}
                </p>
                <div className="ad-webhook-row">
                  <span className="ad-muted" style={{ fontSize: 12 }}>Webhook SePay:</span>
                  <code>{fullWebhookUrl}</code>
                  <button type="button" className="ap-secondary" onClick={() => void copyWebhook(fullWebhookUrl)}>
                    <Copy size={13} /> Chép
                  </button>
                </div>
              </div>
            </div>

            <div className="ad-bank-preview" aria-label="Xem trước mã VietQR chi nhánh">
              {canPreviewQr ? (
                <>
                  <div className="ad-bank-preview-frame">
                    {qrPreviewError ? (
                      <div className="ad-bank-preview-empty">
                        <AlertTriangle size={22} />
                        <span>Không tải được ảnh VietQR. Kiểm tra lại mã ngân hàng hoặc kết nối mạng.</span>
                      </div>
                    ) : (
                      <img
                        src={previewQrUrl}
                        alt={`Mã VietQR xem trước ${bank.bank} ${bank.accountNumber}`}
                        onError={() => setQrPreviewError(true)}
                      />
                    )}
                  </div>
                  <div className="ad-bank-preview-meta">
                    <strong>{bankDisplayName(bank.bank)}</strong>
                    <span>STK: <b>{bank.accountNumber}</b></span>
                    {bank.accountName && <span>{bank.accountName}</span>}
                    <small>Quét thử để kiểm tra STK. Khi thanh toán tại quầy/web, hệ thống tự điền sẵn số tiền và mã đơn.</small>
                  </div>
                </>
              ) : (
                <div className="ad-bank-preview-empty">
                  <QrCode size={28} />
                  <span>Chọn ngân hàng và nhập số tài khoản để xem trước mã VietQR.</span>
                </div>
              )}
            </div>
          </div>
        ) : <p className="ad-muted">Chọn chi nhánh để cấu hình tài khoản nhận chuyển khoản.</p>}
      </section>
    </div>
  )
}
