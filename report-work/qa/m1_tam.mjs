import { api, anon, login, sql, suite, deny, needLogin, invalid, rejected, verdict, said, msg, uid, fmtD, addDays, Session, PW } from './lib.mjs'
import { page, staffLogin, WEB } from './gui.mjs'

const MEMBER = 'Nguyễn Trung Tâm'
export const cases = []
const st = {}   // state shared between cases of this member

async function newStaff(extra = {}) {
  const admin = await login('admin')
  const u = 'qa.' + uid().toLowerCase()
  const body = { code: u.toUpperCase().replace('.', '_'), fullName: 'QA ' + u, username: u, email: u + '@qa.local', phone: '0901234567', password: PW, role: 'STAFF', branchId: 1, hourlyRate: 25000, ...extra }
  const r = await api(admin, 'POST', '/staff', body)
  if (r.status !== 200 && r.status !== 201) throw new Error('newStaff ' + said(r))
  return { ...r.body, password: body.password }
}
const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

// =====================================================================
// 1. Đăng nhập & Đăng xuất
// =====================================================================
{
  const { list, add } = suite('1. Đăng nhập & Đăng xuất', MEMBER)
  const roleLogin = (id, user, roleText, landing, landingText) => add(id, 'Đăng nhập', 'Success', 'Function',
    `Đăng nhập bằng tài khoản ${roleText} đang hoạt động, nhập đúng mật khẩu.`,
    ['Mở trang /nha-hang/dang-nhap', `Nhập tên đăng nhập "${user}" và mật khẩu đúng`, 'Nhấn nút Đăng nhập', 'Quan sát trang được chuyển tới'],
    `Tên đăng nhập: ${user}\nMật khẩu: savoris123`,
    `Đăng nhập thành công, vào ${landingText}.`,
    async () => {
      const p = await page(); await staffLogin(p, user)
      const url = new URL(p.url()).pathname; await p.context().close()
      return verdict(url === landing, `Đăng nhập thành công, chuyển tới ${url} (${landingText}).`, `Sau đăng nhập trang chuyển tới ${url}, không phải ${landing}.`)
    }, { how: 'Giao diện (Chrome)' })
  roleLogin('LOG_01', 'admin', 'chủ chuỗi (ADMIN)', '/admin/overview', 'trang tổng quan của chủ chuỗi')
  roleLogin('LOG_02', 'manager.cn01', 'quản lý chi nhánh (MANAGER)', '/admin/reservations', 'trang đặt bàn của quản lý')
  roleLogin('LOG_03', 'staff1.cn01', 'nhân viên phục vụ (STAFF)', '/admin/floor', 'màn hình sơ đồ bàn / bán hàng')
  roleLogin('LOG_04', 'chef.cn01', 'đầu bếp (CHEF)', '/admin/kitchen', 'màn hình bếp')

  const badLogin = (id, desc, body, data, expected, field, note) => add(id, 'Đăng nhập', 'Not success', 'Function', desc,
    ['Mở trang đăng nhập', 'Nhập dữ liệu như cột Test Data', 'Nhấn Đăng nhập'], data, expected,
    async () => {
      const r = await api(anon(), 'POST', '/auth/login', body)
      if (field) return invalid(r, field, 'Không đăng nhập được.')
      return verdict(r.status === 401, `Báo sai thông tin đăng nhập (401${msg(r) ? ': ' + msg(r) : ''}). ${note ?? 'Không vào được hệ thống.'}`, `Kết quả khác mong đợi: ${said(r)}.`)
    })
  badLogin('LOG_06', 'Nhập đúng tên đăng nhập nhưng sai mật khẩu.', { username: 'staff2.cn04', password: 'saimatkhau' }, 'Tên đăng nhập: staff2.cn04\nMật khẩu: saimatkhau', 'Báo sai thông tin đăng nhập, không vào được hệ thống.')
  badLogin('LOG_07', 'Nhập tên đăng nhập không tồn tại, mật khẩu là của một tài khoản khác.', { username: 'khongtontai01', password: PW }, 'Tên đăng nhập: khongtontai01\nMật khẩu: savoris123', 'Báo sai thông tin đăng nhập.')
  badLogin('LOG_08', 'Nhập sai cả tên đăng nhập lẫn mật khẩu.', { username: 'sai.ten.dn', password: 'sai123' }, 'Tên đăng nhập: sai.ten.dn\nMật khẩu: sai123', 'Báo sai thông tin đăng nhập.')
  badLogin('LOG_09', 'Để trống ô tên đăng nhập, chỉ nhập mật khẩu.', { username: '', password: PW }, 'Tên đăng nhập: (trống)\nMật khẩu: savoris123', 'Yêu cầu nhập tên đăng nhập.', 'username')
  badLogin('LOG_10', 'Nhập tên đăng nhập nhưng để trống mật khẩu.', { username: 'admin', password: '' }, 'Tên đăng nhập: admin\nMật khẩu: (trống)', 'Yêu cầu nhập mật khẩu.', 'password')
  badLogin('LOG_11', 'Để trống cả tên đăng nhập và mật khẩu.', { username: '', password: '' }, 'Cả hai ô để trống', 'Yêu cầu nhập đủ tên đăng nhập và mật khẩu.', 'username')
  badLogin('LOG_12', 'Nhập tên đăng nhập chỉ có 2 ký tự.', { username: 'ab', password: PW }, 'Tên đăng nhập: ab', 'Báo tên đăng nhập phải dài từ 3 đến 100 ký tự.', 'username')
  badLogin('LOG_13', 'Nhập tên đăng nhập dài 101 ký tự.', { username: 'a'.repeat(101), password: PW }, 'Tên đăng nhập: chuỗi "a" lặp 101 lần', 'Báo tên đăng nhập vượt quá 100 ký tự.', 'username')
  badLogin('LOG_14', 'Tên đăng nhập chỉ gồm dấu cách.', { username: '     ', password: PW }, 'Tên đăng nhập: 5 dấu cách', 'Không chấp nhận tên đăng nhập rỗng.', 'username')

  add('LOG_15', 'Đăng nhập', 'Not success', 'Function', 'Đăng nhập bằng tài khoản của nhân viên đã nghỉ việc.',
    ['Quản lý cho một nhân viên nghỉ việc', 'Dùng tài khoản của nhân viên đó để đăng nhập'], 'Tài khoản thử mới tạo, sau đó chuyển sang nghỉ việc\nMật khẩu: savoris123', 'Từ chối đăng nhập.',
    async () => {
      const s = await newStaff(); const admin = await login('admin')
      await api(admin, 'DELETE', `/staff/${s.id}`)
      const r = await api(anon(), 'POST', '/auth/login', { username: s.username, password: PW })
      return verdict(r.status === 401 || r.status === 403, `Từ chối đăng nhập (${r.status}${msg(r) ? ': ' + msg(r) : ''}).`, `Vẫn đăng nhập được: ${said(r)}.`)
    }, { dep: 'STF_31' })
  add('LOG_16', 'Đăng nhập', 'Not success', 'Function', 'Nhập sai mật khẩu 5 lần liên tiếp trong 15 phút, đến lần thứ 6 nhập đúng (cùng máy).',
    ['Nhập sai mật khẩu 5 lần cho cùng một tài khoản', 'Lần thứ 6 nhập đúng mật khẩu', 'Quan sát thông báo'], 'Tài khoản thử mới tạo\nMật khẩu sai: sai123 (5 lần)\nLần 6: savoris123', 'Tạm khóa đăng nhập và báo thời gian được thử lại.',
    async () => {
      const s = await newStaff()
      for (let i = 0; i < 5; i++) await api(anon(), 'POST', '/auth/login', { username: s.username, password: 'sai123' })
      const r = await api(anon(), 'POST', '/auth/login', { username: s.username, password: PW })
      return verdict(r.status === 429, `Bị tạm khóa (429: ${msg(r)}).`, `Không bị khóa: ${said(r)}.`)
    })
  add('LOG_17', 'Đăng nhập', 'Success', 'Function', 'Nhập sai mật khẩu 4 lần, đến lần thứ 5 nhập đúng.',
    ['Nhập sai mật khẩu 4 lần', 'Lần thứ 5 nhập đúng mật khẩu', 'Thử nhập sai thêm 4 lần nữa rồi nhập đúng để xem bộ đếm đã được xóa chưa'], 'Tài khoản thử mới tạo\nMật khẩu sai: sai123 (4 lần)', 'Đăng nhập thành công và bộ đếm số lần sai được xóa.',
    async () => {
      const s = await newStaff()
      for (let i = 0; i < 4; i++) await api(anon(), 'POST', '/auth/login', { username: s.username, password: 'sai123' })
      const r = await api(anon(), 'POST', '/auth/login', { username: s.username, password: PW })
      for (let i = 0; i < 4; i++) await api(anon(), 'POST', '/auth/login', { username: s.username, password: 'sai123' })
      const r2 = await api(anon(), 'POST', '/auth/login', { username: s.username, password: PW })
      return verdict(r.status === 200 && r2.status === 200, 'Lần thứ 5 đăng nhập thành công. Sai thêm 4 lần rồi nhập đúng vẫn vào được, chứng tỏ bộ đếm đã về 0.', `Lần 5: ${r.status}, lần kiểm tra lại: ${r2.status}.`)
    })
  add('LOG_18', 'Đăng nhập', 'Success', 'GUI', 'Gõ mật khẩu vào ô mật khẩu và xem cách hiển thị.',
    ['Mở trang đăng nhập', 'Gõ mật khẩu vào ô Mật khẩu', 'Nhìn nội dung ô'], 'Mật khẩu: savoris123', 'Mật khẩu bị che bằng ký tự ẩn.',
    async () => {
      const p = await page(); await p.goto(WEB + '/nha-hang/dang-nhap')
      const pw = p.locator('input[autocomplete="current-password"]'); await pw.fill(PW)
      const type = await pw.getAttribute('type'); await p.context().close()
      return verdict(type === 'password', 'Ô mật khẩu có kiểu password, các ký tự hiện thành dấu chấm.', `Ô mật khẩu đang ở kiểu "${type}", nhìn thấy được chữ.`)
    })
  add('LOG_19', 'Đăng nhập', 'Success', 'GUI', 'Nhấn biểu tượng con mắt để hiện mật khẩu, nhấn lần nữa để ẩn.',
    ['Gõ mật khẩu', 'Nhấn biểu tượng mắt', 'Nhấn lại biểu tượng mắt'], 'Mật khẩu: savoris123', 'Lần 1 hiện mật khẩu, lần 2 che lại.',
    async () => {
      const p = await page(); await p.goto(WEB + '/nha-hang/dang-nhap')
      const pw = p.locator('input[autocomplete="current-password"]'); await pw.fill(PW)
      await p.locator('.al-pw-eye').click(); const t1 = await pw.getAttribute('type')
      await p.locator('.al-pw-eye').click(); const t2 = await pw.getAttribute('type'); await p.context().close()
      return verdict(t1 === 'text' && t2 === 'password', 'Nhấn lần 1 thấy rõ mật khẩu, nhấn lần 2 mật khẩu bị che lại.', `Sau 2 lần nhấn, kiểu ô là ${t1} rồi ${t2}.`)
    })
  add('LOG_20', 'Đăng nhập', 'Success', 'GUI', 'Nhập đúng tài khoản, mật khẩu rồi nhấn phím Enter thay vì bấm nút.',
    ['Nhập tên đăng nhập và mật khẩu', 'Nhấn Enter trong ô mật khẩu'], 'Tên đăng nhập: manager.cn01\nMật khẩu: savoris123', 'Form được gửi và vào hệ thống.',
    async () => {
      const p = await page(); await p.goto(WEB + '/nha-hang/dang-nhap')
      await p.locator('input[autocomplete="username"]').fill('manager.cn01')
      await p.locator('input[autocomplete="current-password"]').fill(PW)
      await p.locator('input[autocomplete="current-password"]').press('Enter')
      await p.waitForURL((u) => !u.pathname.endsWith('/dang-nhap')).catch(() => {})
      const url = new URL(p.url()).pathname; await p.context().close()
      return verdict(!url.endsWith('/dang-nhap'), `Nhấn Enter là đăng nhập luôn, chuyển tới ${url}.`, 'Nhấn Enter không gửi form.')
    })
  add('LOG_21', 'Đăng nhập', 'Success', 'GUI', 'Nhấn "Quên mật khẩu?" trên màn hình đăng nhập.',
    ['Mở trang đăng nhập', 'Nhấn "Quên mật khẩu?"'], '', 'Hiện hướng dẫn liên hệ quản lý để được đặt lại mật khẩu.',
    async () => {
      const p = await page(); await p.goto(WEB + '/nha-hang/dang-nhap')
      const before = await p.locator('body').innerText()
      await p.locator('.al-forgot').click(); await p.waitForTimeout(300)
      const after = await p.locator('body').innerText(); await p.context().close()
      const extra = after.split('\n').filter(l => !before.includes(l)).join(' ').trim()
      return verdict(/quản lý|liên hệ|đặt lại/i.test(extra), `Hiện dòng hướng dẫn: "${extra.slice(0, 140)}".`, `Không thấy hướng dẫn mới. Nội dung thêm: "${extra.slice(0, 100)}"`)
    })
  add('LOG_22', 'Đăng nhập', 'Success', 'GUI', 'Bấm nút Đăng nhập liên tục nhiều lần khi yêu cầu đang được xử lý.',
    ['Nhập đúng tài khoản', 'Bấm nút Đăng nhập 3 lần thật nhanh', 'Đếm số yêu cầu đăng nhập đã gửi'], 'Tên đăng nhập: staff2.cn01', 'Nút bị khóa trong lúc chờ, chỉ có một yêu cầu được gửi đi.',
    async () => {
      const p = await page(); let n = 0
      await p.route('**/api/v1/auth/login', async (route) => { n++; await new Promise(r => setTimeout(r, 800)); await route.continue() })
      await p.goto(WEB + '/nha-hang/dang-nhap')
      await p.locator('input[autocomplete="username"]').fill('staff2.cn01')
      await p.locator('input[autocomplete="current-password"]').fill(PW)
      const btn = p.locator('button.al-submit')
      await btn.click(); const dis = await btn.isDisabled(); await btn.click({ force: true }).catch(() => {}); await btn.click({ force: true }).catch(() => {})
      await p.waitForTimeout(1500); await p.context().close()
      return verdict(n === 1, `Sau lần bấm đầu nút chuyển trạng thái khóa (disabled=${dis}); chỉ có 1 yêu cầu đăng nhập được gửi.`, `Có ${n} yêu cầu đăng nhập được gửi.`)
    })
  add('LOG_23', 'Đăng xuất', 'Success', 'GUI', 'Đang đăng nhập thì nhấn Đăng xuất.',
    ['Đăng nhập bằng staff1.cn02', 'Nhấn nút Đăng xuất', 'Quan sát trang và gọi thử /auth/me bằng phiên cũ'], 'Tài khoản: staff1.cn02', 'Phiên trên trình duyệt bị xóa, quay về trang đăng nhập.',
    async () => {
      const p = await page(); await staffLogin(p, 'staff1.cn02')
      const btn = p.getByRole('button', { name: /đăng xuất/i }).first()
      if (!(await btn.count())) { const t = await p.locator('body').innerText(); await p.context().close(); return { pass: false, actual: 'Không tìm thấy nút Đăng xuất trên màn hình. ' + t.slice(0, 60) } }
      await btn.click(); await p.waitForURL(/dang-nhap/, { timeout: 8000 }).catch(() => {})
      const url = new URL(p.url()).pathname
      const me = (await p.request.get(WEB + '/api/v1/auth/me')).status(); await p.context().close()
      return verdict(/dang-nhap/.test(url) && me === 401, `Về trang ${url}; gọi /auth/me bằng trình duyệt đó trả 401, phiên đã bị xóa.`, `Sau đăng xuất ở trang ${url}, /auth/me trả ${me}.`)
    })
  add('LOG_24', 'Đăng xuất', 'Not success', 'GUI', 'Sau khi đăng xuất, bấm nút Back của trình duyệt để quay lại trang nội bộ.',
    ['Đăng nhập, vào màn hình sơ đồ bàn', 'Đăng xuất', 'Bấm Back trên trình duyệt', 'Gõ lại địa chỉ trang nội bộ vừa dùng'], 'Tài khoản: staff1.cn02', 'Bắt đăng nhập lại, không thao tác được trang nội bộ.',
    async () => {
      const p = await page(); await staffLogin(p, 'staff1.cn02')
      const inside = p.url()
      await p.getByRole('button', { name: /đăng xuất/i }).first().click(); await p.waitForURL(/dang-nhap/, { timeout: 8000 }).catch(() => {})
      await p.goBack().catch(() => {}); await p.waitForTimeout(800)
      const back = p.url()
      await p.goto(inside); await p.waitForTimeout(1000)
      const url = new URL(p.url()).pathname
      const me = (await p.request.get(WEB + '/api/v1/auth/me')).status(); await p.context().close()
      return verdict(/dang-nhap/.test(url) || me === 401, `Bấm Back không vào lại được trang nội bộ (${back.startsWith('about') ? 'trình duyệt không còn trang trước' : back}); gõ lại ${new URL(inside).pathname} thì bị chuyển tới ${url}, gọi dữ liệu trả 401.`, `Back vào lại ${url} và vẫn lấy được dữ liệu (me=${me}).`)
    })
  add('LOG_25', 'Đăng xuất', 'Not success', 'Function', 'Dùng lại refresh token của phiên đã đăng xuất để xin phiên mới.',
    ['Đăng nhập, lưu lại refresh token', 'Đăng xuất', 'Gửi yêu cầu làm mới phiên bằng refresh token đã lưu'], 'Tài khoản: staff2.cn02', 'Từ chối làm mới phiên.',
    async () => {
      const s = await login('staff2.cn02', PW, true); const saved = s.cookies.savoris_refresh
      await api(s, 'POST', '/auth/logout')
      const t = new Session('x'); t.cookies.savoris_refresh = saved
      const r = await api(t, 'POST', '/auth/refresh')
      return verdict(r.status === 401, `Từ chối làm mới phiên (401${msg(r) ? ': ' + msg(r) : ''}).`, `Vẫn cấp phiên mới: ${said(r)}.`)
    })

  // Đổi mật khẩu
  add('PWD_01', 'Đổi mật khẩu', 'Success', 'Function', 'Nhập đúng mật khẩu hiện tại và mật khẩu mới dài từ 5 ký tự.',
    ['Đăng nhập', 'Mở Đổi mật khẩu', 'Nhập mật khẩu hiện tại và mật khẩu mới', 'Lưu', 'Thử làm mới phiên cũ'], 'Mật khẩu hiện tại: savoris123\nMật khẩu mới: Moi12345', 'Lưu mật khẩu mới, các phiên làm mới cũ bị thu hồi.',
    async () => {
      st.pwd = await newStaff(); const s = await login(st.pwd.username, PW, true)
      const r = await api(s, 'PUT', '/auth/me/password', { currentPassword: PW, newPassword: 'Moi12345' })
      const ref = await api(s, 'POST', '/auth/refresh')
      return verdict(r.status === 204 && ref.status === 401, 'Đổi mật khẩu thành công (204). Refresh token của phiên cũ bị từ chối (401).', `Đổi mật khẩu: ${r.status}, làm mới phiên cũ: ${ref.status}.`)
    })
  add('PWD_02', 'Đổi mật khẩu', 'Success', 'Function', 'Đăng nhập bằng mật khẩu mới vừa đổi.',
    ['Đăng xuất', 'Đăng nhập bằng mật khẩu mới'], 'Mật khẩu: Moi12345', 'Đăng nhập thành công.',
    async () => { const r = await api(anon(), 'POST', '/auth/login', { username: st.pwd.username, password: 'Moi12345' }); return verdict(r.status === 200, 'Đăng nhập thành công bằng mật khẩu mới.', said(r)) }, { dep: 'PWD_01' })
  add('PWD_03', 'Đổi mật khẩu', 'Not success', 'Function', 'Đăng nhập bằng mật khẩu cũ sau khi đã đổi.',
    ['Đăng nhập bằng mật khẩu cũ'], 'Mật khẩu: savoris123 (mật khẩu cũ)', 'Báo sai thông tin đăng nhập.',
    async () => { const r = await api(anon(), 'POST', '/auth/login', { username: st.pwd.username, password: PW }); return verdict(r.status === 401, `Báo sai thông tin đăng nhập (401: ${msg(r)}).`, said(r)) }, { dep: 'PWD_01' })
  const pwdBad = (id, desc, body, data, expected, field) => add(id, 'Đổi mật khẩu', 'Not success', 'Function', desc,
    ['Đăng nhập', 'Mở Đổi mật khẩu', 'Nhập dữ liệu như Test Data', 'Lưu'], data, expected,
    async () => {
      const s = await login(st.pwd.username, 'Moi12345', true)
      const r = await api(s, 'PUT', '/auth/me/password', body)
      if (field) return invalid(r, field, 'Mật khẩu không đổi.')
      const still = await api(anon(), 'POST', '/auth/login', { username: st.pwd.username, password: 'Moi12345' })
      return verdict(r.status >= 400 && r.status < 500 && still.status === 200, `Báo mật khẩu hiện tại không đúng (${r.status}: ${msg(r)}); mật khẩu cũ vẫn dùng được.`, `Kết quả: ${said(r)}.`)
    }, { dep: 'PWD_01' })
  pwdBad('PWD_04', 'Nhập sai mật khẩu hiện tại.', { currentPassword: 'sai999', newPassword: 'Khac12345' }, 'Mật khẩu hiện tại: sai999\nMật khẩu mới: Khac12345', 'Báo mật khẩu hiện tại không đúng, không đổi mật khẩu.')
  pwdBad('PWD_05', 'Để trống mật khẩu hiện tại.', { currentPassword: '', newPassword: 'Khac12345' }, 'Mật khẩu hiện tại: (trống)', 'Yêu cầu nhập mật khẩu hiện tại.', 'currentPassword')
  pwdBad('PWD_06', 'Để trống mật khẩu mới.', { currentPassword: 'Moi12345', newPassword: '' }, 'Mật khẩu mới: (trống)', 'Yêu cầu nhập mật khẩu mới.', 'newPassword')
  pwdBad('PWD_07', 'Nhập mật khẩu mới chỉ có 4 ký tự.', { currentPassword: 'Moi12345', newPassword: 'abcd' }, 'Mật khẩu mới: abcd', 'Báo mật khẩu mới phải có ít nhất 5 ký tự.', 'newPassword')

  // Phiên đăng nhập
  add('LOG_26', 'Phiên đăng nhập', 'Success', 'Function', 'Xem thông tin của tài khoản đang đăng nhập.',
    ['Đăng nhập bằng manager.cn01', 'Mở thông tin tài khoản'], 'Tài khoản: manager.cn01', 'Hiện đúng tên, vai trò và chi nhánh của tài khoản.',
    async () => {
      const s = await login('manager.cn01'); const r = await api(s, 'GET', '/auth/me'); const b = r.body ?? {}
      return verdict(r.status === 200 && b.username === 'manager.cn01' && b.role === 'MANAGER' && b.branchId === 1, `Trả về: ${b.fullName}, vai trò ${b.role}, chi nhánh ${b.branchId} – khớp với tài khoản.`, `Thông tin trả về không khớp: ${JSON.stringify(b).slice(0, 150)}`)
    })
  add('LOG_27', 'Phiên đăng nhập', 'Not success', 'GUI', 'Gõ thẳng địa chỉ trang nội bộ khi chưa đăng nhập.',
    ['Mở trình duyệt mới (chưa đăng nhập)', 'Gõ địa chỉ /nha-hang/ban-hang'], 'URL: /nha-hang/ban-hang', 'Chuyển về trang đăng nhập.',
    async () => {
      const p = await page(); await p.goto(WEB + '/nha-hang/ban-hang'); await p.waitForTimeout(800)
      const url = new URL(p.url()).pathname; await p.context().close()
      return verdict(/dang-nhap/.test(url), `Bị chuyển về ${url}.`, `Vẫn ở ${url}.`)
    })
  add('LOG_28', 'Phiên đăng nhập', 'Success', 'GUI', 'Tải lại trang (F5) khi phiên đăng nhập còn hiệu lực.',
    ['Đăng nhập bằng chef.cn01', 'Nhấn F5'], 'Tài khoản: chef.cn01', 'Vẫn giữ phiên và quyền của người đang đăng nhập.',
    async () => {
      const p = await page(); await staffLogin(p, 'chef.cn01'); const u1 = new URL(p.url()).pathname
      await p.reload(); await p.waitForTimeout(1000); const u2 = new URL(p.url()).pathname; await p.context().close()
      return verdict(u1 === u2 && !/dang-nhap/.test(u2), `Sau khi tải lại vẫn ở ${u2}, không bị đăng xuất.`, `Trước ${u1}, sau ${u2}.`)
    })
  add('LOG_29', 'Phiên đăng nhập', 'Success', 'Function', 'Tiếp tục sử dụng khi access token đã hết hạn nhưng refresh token còn hạn.',
    ['Đăng nhập', 'Xóa access token (giả lập hết hạn)', 'Gọi lại dữ liệu → hệ thống làm mới phiên', 'Gọi /auth/me'], 'Tài khoản: staff1.cn03', 'Phiên được làm mới, người dùng tiếp tục thao tác.',
    async () => {
      const s = await login('staff1.cn03', PW, true); delete s.cookies.savoris_access
      const before = await api(s, 'GET', '/auth/me'); const ref = await api(s, 'POST', '/auth/refresh'); const after = await api(s, 'GET', '/auth/me')
      return verdict(before.status === 401 && ref.status === 200 && after.status === 200, 'Không có access token thì bị 401; gọi làm mới phiên được cấp token mới (200) và tiếp tục xem được thông tin (200).', `me trước: ${before.status}, refresh: ${ref.status}, me sau: ${after.status}.`)
    })
  add('LOG_30', 'Phiên đăng nhập', 'Not success', 'Function', 'Làm mới phiên bằng refresh token không hợp lệ.',
    ['Gửi yêu cầu làm mới phiên với refresh token bịa ra'], 'Refresh token: abc.khong.hop.le', 'Không cấp phiên, yêu cầu đăng nhập lại.',
    async () => { const t = new Session('x'); t.cookies.savoris_refresh = 'abc.khong.hop.le'; const r = await api(t, 'POST', '/auth/refresh'); return verdict(r.status === 401, `Từ chối (401${msg(r) ? ': ' + msg(r) : ''}).`, said(r)) })
  add('LOG_31', 'Phiên đăng nhập', 'Not success', 'Function', 'Truy cập dữ liệu bằng access token đã bị sửa nội dung.',
    ['Đăng nhập lấy access token', 'Sửa vài ký tự trong phần nội dung token', 'Gọi /staff bằng token đã sửa'], 'Token của admin bị đổi 1 ký tự', 'Từ chối truy cập, không trả dữ liệu.',
    async () => {
      const s = await login('admin', PW, true); const tok = s.cookies.savoris_access; const parts = tok.split('.')
      parts[1] = parts[1].slice(0, -2) + (parts[1].slice(-2) === 'AA' ? 'BB' : 'AA')
      const t = new Session('x'); t.cookies.savoris_access = parts.join('.')
      const r = await api(t, 'GET', '/staff')
      return verdict(r.status === 401, 'Bị từ chối (401), không có dữ liệu nhân viên nào trả về.', `Token sửa vẫn dùng được: ${said(r)}.`)
    })
  cases.push(...list)
}

