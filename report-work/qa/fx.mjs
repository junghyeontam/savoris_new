// Shared test fixtures created through the real API.
import { api, login, uid, said } from './lib.mjs'

const need = (r, what) => { if (r.status >= 300) throw new Error(`${what}: ${said(r)}`); return r.body }

export async function category(name = 'Danh mục thử ' + uid()) {
  return need(await api(await login('admin'), 'POST', '/menu-categories', { name, sortOrder: 5 }), 'tạo danh mục')
}

let defaultCat
export async function dish(price = 50000, extra = {}) {
  defaultCat ??= await category('Món chính QA')
  const code = 'QA' + uid()
  return need(await api(await login('admin'), 'POST', '/menu-items', { code, name: 'Món thử ' + code, categoryId: defaultCat.id, basePrice: price, ...extra }), 'tạo món')
}

export async function table(branchId = 1, capacity = 4) {
  const mgr = branchId === 1 ? await login('manager.cn01') : await login('admin')
  const area = need(await api(mgr, 'POST', `/branches/${branchId}/areas`, { name: 'Khu thử ' + uid() }), 'tạo khu vực')
  const t = need(await api(mgr, 'POST', `/areas/${area.id}/tables`, { name: 'B' + uid(), capacity }), 'tạo bàn')
  return { ...t, area }
}

export async function customer(extra = {}) {
  const phone = '09' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0')
  return need(await api(await login('staff1.cn01'), 'POST', '/customers', { fullName: 'Khách thử ' + uid(), phone, email: `kh${uid().toLowerCase()}@qa.local`, ...extra }), 'tạo khách')
}

export async function ingredient(extra = {}) {
  const code = 'NL' + uid()
  return need(await api(await login('admin'), 'POST', '/ingredients', { code, name: 'Nguyên liệu ' + code, unit: 'kg', minStock: 1, ...extra }), 'tạo nguyên liệu')
}

// creates the stock row through stock-count import when the branch does not hold the ingredient yet
export async function setStock(branchId, ingredientId, quantity) {
  const a = await login('admin')
  let r = await api(a, 'PUT', `/inventory/branch/${branchId}/ingredient/${ingredientId}`, { quantity })
  if (r.status === 404) {
    const ing = (await api(a, 'GET', '/ingredients')).body.find(i => i.id === ingredientId)
    need(await api(a, 'POST', `/inventory/branch/${branchId}/import`, { rows: [{ name: ing.name, unit: ing.unit, quantity }] }), 'nhập kho')
    r = await api(a, 'GET', `/inventory/branch/${branchId}/ingredient/${ingredientId}`)
  }
  return need(r, 'đặt tồn kho')
}

// dine-in order created by staff1.cn01 at a fresh table
export async function dineIn(items, extra = {}, who = 'staff1.cn01') {
  const t = extra.tableId ? null : await table(1)
  return need(await api(await login(who), 'POST', '/orders', { branchId: 1, orderType: 'DINE_IN', tableId: t?.id, items, ...extra }), 'tạo đơn')
}
