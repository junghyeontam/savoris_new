import { useEffect, useRef, type ReactNode } from 'react'
import { Eye } from 'lucide-react'
import { subscribeEvents } from '../api/client'

export function PageHeading({ kicker, title, subtitle, actions, viewOnly }: {
  kicker: string; title: string; subtitle?: ReactNode; actions?: ReactNode; viewOnly?: boolean
}) {
  return <div className="ap-heading">
    <div>
      <span className="ap-kicker">{kicker}</span>
      <h1>{title}{viewOnly && <ViewOnlyBadge />}</h1>
      {subtitle && <p>{subtitle}</p>}
    </div>
    {actions && <div className="ap-heading-actions">{actions}</div>}
  </div>
}

/** Shown wherever the owner looks at a branch screen: every action button is hidden */
export function ViewOnlyBadge() {
  return <span className="ad-view-only" title="Chủ chuỗi xem màn hình chi nhánh: không có nút thao tác"><Eye size={13} aria-hidden="true" />Chế độ xem</span>
}

/** Reloads whenever something changes at the branch (orders, dishes, tables, bookings, approvals) */
export function useLiveBranch(branchId: number | undefined, onChange: () => void) {
  const latest = useRef(onChange)
  useEffect(() => { latest.current = onChange })
  useEffect(() => {
    if (!branchId || typeof subscribeEvents !== 'function') return
    return subscribeEvents(`/live/branches/${branchId}/events`, () => latest.current(), () => {})
  }, [branchId])
}

/** Reloads chain-wide order views (OWNER / ACCOUNTANT) when any branch order changes */
export function useLiveChainOrders(enabled: boolean, onChange: () => void) {
  const latest = useRef(onChange)
  useEffect(() => { latest.current = onChange })
  useEffect(() => {
    if (!enabled || typeof subscribeEvents !== 'function') return
    return subscribeEvents('/live/orders/events', () => latest.current(), () => {})
  }, [enabled])
}

export const vnd = (n?: number | null) => new Intl.NumberFormat('vi-VN').format(Math.round(n ?? 0)) + ' ₫'

export const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())

export function shiftIso(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00`)
  d.setDate(d.getDate() + days)
  return new Intl.DateTimeFormat('en-CA').format(d)
}

export const clock = (iso?: string) => iso ? new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '—'
export const dayTime = (iso?: string) => iso ? new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '—'

/** Spreadsheet export: CSV with a BOM so Excel reads Vietnamese correctly */
export function downloadCsv(filename: string, header: string[], rows: (string | number | null | undefined)[][]) {
  const cell = (v: string | number | null | undefined) => {
    const text = v == null ? '' : String(v)
    return /[",\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  }
  const csv = '﻿' + [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')
  save(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${filename}.csv`)
}

/** Excel workbook (SpreadsheetML 2003): opens in Excel with numbers as numbers */
export function downloadExcel(filename: string, sheet: string, header: string[], rows: (string | number | null | undefined)[][]) {
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const cell = (v: string | number | null | undefined) => typeof v === 'number'
    ? `<Cell><Data ss:Type="Number">${v}</Data></Cell>`
    : `<Cell><Data ss:Type="String">${esc(v == null ? '' : String(v))}</Data></Cell>`
  const xml = `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>`
    + `<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">`
    + `<Worksheet ss:Name="${esc(sheet).slice(0, 30)}"><Table>`
    + [header, ...rows].map((r) => `<Row>${r.map(cell).join('')}</Row>`).join('')
    + `</Table></Worksheet></Workbook>`
  save(new Blob([xml], { type: 'application/vnd.ms-excel' }), `${filename}.xls`)
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