// =====================================================================
// 2. Quản lý chi nhánh
// =====================================================================
{
  const { list, add } = suite('2. Quản lý chi nhánh', MEMBER)
  const goodBranch = (code) => ({ code, name: 'Chi nhánh QA ' + code, address: '12 Phố Huế', city: 'Hà Nội', phone: '024 3999 8888', email: code.toLowerCase() + '@qa.local', latitude: 21.01, longitude: 105.85 })
  add('BR_01', 'Xem chi nhánh', 'Success', 'Function', 'Xem thông tin chi tiết của chi nhánh CN01.',
    ['Đăng nhập admin', 'Vào Chi nhánh, chọn CN01'], 'Chi nhánh: CN01 (id 1)', 'Trả đúng thông tin của chi nhánh đã chọn.',
    async () => { const r = await api(await login('admin'), 'GET', '/branches/1'); return verdict(r.status === 200 && r.body.code === 'CN01', `Trả về CN01 – ${r.body.name}, địa chỉ ${r.body.address ?? '(trống)'}.`, said(r)) })
  add('BR_02', 'Danh sách chi nhánh', 'Success', 'Function', 'Xem danh sách chi nhánh khi có một chi nhánh đã ngừng hoạt động.',
    ['Tạo một chi nhánh thử rồi cho ngừng hoạt động', 'Mở danh sách chi nhánh'], 'Chi nhánh thử ngừng hoạt động', 'Danh sách chỉ có các chi nhánh đang hoạt động.',
    async () => {
      const a = await login('admin'); const c = 'QA' + uid(); const b = await api(a, 'POST', '/branches', goodBranch(c)); await api(a, 'DELETE', `/branches/${b.body.id}`)
      const r = await api(a, 'GET', '/branches'); const has = r.body.some(x => x.code === c)
      return verdict(r.status === 200 && !has && r.body.every(x => x.status === 'ACTIVE'), `Danh sách có ${r.body.length} chi nhánh, đều đang hoạt động; không có ${c}.`, `Chi nhánh ngừng hoạt động vẫn xuất hiện: ${has}.`)
    })
  add('BR_03', 'Tìm kiếm chi nhánh', 'Success', 'Function', 'Tìm chi nhánh bằng một phần tên, gõ chữ thường.',
    ['Vào Chi nhánh', 'Gõ "hoàn" vào ô tìm kiếm'], 'Từ khóa: hoàn', 'Kết quả khớp từ khóa, không phân biệt hoa thường.',
    async () => { const r = await api(await login('admin'), 'GET', '/branches/search?q=' + encodeURIComponent('hoàn')); const names = (r.body ?? []).map(b => b.name); return verdict(r.status === 200 && names.some(n => /Hoàn Kiếm/.test(n)), `Tìm thấy: ${names.join(', ')}.`, `Không tìm thấy: ${said(r)}`) })
  add('BR_04', 'Thêm chi nhánh', 'Success', 'Function', 'Thêm chi nhánh mới với mã, tên, địa chỉ và thành phố hợp lệ.',
    ['Đăng nhập admin', 'Nhấn Thêm chi nhánh', 'Nhập thông tin', 'Lưu'], 'Mã: QA + chuỗi ngẫu nhiên\nTên: Chi nhánh QA\nĐịa chỉ: 12 Phố Huế\nThành phố: Hà Nội', 'Tạo chi nhánh mới với đúng thông tin đã nhập.',
    async () => {
      const c = 'QA' + uid(); const r = await api(await login('admin'), 'POST', '/branches', goodBranch(c)); st.branch = r.body
      return verdict((r.status === 200 || r.status === 201) && r.body.code === c && r.body.status === 'ACTIVE', `Tạo thành công chi nhánh ${c} (id ${r.body?.id}), trạng thái đang hoạt động.`, said(r))
    })
  add('BR_05', 'Thêm chi nhánh', 'Not success', 'Function', 'Quản lý chi nhánh (không phải chủ chuỗi) thử thêm chi nhánh mới.',
    ['Đăng nhập manager.cn01', 'Gửi yêu cầu thêm chi nhánh'], 'Tài khoản: manager.cn01', 'Từ chối truy cập, không tạo chi nhánh.',
    async () => deny(await api(await login('manager.cn01'), 'POST', '/branches', goodBranch('QA' + uid())), 'Không có chi nhánh nào được tạo.'))
  add('BR_06', 'Thêm chi nhánh', 'Not success', 'Function', 'Thêm chi nhánh khi chưa đăng nhập.',
    ['Không đăng nhập', 'Gửi yêu cầu thêm chi nhánh'], '', 'Yêu cầu đăng nhập, không thay đổi dữ liệu.',
    async () => needLogin(await api(anon(), 'POST', '/branches', goodBranch('QA' + uid()))))
  const brBad = (id, sub, desc, patch, data, expected, field, method = 'POST') => add(id, sub, 'Not success', 'Function', desc,
    ['Đăng nhập admin', method === 'POST' ? 'Mở form Thêm chi nhánh' : 'Mở form Sửa chi nhánh', 'Nhập dữ liệu như Test Data', 'Lưu'], data, expected,
    async () => {
      const a = await login('admin'); const body = { ...goodBranch('QA' + uid()), ...patch }
      const r = method === 'POST' ? await api(a, 'POST', '/branches', body) : await api(a, 'PUT', `/branches/${st.branch.id}`, body)
      return invalid(r, field, method === 'POST' ? 'Không tạo chi nhánh.' : 'Thông tin chi nhánh không đổi.')
    }, method === 'PUT' ? { dep: 'BR_04' } : {})
  brBad('BR_07', 'Thêm chi nhánh', 'Nhập mã chi nhánh sai định dạng (có chữ thường và dấu cách).', { code: 'qa 10' }, 'Mã: qa 10', 'Báo mã chi nhánh không hợp lệ, không lưu.', 'code')
  brBad('BR_08', 'Thêm chi nhánh', 'Nhập số điện thoại có chữ cái.', { phone: '09abc123' }, 'Điện thoại: 09abc123', 'Báo số điện thoại không hợp lệ, không lưu.', 'phone')
  brBad('BR_09', 'Thêm chi nhánh', 'Nhập vĩ độ -91 (nhỏ hơn giới hạn).', { latitude: -91 }, 'Vĩ độ: -91', 'Báo vĩ độ phải nằm trong khoảng -90 đến 90.', 'latitude')
  brBad('BR_10', 'Thêm chi nhánh', 'Nhập vĩ độ 91 (lớn hơn giới hạn).', { latitude: 91 }, 'Vĩ độ: 91', 'Báo vĩ độ không được vượt 90.', 'latitude')
  brBad('BR_11', 'Thêm chi nhánh', 'Nhập kinh độ -181.', { longitude: -181 }, 'Kinh độ: -181', 'Báo kinh độ phải từ -180.', 'longitude')
  add('BR_12', 'Thêm chi nhánh', 'Not success', 'Function', 'Thêm chi nhánh với mã đã có (CN01).',
    ['Mở form Thêm chi nhánh', 'Nhập mã CN01', 'Lưu'], 'Mã: CN01', 'Báo trùng mã, không tạo thêm chi nhánh.',
    async () => {
      const a = await login('admin'); const n0 = sql("select count(*) from branches where code='CN01'")
      const r = await api(a, 'POST', '/branches', goodBranch('CN01')); const n1 = sql("select count(*) from branches where code='CN01'")
      return verdict(r.status === 409 || (r.status === 400 && n1 === n0), `Báo trùng mã (${r.status}: ${msg(r)}); vẫn chỉ có ${n1} chi nhánh mã CN01.`, said(r))
    })
  add('BR_13', 'Sửa chi nhánh', 'Success', 'Function', 'Sửa tên, địa chỉ và sức chứa bếp của chi nhánh thử.',
    ['Mở chi nhánh thử', 'Sửa tên, địa chỉ, sức chứa bếp = 60', 'Lưu'], 'Tên mới: Chi nhánh QA (đã sửa)\nĐịa chỉ: 99 Tràng Tiền\nSức chứa bếp: 60', 'Lưu thông tin mới, mã chi nhánh giữ nguyên.',
    async () => {
      const a = await login('admin'); const b = st.branch
      const r = await api(a, 'PUT', `/branches/${b.id}`, { name: b.name + ' (đã sửa)', address: '99 Tràng Tiền', city: 'Hà Nội', kitchenCapacity: 60 })
      const g = await api(a, 'GET', `/branches/${b.id}`)
      return verdict(r.status === 200 && g.body.address === '99 Tràng Tiền' && g.body.code === b.code && g.body.kitchenCapacity === 60, `Đã lưu: tên "${g.body.name}", địa chỉ ${g.body.address}, sức chứa bếp ${g.body.kitchenCapacity}; mã vẫn là ${g.body.code}.`, `Sau khi sửa: ${JSON.stringify(g.body).slice(0, 160)}`)
    }, { dep: 'BR_04' })
  add('BR_14', 'Sửa chi nhánh', 'Not success', 'Function', 'Nhân viên phục vụ thử sửa thông tin chi nhánh.',
    ['Đăng nhập staff1.cn01', 'Gửi yêu cầu sửa chi nhánh CN01'], 'Tài khoản: staff1.cn01', 'Từ chối truy cập, dữ liệu không đổi.',
    async () => deny(await api(await login('staff1.cn01'), 'PUT', '/branches/1', { name: 'Bị sửa', address: 'x', city: 'x' })))
  brBad('BR_15', 'Sửa chi nhánh', 'Sửa số điện thoại thành chuỗi có chữ cái.', { phone: '09abc123' }, 'Điện thoại: 09abc123', 'Báo số điện thoại không hợp lệ, không lưu.', 'phone', 'PUT')
  brBad('BR_18', 'Sửa chi nhánh', 'Sửa kinh độ thành -181.', { longitude: -181 }, 'Kinh độ: -181', 'Báo kinh độ phải từ -180.', 'longitude', 'PUT')
  brBad('BR_19', 'Sửa chi nhánh', 'Sửa kinh độ thành 181.', { longitude: 181 }, 'Kinh độ: 181', 'Báo kinh độ không được vượt 180.', 'longitude', 'PUT')
  add('BR_20', 'Sửa chi nhánh', 'Not success', 'Function', 'Quản lý CN01 sửa thông tin của chi nhánh CN02.',
    ['Đăng nhập manager.cn01', 'Gửi yêu cầu sửa CN02'], 'Tài khoản: manager.cn01\nChi nhánh: CN02', 'Từ chối, thông tin CN02 không đổi.',
    async () => { const before = sql('select name from branches where id=2'); const r = await api(await login('manager.cn01'), 'PUT', '/branches/2', { name: 'Bị sửa', address: 'x', city: 'x' }); const after = sql('select name from branches where id=2'); return { ...deny(r), pass: r.status === 403 && before === after } })
  add('BR_21', 'Xóa chi nhánh', 'Success', 'Function', 'Xóa một chi nhánh đang hoạt động đã có đơn hàng.',
    ['Tạo đơn mang về ở chi nhánh thử', 'Xóa chi nhánh', 'Xem lại đơn hàng cũ'], 'Chi nhánh thử ở BR_04 có 1 đơn', 'Chi nhánh chuyển ngừng hoạt động, lịch sử đơn vẫn còn.',
    async () => {
      const a = await login('admin'); const id = st.branch.id
      sql(`insert into orders(branch_id, code, type, status, subtotal, discount_amount, vat_amount, total_amount, delivery_fee, points_used, opened_at, updated_at) values (${id}, 'QA-BR21', 'TAKEAWAY', 'COMPLETED', 50000, 0, 0, 50000, 0, 0, now(), now())`)
      const r = await api(a, 'DELETE', `/branches/${id}`)
      const status = sql(`select status from branches where id=${id}`); const n = sql(`select count(*) from orders where branch_id=${id}`)
      return verdict(r.status < 300 && status === 'INACTIVE' && n === '1', `Xóa thành công (${r.status}); chi nhánh chuyển INACTIVE, đơn hàng cũ vẫn còn ${n} đơn.`, `Kết quả: ${said(r)}, trạng thái ${status}, số đơn ${n}.`)
    }, { dep: 'BR_04' })
  add('BR_22', 'Xóa chi nhánh', 'Not success', 'Function', 'Nhân viên phục vụ thử xóa chi nhánh.',
    ['Đăng nhập staff1.cn01', 'Gửi yêu cầu xóa CN04'], 'Tài khoản: staff1.cn01', 'Từ chối truy cập, chi nhánh vẫn hoạt động.',
    async () => { const r = await api(await login('staff1.cn01'), 'DELETE', '/branches/4'); return { ...deny(r, 'CN04 vẫn đang hoạt động.'), pass: r.status === 403 && sql('select status from branches where id=4') === 'ACTIVE' } })
  cases.push(...list)
}

