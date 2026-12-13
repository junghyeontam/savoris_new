import { websiteBranches, websiteContent, type WebsiteBranch } from '../../content/website'

export type AssistantAction = { label: string; to: string }
export type AssistantAnswer = { content: string; actions?: AssistantAction[]; topic?: 'booking' | 'menu' | 'takeaway' | 'branches' }

export function normalizeQuestion(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}
export function mentionedBranch(message: string, branchList: WebsiteBranch[] = websiteBranches) {
  const text = ' ' + normalizeQuestion(message) + ' '
  return branchList.find(branch => [branch.name, branch.code, branch.slug, ...branch.aliases]
    .some(name => text.includes(' ' + normalizeQuestion(name) + ' ')))
}
export function answerQuestion(message: string, branch?: WebsiteBranch, previousTopic?: AssistantAnswer['topic'], branchList: WebsiteBranch[] = websiteBranches): AssistantAnswer | undefined {
  const q = normalizeQuestion(message)
  const booking = { label: 'Mở trang đặt bàn', to: branch ? '/dat-ban?chi-nhanh=' + branch.slug : '/dat-ban' }
  const menu = { label: 'Khám phá thực đơn', to: branch ? '/chi-nhanh/' + branch.slug + '/thuc-don' : '/thuc-don' }
  const takeaway = { label: 'Xem món & giá hiện tại', to: branch ? '/mang-ve/' + branch.code.toLowerCase() : '/mang-ve' }
  const branches = branchList.map(item => ({ label: item.name, to: '/chi-nhanh/' + item.slug }))
  const location = branch ? ' tại Savoris ' + branch.name : ''
  if (/^(hi|hello|hey|alo|chao( ban)?|xin chao( ban)?)$/.test(q)) return { content: 'Xin chào, mình là trợ lí alibibee. Mình có thể hướng dẫn đặt bàn, khám phá thực đơn và tìm chi nhánh Savoris.', actions: [booking, menu] }
  if (/^(cam on.*|thank(s| you).*|ok|oke|duoc roi)$/.test(q)) return { content: 'Rất vui được giúp bạn. Chúc bạn có một bữa ăn thật ngon tại Savoris!' }
  if (/\b(hoan tien|khieu nai|phan anh|huy)\b/.test(q) || /\b(doi|sua) (lai )?(dat ban|don|lich|mon|dia chi|so luong|thong tin)\b/.test(q)) return { content: 'Mình chưa thể tra cứu, thay đổi hay hủy đặt bàn / đơn hàng trong cuộc trò chuyện. Bạn hãy xem thông tin liên hệ trên xác nhận đã nhận và liên hệ chi nhánh để được kiểm tra. Đừng gửi thông tin thanh toán vào đây.', actions: branches }
  if (/\b(di ung|an chay|khong gluten|dau phong|hai san|kieng)\b/.test(q)) return { content: 'Mình chưa có thông tin xác nhận về thành phần và cách chế biến từng món. Bạn hãy trao đổi trực tiếp với nhân viên trước khi gọi món; khi đặt bàn có thể ghi rõ yêu cầu ăn uống trong phần ghi chú.', actions: [menu, booking] }
  if (/\b(mo cua|dong cua|dang mo|may gio|dia chi|o dau|hotline|so dien thoai|lien he)\b/.test(q)) return { topic: 'branches', content: 'Savoris có các chi nhánh tại ' + branchList.map(item => item.name).join(', ') + '.\n\nMình chưa có địa chỉ đường phố, số điện thoại và giờ mở cửa đã được xác nhận. Khung giờ nhận đặt bàn có thể xem tại trang đặt bàn; đó không phải toàn bộ giờ mở cửa của nhà hàng.', actions: [booking, ...branches] }
  if (/\b(con ban|ban trong|con cho|het cho)\b/.test(q)) return { topic: 'booking', content: 'Để kiểm tra chỗ trống' + location + ', bạn mở trang đặt bàn, chọn ngày, số khách và khung giờ. Tình trạng bàn cần được cập nhật trực tiếp; mình chưa thể xác nhận còn chỗ trong chat.', actions: [booking] }
  const matched = mentionedBranch(message, branchList)
  const branchOnly = !!matched && normalizeQuestion(message.replace(/^(ở|o|tại|tai|chi nhánh|chi nhanh|savoris)\s+/i, '')) === normalizeQuestion(matched.name) || /^(o |tai |chi nhanh |savoris )?(hoan kiem|cau giay|tay ho|long bien|cn0?[1-9][0-9]*)$/.test(q)
  if (/\b(dat ban|giu ban|book|booking|reservation|sinh nhat|ky niem|to chuc tiec)\b/.test(q) || branchOnly && previousTopic === 'booking') return { topic: 'booking', content: 'Bạn có thể đặt bàn' + location + ' ngay trên website:\n1. Chọn chi nhánh, ngày và số khách.\n2. Chọn khung giờ phù hợp.\n3. Điền thông tin liên hệ, ghi chú nếu có và gửi yêu cầu.\n\nHãy kiểm tra kết quả xác nhận trên trang đặt bàn. Tin nhắn này chưa tạo đặt bàn cho bạn.', actions: [booking] }
  if (/\b(mang ve|giao hang|takeaway|thanh toan|chuyen khoan|dat mon|ship)\b/.test(q) || branchOnly && previousTopic === 'takeaway') return { topic: 'takeaway', content: 'Để đặt món mang về' + location + ', bạn chọn chi nhánh, thêm món vào giỏ và làm theo hướng dẫn thanh toán trên trang đặt món. Giá, món còn bán và phương thức thanh toán hiển thị ở bước đặt hàng.\n\nMình chưa xác nhận được phạm vi giao hàng; bạn hãy kiểm tra các lựa chọn khi đặt đơn.', actions: [takeaway] }
  if (/\b(gia|bao nhieu|chi phi|khuyen mai|uu dai|voucher)\b/.test(q.replace(/\bgia dinh\b/g, ""))) return { topic: 'menu', content: 'Giá và ưu đãi có thể khác theo chi nhánh và thời điểm. Bạn chọn chi nhánh tại trang đặt món để xem thông tin hiện tại trước khi quyết định. Mình không có bảng giá hay ưu đãi đã được xác nhận trong chat.', actions: [takeaway] }
  if (/\b(thuc don|menu|mon an|an gi|goi y|pho|bun cha|bo ap chao)\b/.test(q) || branchOnly && previousTopic === 'menu') return { topic: 'menu', content: 'Bạn có thể khám phá ' + websiteContent.dishes.map(item => item.name.toLowerCase()).join(', ') + ' trong bộ sưu tập ẩm thực Savoris.\n\nĐây là các món được giới thiệu trên website. Để xem món đang phục vụ và giá' + location + ', hãy mở trang đặt món.', actions: [menu, takeaway] }
  if (/\b(chi nhanh|nha hang)\b/.test(q) || branchOnly) return { topic: 'branches', content: branch ? 'Bạn đang quan tâm Savoris ' + branch.name + '. Bạn muốn xem thực đơn hay đặt bàn tại chi nhánh này?' : `Savoris hiện có ${branchList.length} điểm hẹn. Bạn chọn chi nhánh phù hợp bên dưới nhé.`, actions: branch ? [booking, menu, takeaway] : branches }
  return undefined
}
export const assistantFallback: AssistantAnswer = {
  content: 'Mình chưa có thông tin đủ chắc chắn để trả lời câu hỏi này lúc này. Bạn có thể hỏi cụ thể về cách đặt bàn, thực đơn, chi nhánh hoặc đặt món mang về. Mình vẫn hỗ trợ ngay các hướng dẫn này.',
  actions: [{ label: 'Đặt bàn', to: '/dat-ban' }, { label: 'Xem thực đơn', to: '/thuc-don' }, { label: 'Chọn chi nhánh', to: '/#chi-nhanh' }],
}

