export interface VietQrBankOption {
  code: string
  label: string
}

/** Standard Vietnamese bank short names accepted by SePay / VietQR image endpoint (letters & digits only). */
export const VIETQR_BANKS: VietQrBankOption[] = [
  { code: 'MBBank', label: 'MB Bank (MB)' },
  { code: 'Vietcombank', label: 'Vietcombank (VCB)' },
  { code: 'VietinBank', label: 'VietinBank (CTG)' },
  { code: 'BIDV', label: 'BIDV' },
  { code: 'Techcombank', label: 'Techcombank (TCB)' },
  { code: 'ACB', label: 'ACB' },
  { code: 'VPBank', label: 'VPBank' },
  { code: 'TPBank', label: 'TPBank' },
  { code: 'Sacombank', label: 'Sacombank (STB)' },
  { code: 'Agribank', label: 'Agribank' },
  { code: 'HDBank', label: 'HDBank' },
  { code: 'VIB', label: 'VIB' },
  { code: 'SHB', label: 'SHB' },
  { code: 'OCB', label: 'OCB' },
  { code: 'MSB', label: 'MSB' },
  { code: 'SeABank', label: 'SeABank' },
  { code: 'Eximbank', label: 'Eximbank' },
  { code: 'LPBank', label: 'LPBank' },
  { code: 'NamABank', label: 'Nam A Bank' },
  { code: 'Cake', label: 'CAKE by VPBank' },
  { code: 'Timo', label: 'Timo Digital Bank' },
]

export function findVietQrBank(code?: string | null): VietQrBankOption | undefined {
  if (!code) return undefined
  const lower = code.trim().toLowerCase()
  return VIETQR_BANKS.find((b) => b.code.toLowerCase() === lower)
}

export function bankDisplayName(code?: string | null): string {
  if (!code) return '—'
  return findVietQrBank(code)?.label ?? code
}

export function sepayPreviewQrUrl(bank: string, accountNumber: string, amount?: number, content?: string): string {
  const params = new URLSearchParams({
    acc: accountNumber.trim(),
    bank: bank.trim(),
    template: 'compact',
  })
  if (amount != null && amount > 0) params.set('amount', String(Math.round(amount)))
  if (content?.trim()) params.set('des', content.trim())
  return `https://qr.sepay.vn/img?${params.toString()}`
}