// =====================================================================
// 3. Quản lý nhân viên
// =====================================================================
{
  const { list, add } = suite('3. Quản lý nhân viên', MEMBER)
  const person = (extra = {}) => { const u = 'qa.nv' + uid().toLowerCase(); return { code: u.toUpperCase().replace('.', '_'), fullName: 'Nguyễn Văn Thử', username: u, email: u + '@qa.local', phone: '0912345678', password: PW, role: 'STAFF', branchId: 1, hourlyRate: 28000, ...extra } }
  add('STF_01', 'Xem nhân viên', 'Success', 'Function', 'Quản lý CN01 xem hồ sơ một nhân viên trong chi nhánh.',
    ['Đăng nhập manager.cn01', 'Mở hồ sơ staff1.cn01'], 'Nhân viên: staff1.cn01 (id 3)', 'Trả đúng hồ sơ, không có mật khẩu trong dữ liệu.',
    async () => { const r = await api(await login('manager.cn01'), 'GET', '/staff/3'); const txt = JSON.stringify(r.body); return verdict(r.status === 200 && r.body.username === 'staff1.cn01' && !/password|hash/i.test(txt), `Trả hồ sơ ${r.body.fullName} (${r.body.role}); dữ liệu không chứa mật khẩu.`, said(r)) })
  add('STF_02', 'Xem nhân viên', 'Not success', 'Function', 'Nhân viên phục vụ mở hồ sơ của đồng nghiệp.',
    ['Đăng nhập staff1.cn01', 'Mở hồ sơ staff2.cn01'], 'Tài khoản: staff1.cn01\nHồ sơ: staff2.cn01 (id 4)', 'Từ chối, không lộ thông tin cá nhân và lương.',
    async () => deny(await api(await login('staff1.cn01'), 'GET', '/staff/4'), 'Không thấy thông tin của đồng nghiệp.'))
  add('STF_03', 'Xem nhân viên chi nhánh', 'Success', 'Function', 'Quản lý xem danh sách nhân viên của chi nhánh mình.',
    ['Đăng nhập manager.cn01', 'Mở danh sách nhân viên CN01'], 'Chi nhánh: CN01', 'Chỉ hiện nhân viên còn làm việc tại CN01.',
    async () => { const r = await api(await login('manager.cn01'), 'GET', '/staff/branch/1'); const ok = r.status === 200 && r.body.length > 0 && r.body.every(s => s.branchId === 1 && s.status !== 'RESIGNED'); return verdict(ok, `Danh sách có ${r.body.length} người, tất cả thuộc CN01 và đang làm việc.`, `Có người không thuộc CN01 hoặc đã nghỉ: ${JSON.stringify(r.body?.map?.(s => [s.username, s.branchId, s.status]))}`) })
  add('STF_04', 'Xem nhân viên chi nhánh', 'Not success', 'Function', 'Nhân viên phục vụ thử xem danh sách nhân viên chi nhánh.',
    ['Đăng nhập staff1.cn01', 'Mở danh sách nhân viên CN01'], 'Tài khoản: staff1.cn01', 'Từ chối truy cập.',
    async () => deny(await api(await login('staff1.cn01'), 'GET', '/staff/branch/1')))
  add('STF_05', 'Tìm kiếm nhân viên', 'Success', 'Function', 'Chủ chuỗi tìm nhân viên theo tên, gõ chữ thường.',
    ['Đăng nhập admin', 'Gõ "đầu bếp" vào ô tìm nhân viên'], 'Từ khóa: đầu bếp', 'Trả nhân viên khớp tên, không phân biệt hoa thường.',
    async () => { const r = await api(await login('admin'), 'GET', '/staff/search?q=' + encodeURIComponent('đầu bếp')); const names = (r.body ?? []).map(s => s.fullName); return verdict(r.status === 200 && names.length >= 4 && names.every(n => /đầu bếp/i.test(n)), `Tìm thấy ${names.length} người: ${names.join(', ')}.`, said(r)) })
  add('STF_06', 'Tìm kiếm nhân viên', 'Not success', 'Function', 'Quản lý chi nhánh dùng chức năng tìm nhân viên toàn chuỗi.',
    ['Đăng nhập manager.cn01', 'Tìm nhân viên với từ khóa "nhân viên"'], 'Tài khoản: manager.cn01', 'Từ chối, chức năng này chỉ dành cho chủ chuỗi.',
    async () => deny(await api(await login('manager.cn01'), 'GET', '/staff/search?q=nh')))
  add('STF_07', 'Thêm nhân viên', 'Success', 'Function', 'Quản lý CN01 thêm nhân viên phục vụ mới với đầy đủ thông tin.',
    ['Đăng nhập manager.cn01', 'Nhấn Thêm nhân viên', 'Nhập thông tin', 'Lưu'], 'Họ tên: Nguyễn Văn Thử\nVai trò: STAFF\nChi nhánh: CN01\nLương: 28.000đ/giờ', 'Tạo nhân viên đúng vai trò, chi nhánh và mức lương.',
    async () => { const b = person(); const r = await api(await login('manager.cn01'), 'POST', '/staff', b); st.nv = r.body; return verdict((r.status === 200 || r.status === 201) && r.body.role === 'STAFF' && r.body.branchId === 1 && Number(r.body.hourlyRate) === 28000, `Tạo thành công ${r.body.username}: STAFF, CN01, 28.000đ/giờ.`, said(r)) })
  add('STF_08', 'Thêm nhân viên', 'Not success', 'Function', 'Nhân viên phục vụ thử thêm nhân viên mới.',
    ['Đăng nhập staff1.cn01', 'Gửi yêu cầu thêm nhân viên'], 'Tài khoản: staff1.cn01', 'Từ chối truy cập.',
    async () => deny(await api(await login('staff1.cn01'), 'POST', '/staff', person()), 'Không có tài khoản nào được tạo.'))
  add('STF_09', 'Thêm nhân viên', 'Not success', 'Function', 'Thêm nhân viên khi chưa đăng nhập.', ['Không đăng nhập', 'Gửi yêu cầu thêm nhân viên'], '', 'Yêu cầu đăng nhập.',
    async () => needLogin(await api(anon(), 'POST', '/staff', person())))
  const stfBad = (id, desc, patch, data, expected, field) => add(id, 'Thêm nhân viên', 'Not success', 'Function', desc,
    ['Đăng nhập manager.cn01', 'Mở form Thêm nhân viên', 'Nhập dữ liệu như Test Data', 'Lưu'], data, expected,
    async () => invalid(await api(await login('manager.cn01'), 'POST', '/staff', person(patch)), field, 'Không tạo nhân viên.'))
  stfBad('STF_10', 'Nhập tên đăng nhập chỉ có 2 ký tự.', { username: 'ab' }, 'Tên đăng nhập: ab', 'Báo tên đăng nhập phải có ít nhất 3 ký tự.', 'username')
  stfBad('STF_11', 'Nhập tên đăng nhập dài 101 ký tự.', { username: 'n'.repeat(101) }, 'Tên đăng nhập: 101 ký tự', 'Báo tên đăng nhập không được quá 100 ký tự.', 'username')
  stfBad('STF_12', 'Nhập email không có @.', { email: 'khong-co-at' }, 'Email: khong-co-at', 'Báo email không hợp lệ.', 'email')
  stfBad('STF_13', 'Nhập số điện thoại có chữ.', { phone: '09abc123' }, 'Điện thoại: 09abc123', 'Báo số điện thoại không hợp lệ.', 'phone')
  stfBad('STF_14', 'Nhập mật khẩu chỉ có 4 ký tự.', { password: 'abcd' }, 'Mật khẩu: abcd', 'Báo mật khẩu phải có ít nhất 5 ký tự.', 'password')
  add('STF_15', 'Thêm nhân viên', 'Not success', 'Function', 'Thêm nhân viên với tên đăng nhập đã có người dùng.',
    ['Mở form Thêm nhân viên', 'Nhập tên đăng nhập staff1.cn01', 'Lưu'], 'Tên đăng nhập: staff1.cn01', 'Báo trùng tên đăng nhập, không tạo nhân viên.',
    async () => rejected(await api(await login('manager.cn01'), 'POST', '/staff', person({ username: 'staff1.cn01' })), [409, 400], 'Không có tài khoản mới.'))
  add('STF_16', 'Thêm nhân viên', 'Not success', 'Function', 'Thêm nhân viên với email đã có người dùng.',
    ['Mở form Thêm nhân viên', 'Nhập email admin@savoris.local', 'Lưu'], 'Email: admin@savoris.local', 'Báo trùng email, không tạo nhân viên.',
    async () => rejected(await api(await login('manager.cn01'), 'POST', '/staff', person({ email: 'admin@savoris.local' })), [409, 400], 'Không có tài khoản mới.'))
  add('STF_17', 'Thêm nhân viên', 'Not success', 'Function', 'Quản lý chi nhánh tạo tài khoản ADMIN.',
    ['Đăng nhập manager.cn01', 'Tạo nhân viên với vai trò ADMIN'], 'Vai trò: ADMIN, không chọn chi nhánh', 'Từ chối, không tạo tài khoản chủ chuỗi.',
    async () => { const r = await api(await login('manager.cn01'), 'POST', '/staff', person({ role: 'ADMIN', branchId: null })); return rejected(r, [403, 400], 'Không có tài khoản ADMIN mới.') })
  add('STF_18', 'Thêm nhân viên', 'Not success', 'Function', 'Quản lý CN01 tạo nhân viên cho chi nhánh CN02.',
    ['Đăng nhập manager.cn01', 'Tạo nhân viên, chọn chi nhánh CN02'], 'Chi nhánh: CN02', 'Từ chối, không tạo nhân viên ngoài chi nhánh mình.',
    async () => deny(await api(await login('manager.cn01'), 'POST', '/staff', person({ branchId: 2 })), 'Không có nhân viên mới ở CN02.'))
  const nvBody = (patch = {}) => ({ fullName: 'Nguyễn Văn Thử (sửa)', email: st.nv.email, phone: '0987654321', role: 'STAFF', branchId: 1, hourlyRate: 32000, ...patch })
  add('STF_19', 'Sửa nhân viên', 'Success', 'Function', 'Sửa họ tên, số điện thoại và mức lương của nhân viên trong chi nhánh.',
    ['Mở hồ sơ nhân viên vừa tạo', 'Sửa họ tên, điện thoại, lương 32.000đ/giờ', 'Lưu'], 'Họ tên: Nguyễn Văn Thử (sửa)\nĐiện thoại: 0987654321\nLương: 32.000đ/giờ', 'Lưu tên, liên hệ và lương mới.',
    async () => { const r = await api(await login('manager.cn01'), 'PUT', `/staff/${st.nv.id}`, nvBody()); return verdict(r.status === 200 && r.body.phone === '0987654321' && Number(r.body.hourlyRate) === 32000, `Đã lưu: ${r.body.fullName}, ${r.body.phone}, ${r.body.hourlyRate}đ/giờ.`, said(r)) }, { dep: 'STF_07' })
  add('STF_20', 'Sửa nhân viên', 'Not success', 'Function', 'Nhân viên phục vụ thử sửa hồ sơ đồng nghiệp.', ['Đăng nhập staff1.cn01', 'Gửi yêu cầu sửa nhân viên vừa tạo'], 'Tài khoản: staff1.cn01', 'Từ chối truy cập.',
    async () => deny(await api(await login('staff1.cn01'), 'PUT', `/staff/${st.nv.id}`, nvBody())), { dep: 'STF_07' })
  const nvBad = (id, desc, patch, data, expected, field) => add(id, 'Sửa nhân viên', 'Not success', 'Function', desc,
    ['Mở hồ sơ nhân viên', 'Sửa như Test Data', 'Lưu'], data, expected,
    async () => invalid(await api(await login('manager.cn01'), 'PUT', `/staff/${st.nv.id}`, nvBody(patch)), field, 'Hồ sơ không đổi.'), { dep: 'STF_07' })
  nvBad('STF_21', 'Sửa email thành chuỗi không có @.', { email: 'khong-co-at' }, 'Email: khong-co-at', 'Báo email không hợp lệ.', 'email')
  nvBad('STF_22', 'Sửa số điện thoại thành chuỗi có chữ.', { phone: '09abc123' }, 'Điện thoại: 09abc123', 'Báo số điện thoại không hợp lệ.', 'phone')
  nvBad('STF_23', 'Sửa lương theo giờ thành -1.', { hourlyRate: -1 }, 'Lương: -1', 'Báo lương phải từ 0.', 'hourlyRate')
  nvBad('STF_24', 'Xóa trống họ tên.', { fullName: '' }, 'Họ tên: (trống)', 'Yêu cầu nhập họ tên.', 'fullName')
  add('STF_25', 'Sửa nhân viên', 'Not success', 'Function', 'Quản lý tự đổi vai trò của mình thành ADMIN.',
    ['Đăng nhập manager.cn01', 'Mở hồ sơ của chính mình', 'Đổi vai trò thành ADMIN, bỏ chi nhánh', 'Lưu'], 'Vai trò mới: ADMIN', 'Từ chối, vẫn giữ vai trò quản lý.',
    async () => { const r = await api(await login('manager.cn01'), 'PUT', '/staff/2', { fullName: 'Quản lý CN01', email: 'manager.cn01@savoris.local', phone: '0900000000', role: 'ADMIN', branchId: null, hourlyRate: 0 }); const role = sql('select role from app_user where id=2'); return { ...rejected(r, [403, 400], `Vai trò hiện tại: ${role}.`), pass: [400, 403].includes(r.status) && role === 'MANAGER' } })
  add('STF_26', 'Đặt lại mật khẩu', 'Success', 'Function', 'Quản lý đặt mật khẩu mới cho nhân viên.',
    ['Mở hồ sơ nhân viên', 'Nhấn Đặt lại mật khẩu', 'Nhập mật khẩu mới', 'Nhân viên đăng nhập thử bằng mật khẩu mới và mật khẩu cũ'], 'Mật khẩu mới: Reset123', 'Nhân viên dùng được mật khẩu mới, mật khẩu cũ bị từ chối.',
    async () => {
      const r = await api(await login('manager.cn01'), 'PUT', `/staff/${st.nv.id}/password`, { newPassword: 'Reset123' })
      const n = await api(anon(), 'POST', '/auth/login', { username: st.nv.username, password: 'Reset123' }); const o = await api(anon(), 'POST', '/auth/login', { username: st.nv.username, password: PW })
      return verdict(r.status < 300 && n.status === 200 && o.status === 401, 'Đặt lại thành công; đăng nhập bằng mật khẩu mới được, mật khẩu cũ bị báo sai.', `Đặt lại: ${r.status}, mới: ${n.status}, cũ: ${o.status}.`)
    }, { dep: 'STF_07' })
  add('STF_27', 'Đặt lại mật khẩu', 'Not success', 'Function', 'Nhân viên phục vụ thử đặt lại mật khẩu cho đồng nghiệp.', ['Đăng nhập staff1.cn01', 'Gửi yêu cầu đặt lại mật khẩu cho staff2.cn01'], 'Tài khoản: staff1.cn01', 'Từ chối truy cập.',
    async () => deny(await api(await login('staff1.cn01'), 'PUT', '/staff/4/password', { newPassword: 'Hack12345' }), 'Mật khẩu của staff2.cn01 không đổi.'))
  const rpBad = (id, desc, pw, data, expected) => add(id, 'Đặt lại mật khẩu', 'Not success', 'Function', desc, ['Mở hồ sơ nhân viên', 'Nhấn Đặt lại mật khẩu', 'Nhập như Test Data', 'Lưu'], data, expected,
    async () => invalid(await api(await login('manager.cn01'), 'PUT', `/staff/${st.nv.id}/password`, pw === undefined ? {} : { newPassword: pw }), 'newPassword', 'Mật khẩu không đổi.'), { dep: 'STF_07' })
  rpBad('STF_28', 'Nhập mật khẩu mới chỉ có 4 ký tự.', 'abcd', 'Mật khẩu mới: abcd', 'Báo mật khẩu mới phải có ít nhất 5 ký tự.')
  rpBad('STF_29', 'Không nhập mật khẩu mới.', undefined, 'Mật khẩu mới: (không gửi)', 'Yêu cầu nhập mật khẩu mới.')
  rpBad('STF_30', 'Nhập mật khẩu mới chỉ gồm dấu cách.', '      ', 'Mật khẩu mới: 6 dấu cách', 'Báo mật khẩu mới không được để trống.')
  add('STF_31', 'Cho nhân viên nghỉ việc', 'Success', 'Function', 'Cho một nhân viên đang làm việc nghỉ việc.',
    ['Mở hồ sơ nhân viên', 'Nhấn Cho nghỉ việc', 'Nhân viên đó thử đăng nhập'], 'Nhân viên tạo ở STF_07', 'Tài khoản của nhân viên bị khóa (ngừng hoạt động) và không đăng nhập được nữa.',
    async () => {
      const r = await api(await login('manager.cn01'), 'DELETE', `/staff/${st.nv.id}`); const s = sql(`select status from app_user where id=${st.nv.id}`)
      const l = await api(anon(), 'POST', '/auth/login', { username: st.nv.username, password: 'Reset123' })
      return verdict(r.status < 300 && ['LOCKED','RESIGNED'].includes(s) && l.status >= 400, `Thành công (${r.status}); tài khoản chuyển trạng thái ${s} (khóa); đăng nhập bị từ chối (${l.status}).`, `Kết quả: ${said(r)}, trạng thái ${s}, đăng nhập ${l.status}.`)
    }, { dep: 'STF_26' })
  add('STF_32', 'Cho nhân viên nghỉ việc', 'Not success', 'Function', 'Nhân viên phục vụ thử cho đồng nghiệp nghỉ việc.', ['Đăng nhập staff1.cn01', 'Gửi yêu cầu cho staff2.cn01 nghỉ việc'], 'Tài khoản: staff1.cn01', 'Từ chối truy cập.',
    async () => { const r = await api(await login('staff1.cn01'), 'DELETE', '/staff/4'); return { ...deny(r, 'staff2.cn01 vẫn đang làm việc.'), pass: r.status === 403 && sql('select status from app_user where id=4') === 'ACTIVE' } })
  cases.push(...list)
}

