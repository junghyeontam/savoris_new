// Small harness for running SAVORIS test cases against the local QA backend.
import { execFileSync } from 'node:child_process'

export const BASE = 'http://localhost:8080/api/v1'
export const PW = 'savoris123'

export class Session {
  constructor(name) { this.name = name; this.cookies = {} }
  cookieHeader() { return Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; ') }
  absorb(res) {
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [pair] = c.split(';'); const i = pair.indexOf('=')
      const k = pair.slice(0, i), v = pair.slice(i + 1)
      if (v === '') delete this.cookies[k]; else this.cookies[k] = v
    }
  }
}

export const anon = () => new Session('anon')

export async function api(s, method, path, body, opts = {}) {
  const headers = { ...(opts.headers ?? {}) }
  if (s && Object.keys(s.cookies).length) headers.Cookie = s.cookieHeader()
  let payload
  if (opts.form) payload = opts.form
  else if (opts.rawBody !== undefined) { payload = opts.rawBody; headers['Content-Type'] ??= 'application/json' }
  else if (body !== undefined) { payload = JSON.stringify(body); headers['Content-Type'] = 'application/json' }
  const t0 = performance.now()
  const res = await fetch(BASE + path, { method, headers, body: payload })
  const ms = performance.now() - t0
  s?.absorb(res)
  const text = await res.text()
  let data = text
  try { data = text ? JSON.parse(text) : null } catch { /* keep text */ }
  return { status: res.status, body: data, ms, headers: res.headers }
}

const sessions = {}
export async function login(username, password = PW, fresh = false) {
  if (!fresh && sessions[username]) return sessions[username]
  const s = new Session(username)
  const r = await api(s, 'POST', '/auth/login', { username, password })
  if (r.status !== 200) throw new Error(`login ${username} failed: ${r.status} ${JSON.stringify(r.body)}`)
  s.me = r.body
  if (!fresh) sessions[username] = s
  return s
}

export function sql(q) {
  return execFileSync('docker', ['exec', 'savoris-qa-db', 'psql', '-U', 'savoris', '-d', 'savoris', '-At', '-F', '|', '-c', q], { encoding: 'utf8' }).trim()
}

// ---- describing responses in plain Vietnamese ----
export function msg(r) {
  const b = r.body
  if (b && typeof b === 'object') {
    const errs = Array.isArray(b.errors) && b.errors.length ? ' (' + b.errors.map(e => `${e.field}: ${e.message}`).join('; ') + ')' : ''
    if (b.message || b.code) return `${b.code ?? ''}${b.message ? ' – "' + b.message + '"' : ''}${errs}`.trim()
  }
  return typeof b === 'string' ? b.slice(0, 120) : ''
}
export const said = (r) => `Hệ thống trả mã ${r.status}${msg(r) ? ', ' + msg(r) : ''}`

// ---- case builder & common verdicts ----
export function suite(mod, member) {
  const list = []
  const add = (id, sub, kind, type, desc, steps, data, expected, run, opt = {}) =>
    list.push({ id, mod, member, sub, kind, type, desc, steps, data, expected, run, how: opt.how ?? (type === 'GUI' ? 'Giao diện (Chrome)' : 'API'), dep: opt.dep ?? '' })
  return { list, add }
}

export const deny = (r, what = 'Dữ liệu không thay đổi.') => r.status === 403
  ? { pass: true, actual: `Bị từ chối, mã 403${msg(r) ? ' (' + msg(r) + ')' : ''}. ${what}` }
  : { pass: false, actual: `Không bị chặn: ${said(r)}.` }

export const needLogin = (r) => r.status === 401
  ? { pass: true, actual: 'Bị từ chối, mã 401: yêu cầu đăng nhập. Không có dữ liệu nào được trả về hoặc thay đổi.' }
  : { pass: false, actual: `Không yêu cầu đăng nhập: ${said(r)}.` }

export const invalid = (r, field, note = 'Không có dữ liệu nào được lưu.') => {
  const errs = r.body?.errors ?? []
  const hit = r.status === 400 && (!field || errs.some(e => e.field === field || e.field?.endsWith('.' + field) || e.field?.startsWith(field)))
  return hit
    ? { pass: true, actual: `Báo lỗi 400${msg(r) ? ': ' + msg(r) : ''}. ${note}` }
    : { pass: false, actual: `Không báo lỗi đúng trường ${field ?? ''}: ${said(r)}.` }
}

export const rejected = (r, codes = [400, 409, 422], note = '') => codes.includes(r.status)
  ? { pass: true, actual: `Bị từ chối, mã ${r.status}${msg(r) ? ': ' + msg(r) : ''}. ${note}`.trim() }
  : { pass: false, actual: `Không bị từ chối: ${said(r)}. ${note}`.trim() }

export const verdict = (ok, good, bad) => ({ pass: !!ok, actual: ok ? good : bad })

export const uid = () => Math.random().toString(36).slice(2, 7).toUpperCase()
export const money = (n) => Number(n).toLocaleString('vi-VN') + 'đ'
export const fmtDT = (d) => {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:00`
}
export const fmtD = (d) => fmtDT(d).slice(0, 10)
export const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d }
