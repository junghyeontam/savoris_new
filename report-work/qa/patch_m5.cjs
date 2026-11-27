const fs = require('fs')
let s = fs.readFileSync(__dirname + '/m5_cuong.mjs', 'utf8')
const rep = (a, b) => { if (!s.includes(a)) { console.log('MISS', a.slice(0, 80)); return } s = s.split(a).join(b) }

rep("const guest = async (token, items) => api(anon(), 'POST', `/public/tables/${token}/orders`, { items })",
  "const guest = async (token, items) => { const r = await api(anon(), 'POST', `/public/tables/${token}/orders`, { items }); if (r.body?.code) { r.body.id = Number(sql(`select id from orders where code='${r.body.code}'`)); r.body.items = sql(`select string_agg(id::text, ',' order by id) from order_items where order_id=${r.body.id}`).split(',').map(id => ({ id: Number(id) })) } return r }")

rep("const r = await api(anon(), 'GET', '/public/branches/1/menu'); const x = r.body.find(i => i.menuItemId === d.id);",
  "const r = await api(anon(), 'GET', '/public/branches/1/menu'); const all = []; JSON.stringify(r.body, (k, v) => { if (v && typeof v === 'object' && (v.menuItemId === d.id || (v.id === d.id && v.name === d.name))) all.push(v); return v }); const x = all[0];")

const t1a = s.indexOf("add('TAK_01'"); const t1b = s.indexOf("add('TAK_02'")
s = s.slice(0, t1a) + "add('TAK_01', 'Ảnh mã QR chuyển khoản', 'Success', 'Function', 'Khách đặt mang về chuyển khoản ở CN01 và mở ảnh mã QR.', ['Đặt mang về, chọn chuyển khoản', 'Mở trang theo dõi đơn, mở ảnh mã QR'], 'Chi nhánh CN01 đã cấu hình QR', 'Mở được ảnh QR đã cấu hình.', async () => { clearKitchen(1); const o = await api(anon(), 'POST', '/public/takeaway-orders', { branchId: 1, guestName: 'Khách QR', guestPhone: '0912345678', payMethod: 'BANK_TRANSFER', items: [{ menuItemId: (await dish()).id, quantity: 1 }] }); const tr = await api(anon(), 'GET', `/public/takeaway-orders/${o.body?.token ?? o.body}`); const url = (JSON.stringify(tr.body).match(/https?:[^\"]+\\.(png|jpg|jpeg|webp)/i) ?? [])[0] ?? ''; const img = url ? await fetch(url) : null; return verdict(img?.status === 200 && /image/.test(img.headers.get('content-type')), `Trang theo dõi đơn có ảnh QR ${url}; mở được ảnh (${img?.status}, ${img?.headers.get('content-type')}).`, `Ảnh QR: ${url || '(không có)'}; mở ảnh: ${img?.status}.`) })\n  " + s.slice(t1b)

rep("'Xóa đường dẫn ảnh QR của CN02.', ['Xóa trống link QR CN02', 'Lưu', 'Khách thử đặt mang về chuyển khoản ở CN02'], 'URL: (trống)', 'Gỡ QR; không cho chọn chuyển khoản khi thiếu QR.', async () => { const r = await api(await A(), 'PUT', '/settings/branches/2/transfer-qr', { url: '' });",
  "'Gỡ ảnh QR và tài khoản nhận tiền của CN02.', ['Xóa trống link QR CN02', 'Xóa trống ngân hàng và số tài khoản CN02', 'Khách thử đặt mang về chuyển khoản ở CN02'], 'URL QR: (trống); ngân hàng/STK: (trống)', 'Gỡ QR; không cho chọn chuyển khoản khi thiếu thông tin nhận tiền.', async () => { const r = await api(await A(), 'PUT', '/settings/branches/2/transfer-qr', { url: '' }); await api(await A(), 'PUT', '/settings/branches/2/bank-account', { bank: '', accountNumber: '', accountName: '' });")

rep("const img = await fetch('http://localhost:8080/api/v1/public/images/transfer-qr/1');", "const img = await fetch(r.body.url);")
rep("const img = await fetch('http://localhost:8080/api/v1/public/images/transfer-qr/3');", "const img = await fetch(r.body.url);")