// =====================================================================
// 4. Ca làm & Chấm công
// =====================================================================
{
  const { list, add } = suite('4. Ca làm & Chấm công', MEMBER)
  const today = fmtD(new Date())
  const mkShift = async (start, end, branch = 1) => (await api(await login('manager.cn01'), 'POST', `/branches/${branch}/shifts`, { name: 'Ca thử ' + uid(), startTime: start, endTime: end })).body
  const assign = async (shiftId, staffId, date = today) => (await api(await login('manager.cn01'), 'POST', `/shifts/${shiftId}/assignments`, { staffId, workDate: date })).body

  add('SHF_01', 'Danh sách ca của chi nhánh', 'Success', 'Function', 'Xem danh sách ca làm của CN01.', ['Đăng nhập manager.cn01', 'Mở Ca làm'], 'Chi nhánh: CN01', 'Chỉ hiện ca thuộc CN01.',
    async () => { await mkShift('07:00', '11:00'); const r = await api(await login('manager.cn01'), 'GET', '/branches/1/shifts'); return verdict(r.status === 200 && r.body.length > 0 && r.body.every(s => (s.branchId ?? 1) === 1), `Trả ${r.body.length} ca, đều thuộc CN01.`, said(r)) })
  add('SHF_03', 'Lịch làm việc của chi nhánh', 'Success', 'Function', 'Xem lịch làm việc CN01 trong 7 ngày tới.', ['Mở Lịch làm việc', 'Chọn từ hôm nay đến 7 ngày sau'], `Từ ${today} đến ${fmtD(addDays(7))}`, 'Hiện đúng lịch của CN01 trong khoảng ngày đã chọn.',
    async () => {
      const sh = await mkShift('08:00', '12:00'); await assign(sh.id, 4, fmtD(addDays(1)))
      const r = await api(await login('manager.cn01'), 'GET', `/branches/1/schedule?from=${today}&to=${fmtD(addDays(7))}`)
      const inRange = r.body.every(a => a.workDate >= today && a.workDate <= fmtD(addDays(7)))
      return verdict(r.status === 200 && r.body.length > 0 && inRange, `Trả ${r.body.length} lượt phân ca, tất cả nằm trong khoảng ngày đã chọn.`, said(r))
    })
  add('SHF_05', 'Lịch làm việc của chi nhánh', 'Not success', 'Function', 'Xem lịch làm trong khoảng 63 ngày (vượt giới hạn 62 ngày).', ['Mở Lịch làm việc', 'Chọn khoảng ngày dài 63 ngày'], `Từ ${today} đến ${fmtD(addDays(63))}`, 'Báo khoảng ngày vượt giới hạn cho phép.',
    async () => rejected(await api(await login('manager.cn01'), 'GET', `/branches/1/schedule?from=${today}&to=${fmtD(addDays(63))}`), [400]))
  add('SHF_06', 'Lịch làm việc của tôi', 'Success', 'Function', 'Nhân viên xem lịch làm của chính mình.', ['Đăng nhập staff2.cn01', 'Mở Ca của tôi'], 'Tài khoản: staff2.cn01', 'Chỉ hiện lịch của người đang đăng nhập.',
    async () => { const r = await api(await login('staff2.cn01'), 'GET', `/shifts/me?from=${today}&to=${fmtD(addDays(7))}`); return verdict(r.status === 200 && r.body.length > 0 && r.body.every(a => a.staffId === 4), `Trả ${r.body.length} lượt ca, đều là của staff2.cn01.`, said(r)) }, { dep: 'SHF_03' })
  add('SHF_08', 'Tạo ca', 'Success', 'Function', 'Tạo ca tối 18:00–22:00.', ['Đăng nhập manager.cn01', 'Nhấn Thêm ca', 'Nhập tên và giờ', 'Lưu'], 'Tên: Ca tối\nBắt đầu: 18:00\nKết thúc: 22:00', 'Tạo ca đúng tên và giờ.',
    async () => { const r = await api(await login('manager.cn01'), 'POST', '/branches/1/shifts', { name: 'Ca tối', startTime: '18:00', endTime: '22:00' }); return verdict(r.status < 300 && /^18:00/.test(r.body.startTime) && /^22:00/.test(r.body.endTime), `Tạo ca "${r.body.name}" ${r.body.startTime}–${r.body.endTime}.`, said(r)) })
  add('SHF_09', 'Tạo ca', 'Success', 'Function', 'Tạo ca đêm từ 18:00 đến 02:00 hôm sau.', ['Nhấn Thêm ca', 'Nhập 18:00 – 02:00', 'Lưu'], 'Tên: Ca đêm\nBắt đầu: 18:00\nKết thúc: 02:00', 'Tạo thành công, giờ kết thúc hiểu là ngày hôm sau.',
    async () => { const r = await api(await login('manager.cn01'), 'POST', '/branches/1/shifts', { name: 'Ca đêm', startTime: '18:00', endTime: '02:00' }); st.night = r.body; return verdict(r.status < 300, `Tạo ca đêm ${r.body.startTime}–${r.body.endTime} thành công.`, said(r)) })
  add('SHF_10', 'Tạo ca', 'Not success', 'Function', 'Nhân viên phục vụ thử tạo ca làm.', ['Đăng nhập staff1.cn01', 'Gửi yêu cầu tạo ca'], 'Tài khoản: staff1.cn01', 'Từ chối truy cập.',
    async () => deny(await api(await login('staff1.cn01'), 'POST', '/branches/1/shifts', { name: 'Ca lậu', startTime: '08:00', endTime: '10:00' })))
  const shBad = (id, desc, body, data, expected, field) => add(id, 'Tạo ca', 'Not success', 'Function', desc, ['Nhấn Thêm ca', 'Nhập như Test Data', 'Lưu'], data, expected,
    async () => field ? invalid(await api(await login('manager.cn01'), 'POST', '/branches/1/shifts', body), field, 'Không tạo ca.') : rejected(await api(await login('manager.cn01'), 'POST', '/branches/1/shifts', body), [400], 'Không tạo ca.'))
  shBad('SHF_11', 'Nhập tên ca dài 51 ký tự.', { name: 'C'.repeat(51), startTime: '08:00', endTime: '12:00' }, 'Tên ca: 51 ký tự', 'Báo tên ca không được quá 50 ký tự.', 'name')
  shBad('SHF_12', 'Không nhập tên ca.', { startTime: '08:00', endTime: '12:00' }, 'Tên ca: (trống)', 'Yêu cầu nhập tên ca.', 'name')
  shBad('SHF_13', 'Tên ca chỉ gồm dấu cách.', { name: '    ', startTime: '08:00', endTime: '12:00' }, 'Tên ca: 4 dấu cách', 'Báo tên ca không được để trống.', 'name')
  shBad('SHF_14', 'Không nhập giờ bắt đầu.', { name: 'Ca sáng', endTime: '12:00' }, 'Giờ bắt đầu: (trống)', 'Yêu cầu nhập giờ bắt đầu.', 'startTime')
  shBad('SHF_15', 'Giờ bắt đầu bằng giờ kết thúc.', { name: 'Ca lỗi', startTime: '09:00', endTime: '09:00' }, 'Bắt đầu: 09:00\nKết thúc: 09:00', 'Báo giờ ca không hợp lệ, không tạo ca.')
  add('SHF_16', 'Xếp nhân viên vào ca', 'Success', 'Function', 'Xếp nhân viên cùng chi nhánh vào ca tối ngày mai.', ['Mở ca tối', 'Chọn staff1.cn01 và ngày mai', 'Lưu'], `Nhân viên: staff1.cn01\nNgày: ${fmtD(addDays(1))}`, 'Lưu đúng nhân viên, ca và ngày làm.',
    async () => { const sh = await mkShift('18:00', '22:00'); st.sh16 = sh; const r = await api(await login('manager.cn01'), 'POST', `/shifts/${sh.id}/assignments`, { staffId: 3, workDate: fmtD(addDays(1)) }); st.as16 = r.body; return verdict(r.status < 300 && r.body.staffId === 3 && r.body.workDate === fmtD(addDays(1)), `Đã xếp staff1.cn01 vào ${sh.name} ngày ${r.body.workDate}.`, said(r)) })
  add('SHF_17', 'Xếp nhân viên vào ca', 'Not success', 'Function', 'Nhân viên phục vụ thử tự xếp ca.', ['Đăng nhập staff1.cn01', 'Gửi yêu cầu xếp ca'], 'Tài khoản: staff1.cn01', 'Từ chối truy cập.',
    async () => deny(await api(await login('staff1.cn01'), 'POST', `/shifts/${st.sh16.id}/assignments`, { staffId: 3, workDate: fmtD(addDays(2)) })), { dep: 'SHF_16' })
  add('SHF_18', 'Xếp nhân viên vào ca', 'Not success', 'Function', 'Xếp ca mà không chọn nhân viên.', ['Mở ca', 'Chỉ chọn ngày', 'Lưu'], 'Nhân viên: (trống)', 'Yêu cầu chọn nhân viên.',
    async () => invalid(await api(await login('manager.cn01'), 'POST', `/shifts/${st.sh16.id}/assignments`, { workDate: fmtD(addDays(2)) }), 'staffId', 'Không có lượt phân ca mới.'), { dep: 'SHF_16' })
  add('SHF_19', 'Xếp nhân viên vào ca', 'Not success', 'Function', 'Xếp ca mà không chọn ngày làm.', ['Mở ca', 'Chỉ chọn nhân viên', 'Lưu'], 'Ngày làm: (trống)', 'Yêu cầu chọn ngày làm.',
    async () => invalid(await api(await login('manager.cn01'), 'POST', `/shifts/${st.sh16.id}/assignments`, { staffId: 3 }), 'workDate', 'Không có lượt phân ca mới.'), { dep: 'SHF_16' })
  add('SHF_20', 'Xếp nhân viên vào ca', 'Not success', 'Function', 'Xếp nhân viên của CN02 vào ca của CN01.', ['Mở ca của CN01', 'Chọn staff1.cn02', 'Lưu'], 'Nhân viên: staff1.cn02 (id 7)', 'Từ chối, không tạo phân công.',
    async () => rejected(await api(await login('admin'), 'POST', `/shifts/${st.sh16.id}/assignments`, { staffId: 7, workDate: fmtD(addDays(2)) }), [400, 403], 'Không có lượt phân ca mới.'), { dep: 'SHF_16' })
  add('SHF_21', 'Xếp nhân viên vào ca', 'Not success', 'Function', 'Xếp cùng một nhân viên vào cùng ca, cùng ngày lần thứ hai.', ['Lặp lại thao tác ở SHF_16'], `staff1.cn01, ${fmtD(addDays(1))}`, 'Báo trùng phân công, chỉ có một lịch.',
    async () => { const r = await api(await login('manager.cn01'), 'POST', `/shifts/${st.sh16.id}/assignments`, { staffId: 3, workDate: fmtD(addDays(1)) }); const n = sql(`select count(*) from staff_shifts where shift_id=${st.sh16.id} and staff_id=3`); return { ...rejected(r, [409, 400], `Số lượt phân ca hiện có: ${n}.`), pass: [409, 400].includes(r.status) && n === '1' } }, { dep: 'SHF_16' })
  add('SHF_22', 'Bỏ xếp ca', 'Success', 'Function', 'Bỏ lượt phân ca của một nhân viên.', ['Mở lịch làm', 'Chọn lượt phân ca của staff1.cn01', 'Nhấn Bỏ xếp ca'], 'Lượt phân ca tạo ở SHF_16', 'Xóa phân công, ca và nhân viên vẫn còn.',
    async () => { const r = await api(await login('manager.cn01'), 'DELETE', `/shift-assignments/${st.as16.id}`); const a = sql(`select count(*) from staff_shifts where id=${st.as16.id}`); const s = sql(`select count(*) from shifts where id=${st.sh16.id}`); return verdict(r.status < 300 && a === '0' && s === '1', 'Đã bỏ lượt phân ca; ca làm và nhân viên vẫn còn nguyên.', `Kết quả: ${said(r)}, phân ca còn ${a}, ca còn ${s}.`) }, { dep: 'SHF_16' })
  add('SHF_23', 'Bỏ xếp ca', 'Not success', 'Function', 'Nhân viên phục vụ thử bỏ lượt phân ca.', ['Đăng nhập staff1.cn01', 'Gửi yêu cầu bỏ xếp ca'], 'Tài khoản: staff1.cn01', 'Từ chối truy cập.',
    async () => { const sh = await mkShift('13:00', '17:00'); const a = await assign(sh.id, 3, fmtD(addDays(3))); return deny(await api(await login('staff1.cn01'), 'DELETE', `/shift-assignments/${a.id}`), 'Lượt phân ca vẫn còn.') })

  // Chấm công: tạo ca theo giờ hiện tại
  add('SHF_24', 'Chấm công vào', 'Success', 'Function', 'Nhân viên chấm công vào đúng ca đang diễn ra.', ['Quản lý tạo ca bắt đầu 10 phút trước, xếp staff1.cn01 hôm nay', 'staff1.cn01 nhấn Chấm công vào'], 'Ca: bắt đầu trước 10 phút, dài 2 tiếng', 'Ghi giờ vào, chưa có giờ ra.',
    async () => { const n = new Date(); const sh = await mkShift(hhmm(new Date(n - 10 * 60000)), hhmm(new Date(+n + 120 * 60000))); st.a24 = await assign(sh.id, 3); const r = await api(await login('staff1.cn01'), 'PUT', `/shift-assignments/${st.a24.id}/check-in`); return verdict(r.status === 200 && r.body.checkInAt && !r.body.checkOutAt, `Đã ghi giờ vào ${r.body.checkInAt}; giờ ra còn trống.`, said(r)) })
  add('SHF_25', 'Chấm công vào', 'Success', 'Function', 'Chấm công vào sớm gần đúng 30 phút so với giờ bắt đầu ca.', ['Tạo ca bắt đầu sau 30 phút nữa', 'Nhân viên chấm công vào ngay'], 'Ca bắt đầu: giờ hiện tại + 30 phút', 'Được chấp nhận và ghi giờ vào.',
    async () => { const n = new Date(); const sh = await mkShift(hhmm(new Date(+n + 30 * 60000)), hhmm(new Date(+n + 150 * 60000))); const a = await assign(sh.id, 4); const r = await api(await login('staff2.cn01'), 'PUT', `/shift-assignments/${a.id}/check-in`); return verdict(r.status === 200, `Được chấm công vào lúc ${r.body.checkInAt} (ca bắt đầu ${sh.startTime}).`, said(r)) })
  add('SHF_26', 'Chấm công vào', 'Not success', 'Function', 'Nhân viên chấm công vào hộ cho đồng nghiệp.', ['staff2.cn01 chọn lượt ca của staff1.cn01', 'Nhấn Chấm công vào'], 'Tài khoản: staff2.cn01', 'Từ chối, chỉ được chấm công cho chính mình.',
    async () => { const n = new Date(); const sh = await mkShift(hhmm(new Date(n - 5 * 60000)), hhmm(new Date(+n + 90 * 60000))); const a = await assign(sh.id, 3); return deny(await api(await login('staff2.cn01'), 'PUT', `/shift-assignments/${a.id}/check-in`), 'Lượt ca của staff1.cn01 chưa có giờ vào.') })
  add('SHF_27', 'Chấm công vào', 'Not success', 'Function', 'Chấm công vào khi chưa đăng nhập.', ['Không đăng nhập', 'Gửi yêu cầu chấm công vào'], '', 'Yêu cầu đăng nhập.',
    async () => needLogin(await api(anon(), 'PUT', `/shift-assignments/${st.a24.id}/check-in`)), { dep: 'SHF_24' })
  add('SHF_28', 'Chấm công vào', 'Not success', 'Function', 'Chấm công vào sớm hơn giờ bắt đầu ca 32 phút.', ['Tạo ca bắt đầu sau 32 phút nữa', 'Nhân viên chấm công vào ngay'], 'Ca bắt đầu: giờ hiện tại + 32 phút', 'Từ chối, chưa ghi giờ vào.',
    async () => { const n = new Date(); const sh = await mkShift(hhmm(new Date(+n + 32 * 60000)), hhmm(new Date(+n + 150 * 60000))); const a = await assign(sh.id, 3); const r = await api(await login('staff1.cn01'), 'PUT', `/shift-assignments/${a.id}/check-in`); const ci = sql(`select coalesce(check_in_at::text,'') from staff_shifts where id=${a.id}`); return { ...rejected(r, [400, 409, 422], ci ? 'Nhưng đã ghi giờ vào.' : 'Chưa ghi giờ vào.'), pass: [400, 409, 422].includes(r.status) && !ci } })
  add('SHF_29', 'Chấm công ra', 'Success', 'Function', 'Chấm công ra sau khi đã chấm công vào.', ['staff1.cn01 nhấn Chấm công ra ở ca SHF_24'], 'Lượt ca ở SHF_24', 'Ghi giờ ra, giữ giờ vào.',
    async () => { const r = await api(await login('staff1.cn01'), 'PUT', `/shift-assignments/${st.a24.id}/check-out`); return verdict(r.status === 200 && r.body.checkInAt && r.body.checkOutAt, `Giờ vào ${r.body.checkInAt}, giờ ra ${r.body.checkOutAt}.`, said(r)) }, { dep: 'SHF_24' })
  add('SHF_30', 'Chấm công ra', 'Not success', 'Function', 'Nhân viên chấm công ra hộ cho đồng nghiệp.', ['staff2.cn01 chọn lượt ca đang làm của staff1.cn01', 'Nhấn Chấm công ra'], 'Tài khoản: staff2.cn01', 'Từ chối.',
    async () => { const n = new Date(); const sh = await mkShift(hhmm(new Date(n - 5 * 60000)), hhmm(new Date(+n + 90 * 60000))); const a = await assign(sh.id, 3); await api(await login('staff1.cn01'), 'PUT', `/shift-assignments/${a.id}/check-in`); return deny(await api(await login('staff2.cn01'), 'PUT', `/shift-assignments/${a.id}/check-out`), 'Lượt ca vẫn chưa có giờ ra.') })
  add('SHF_31', 'Chấm công ra', 'Not success', 'Function', 'Chấm công ra khi chưa chấm công vào.', ['Nhân viên nhấn Chấm công ra ở ca chưa chấm vào'], 'Lượt ca mới, chưa chấm vào', 'Yêu cầu chấm công vào trước.',
    async () => { const n = new Date(); const sh = await mkShift(hhmm(new Date(n - 5 * 60000)), hhmm(new Date(+n + 90 * 60000))); const a = await assign(sh.id, 4); return rejected(await api(await login('staff2.cn01'), 'PUT', `/shift-assignments/${a.id}/check-out`), [400, 409]) })
  add('SHF_32', 'Bảng công', 'Success', 'Function', 'Xem bảng công của nhân viên làm 90 phút, lương 30.000đ/giờ.', ['Tạo nhân viên lương 30.000đ/giờ', 'Có một lượt ca vào 08:00, ra 09:30 hôm qua', 'Mở Bảng công'], 'Lương: 30.000đ/giờ\nVào 08:00 – ra 09:30', '1,5 giờ công, lương 45.000đ.',
    async () => {
      const s = await newStaff({ hourlyRate: 30000 }); const sh = await mkShift('08:00', '12:00'); const y = fmtD(addDays(-1))
      sql(`insert into staff_shifts(shift_id, staff_id, work_date, check_in_at, check_out_at) values (${sh.id}, ${s.id}, '${y}', '${y} 08:00', '${y} 09:30')`)
      const r = await api(await login('manager.cn01'), 'GET', `/branches/1/timesheet?from=${y}&to=${y}`); const row = r.body.find(x => x.staffId === s.id) ?? {}
      return verdict(Number(row.minutesWorked) === 90 && Number(row.hoursWorked) === 1.5 && Number(row.wage) === 45000, `Bảng công: ${row.minutesWorked} phút = ${row.hoursWorked} giờ, lương ${row.wage}đ.`, `Dòng bảng công: ${JSON.stringify(row)}`)
    })
  add('SHF_33', 'Bảng công', 'Not success', 'Function', 'Nhân viên phục vụ thử xem bảng công.', ['Đăng nhập staff1.cn01', 'Mở Bảng công CN01'], 'Tài khoản: staff1.cn01', 'Từ chối truy cập.',
    async () => deny(await api(await login('staff1.cn01'), 'GET', `/branches/1/timesheet?from=${today}&to=${today}`), 'Không thấy lương của ai.'))
  add('SHF_34', 'Kiểm tra luồng đầy đủ', 'Success', 'Function', 'Ca đêm 18:00 – 02:00 hôm sau, lương 30.000đ/giờ, làm đủ ca.', ['Tạo nhân viên lương 30.000đ/giờ', 'Xếp vào ca đêm, vào 18:00, ra 02:00 hôm sau', 'Xem bảng công'], 'Ca 18:00–02:00\nLương: 30.000đ/giờ', '8 giờ công, lương 240.000đ.',
    async () => {
      const s = await newStaff({ hourlyRate: 30000 }); const d = fmtD(addDays(-2)); const d2 = fmtD(addDays(-1))
      sql(`insert into staff_shifts(shift_id, staff_id, work_date, check_in_at, check_out_at) values (${st.night.id}, ${s.id}, '${d}', '${d} 18:00', '${d2} 02:00')`)
      const r = await api(await login('manager.cn01'), 'GET', `/branches/1/timesheet?from=${d}&to=${d}`); const row = r.body.find(x => x.staffId === s.id) ?? {}
      return verdict(Number(row.hoursWorked) === 8 && Number(row.wage) === 240000, `Bảng công: ${row.hoursWorked} giờ, lương ${row.wage}đ.`, `Dòng bảng công: ${JSON.stringify(row)}`)
    }, { dep: 'SHF_09' })
  cases.push(...list)
}