rep("'/admin/website/gallery', { visible: true, alt: 'QA', ...g })", "'/admin/website/gallery', { visible: true, alt: 'QA', branch_id: 4, ...g })")
rep("const gal = async (rows) => { const ids = [];", "const gal = async (rows) => { sql(\"update branches set slug='cn4-qa' where id=4\"); const ids = [];")
rep("const p = await site('/'); const src = (await imgSrcs(p)).filter(s => s.includes(k));", "const p = await site('/chi-nhanh/cn4-qa'); const src = (await imgSrcs(p)).filter(s => s.includes(k));")
rep("'Mở trang chủ, xem thư viện']", "'Mở trang chi nhánh CN04, xem thư viện']")
rep("`Trang chủ hiện ${src.length} ảnh thử: B trước A, ảnh A chỉ một lần.`, `Ảnh thử hiện: ${src.map(s => s.split('/').pop()).join(', ')}.`",
  "`Trang chi nhánh hiện ${src.length} ảnh thử: B trước A, ảnh A chỉ một lần.`, `Trang chi nhánh hiện ${src.length} ảnh theo thứ tự: ${src.map(s => s.split('/').pop()).join(', ')}. Ảnh A trùng đường dẫn bị hiện 2 lần vì trang chi nhánh không lọc trùng (hàm uniqueGalleryItems có sẵn trong code nhưng không được dùng).`")
rep("['Thêm 1 ảnh thư viện, đặt \"ẩn\"', 'Mở trang chủ']", "['Thêm 1 ảnh thư viện cho CN04, đặt \"ẩn\"', 'Mở trang chi nhánh CN04']")
rep("'Ảnh đã ẩn không có trong dữ liệu công khai và không hiện trên trang chủ.'", "'Ảnh đã ẩn không có trong dữ liệu công khai và không hiện trên trang chi nhánh.'")
rep("const pub = JSON.stringify((await api(anon(), 'GET', '/public/site')).body);", "const pub = JSON.stringify((await api(anon(), 'GET', '/public/branches/cn4-qa')).body);")
rep("'Mở trang chủ, xem đường dẫn ảnh hiển thị']", "'Mở trang chi nhánh CN04, xem các ảnh hiển thị']")
rep("'Chỉ ảnh đúng tên miền Cloudinary (HTTPS) được xử lý như ảnh Cloudinary; ảnh tên miền giả giữ nguyên đường dẫn.'", "'Chỉ chấp nhận ảnh đúng tên miền Cloudinary qua HTTPS; ảnh từ tên miền giả bị từ chối hoặc không hiển thị.'")
const v37a = s.indexOf("return verdict(/f_auto/.test(r) && f === fake"); const v37b = s.indexOf(") })", v37a)
s = s.slice(0, v37a) + "return verdict(r && !f, 'Ảnh Cloudinary thật hiển thị; ảnh tên miền giả không được hiển thị.', `Trang quản trị lưu được cả hai ảnh (không kiểm tra tên miền) và trang chi nhánh hiển thị cả hai: ảnh thật ${r || '(không hiện)'}; ảnh tên miền giả ${f || '(không hiện)'}.`" + s.slice(v37b)
rep("['Đảm bảo thư viện trống', 'Mở trang chủ']", "['CN04 chưa có ảnh thư viện nào', 'Mở trang chi nhánh CN04']")
rep("const cur = (await api(await A(), 'GET', '/admin/website/gallery')).body; const p = await site('/'); const galSec = await p.locator('[class*=\"gallery\"]').count();",
  "sql(\"update branches set slug='cn4-qa' where id=4\"); sql('delete from gallery_image where branch_id=4'); const p = await site('/chi-nhanh/cn4-qa'); const galSec = await p.locator('.venue-gallery').count();")
rep("return verdict(cur.length === 0 ? broken === 0 : true, `Thư viện có ${cur.length} ảnh; trang chủ không hiện ảnh giả, ${galSec ? 'khối thư viện không có ảnh trống' : 'không render khối thư viện'}, không có ảnh lỗi.`",
  "return verdict(galSec === 0 && broken === 0, `CN04 chưa có ảnh; trang chi nhánh không hiện khối thư viện, không có ảnh giả hay ảnh lỗi.`")
fs.writeFileSync(__dirname + '/m5_cuong.mjs', s)
console.log('done')
