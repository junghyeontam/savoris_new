const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {zipSync,strToU8,unzipSync}=require('../savoris_fe/node_modules/fflate');
const read=require('../savoris_fe/node_modules/read-excel-file/node');
const {auth,positive,specials}=require('./wording.cjs');
const source=require('./source.json').find(s=>s.sheet==='650 Test Cases').data.slice(1);
const output=path.resolve(__dirname,'../SAVORIS_650_TestCases_Chia_5_Nguoi.xlsx');
const featureNames={
  'Tra cứu nhật ký hoạt động':'Xem nhật ký',
  'Tạo chi nhánh mới':'Thêm chi nhánh','Lấy thông tin chi nhánh':'Xem chi nhánh','Cập nhật chi nhánh':'Sửa chi nhánh',
  'Menu chi nhánh':'Xem thực đơn chi nhánh','Chi nhánh bán món này':'Xem nơi bán món','Món không bán ở chi nhánh nào':'Xem nơi chưa bán món',
  'Tạo khách hàng':'Thêm khách hàng','Lấy thông tin khách hàng':'Xem khách hàng','Cập nhật khách hàng':'Sửa khách hàng',
  'Hoá đơn đang mở của bàn':'Xem hóa đơn tại bàn','Thông tin bàn và menu':'Xem bàn và thực đơn',
  'Khoá công khai Web Push (VAPID)':'Cấu hình thông báo','Nhận thông báo khi món xong':'Đăng ký thông báo',
  'Lấy kho nguyên liệu':'Xem tồn nguyên liệu','Cập nhật kho nguyên liệu':'Điều chỉnh tồn kho',
  'Nhập tồn kho (tay hoặc từ file Excel/CSV)':'Nhập số liệu kiểm kê','Danh sách hàng hết/thiếu':'Xem nguyên liệu sắp hết',
  'Danh sách yêu cầu hủy món chờ bếp xử lý':'Xem yêu cầu hủy món','Nhận nấu món':'Bắt đầu nấu','Món đã xong':'Hoàn thành món','Đã bưng món ra':'Phục vụ món',
  'Tạo danh mục menu':'Thêm danh mục','Lấy danh mục menu':'Xem danh mục','Cập nhật danh mục menu':'Sửa danh mục','Xoá danh mục menu':'Xóa danh mục',
  'Tạo mục menu':'Thêm món','Lấy mục menu':'Xem món','Cập nhật mục menu':'Sửa món','Xoá mục menu':'Xóa món',
  'Danh sách mục theo danh mục':'Xem món theo danh mục','Tìm kiếm mục menu':'Tìm kiếm món',
  'Lấy đơn hàng':'Xem đơn hàng','Danh sách đơn hàng đang mở theo chi nhánh':'Xem đơn đang mở',
  'Đơn chuyển khoản đã huỷ cần hoàn tiền':'Xem đơn cần hoàn tiền','Đã hoàn tiền cho đơn chuyển khoản bị huỷ':'Xác nhận đã hoàn tiền',
  'Danh sách đơn hàng theo khách hàng':'Xem đơn theo khách','Hoàn thành đơn hàng':'Hoàn tất đơn hàng',
  'Lấy thông tin thanh toán':'Xem thanh toán','Lấy thanh toán theo đơn hàng':'Xem thanh toán của đơn','Webhook SePay':'Xác nhận SePay',
  'Thử mã':'Áp dụng mã','Menu chung của chuỗi':'Xem thực đơn công khai',
  'Lập phiếu nhập (nháp)':'Lập phiếu nhập','Duyệt & đặt hàng':'Duyệt phiếu nhập','Đặt công thức món':'Sửa công thức',
  'Lấy đặt bàn':'Xem đặt bàn','Danh sách đặt bàn theo chi nhánh':'Xem đặt bàn theo chi nhánh',
  'Danh sách đặt bàn theo khách hàng':'Xem đặt bàn theo khách','Khung giờ còn trống (public)':'Xem khung giờ trống',
  'Đặt bàn từ trang public (không cần đăng nhập)':'Khách đặt bàn trực tuyến',
  'Tài khoản nhận chuyển khoản CN01':'Xem tài khoản mặc định','Đổi tài khoản nhận chuyển khoản CN01':'Sửa tài khoản mặc định',
  'Tài khoản nhận chuyển khoản':'Xem tài khoản chi nhánh','Đổi tài khoản nhận chuyển khoản':'Sửa tài khoản chi nhánh',
  'Link ảnh mã QR chuyển khoản CN01':'Xem QR mặc định','Đổi link ảnh mã QR chuyển khoản CN01':'Sửa link QR mặc định',
  'Tải ảnh mã QR chuyển khoản CN01':'Tải ảnh QR mặc định','Link ảnh mã QR chuyển khoản':'Xem QR chi nhánh',
  'Đổi link ảnh mã QR chuyển khoản':'Sửa link QR chi nhánh','Tải ảnh mã QR chuyển khoản lên':'Tải ảnh QR chi nhánh',
  'Thuế VAT hiện tại (%)':'Xem VAT','Đổi thuế VAT (%)':'Đổi VAT',
  'Tất cả cấu hình trang web':'Xem cấu hình website','Tạo nhân viên mới':'Thêm nhân viên',
  'Lấy thông tin nhân viên':'Xem nhân viên','Cập nhật nhân viên':'Sửa nhân viên','Xoá nhân viên':'Cho nhân viên nghỉ việc',
  'Danh sách nhân viên theo chi nhánh':'Xem nhân viên chi nhánh','Đặt lại mật khẩu cho nhân viên':'Đặt lại mật khẩu',
  'Khu vực của chi nhánh':'Xem khu vực','Toàn vẹn dữ liệu PostgreSQL':'Kiểm tra dữ liệu',
  'Luồng xuyên module':'Kiểm tra luồng đầy đủ','Đối chiếu hợp đồng FE–BE':'Kết nối giao diện và máy chủ',
  'Giao diện BookingPage':'Màn hình đặt bàn','Giao diện Takeaway':'Màn hình mang về','Giao diện GuestOrder':'Màn hình gọi món QR',
  'Giao diện Pos':'Màn hình bán hàng','Giao diện pos-logic':'Trạng thái bàn và món','Giao diện Kitchen':'Màn hình bếp',
  'Giao diện KitchenForecast':'Xem dự báo bếp','Giao diện AdminPortal':'Màn hình quản trị',
  'Giao diện WebsiteCMSPage':'Màn hình sửa website','Giao diện MenuManagementPage':'Màn hình quản lý món',
  'Giao diện CustomerSupport':'Khách gửi hỗ trợ','Giao diện SupportInbox':'Hộp thư hỗ trợ',
  'Giao diện SiteAssistant':'Trợ lý trên website','Giao diện SiteGallery':'Thư viện ảnh',
  'Giao diện StorySections':'Nội dung giới thiệu','Giao diện PublicBranch':'Trang chi nhánh',
  'Giao diện SiteHeader':'Thanh điều hướng','Giao diện NotFound':'Trang không tìm thấy','Giao diện site':'Ảnh và địa chỉ website',
  'Responsive':'Hiển thị trên thiết bị'
};
const cmsNames={'hero section':'ảnh bìa','sections':'nội dung giới thiệu','milestones':'các mốc phát triển','gallery':'thư viện ảnh','founder':'người sáng lập','order-config':'cấu hình đặt món','footer':'chân trang','nav':'thanh điều hướng','manifesto':'thông điệp'};
function featureName(value){
  if(featureNames[value])return featureNames[value];
  const m=value.match(/^(Lấy|Cập nhật) cấu hình (.+)$/);
  if(m)return `${m[1]==='Lấy'?'Xem':'Sửa'} ${cmsNames[m[2]]||m[2]}`;
  return value.replaceAll('Xoá','Xóa').replaceAll('Huỷ','Hủy');
}
const modules={
  'Đăng nhập & Đăng xuất':['Đăng nhập & Đăng xuất','LOG'],
  'Chi nhánh':['Quản lý chi nhánh','BR'],'Nhân sự':['Quản lý nhân viên','STF'],
  'Ca làm và chấm công':['Ca làm & Chấm công','SHF'],'Danh mục':['Danh mục món','CAT'],
  'Thực đơn':['Quản lý món ăn','MNU'],'Thực đơn chi nhánh':['Thực đơn chi nhánh','BMN'],
  'Khu vực và bàn':['Khu vực & Bàn','TBL'],'Đặt bàn':['Đặt bàn','RES'],'Công thức':['Công thức món','RCP'],
  'Hình ảnh':['Tải hình ảnh','IMG'],'Đơn hàng POS':['Bán hàng (POS)','ORD'],'Thanh toán':['Thanh toán','PAY'],
  'Khuyến mãi':['Khuyến mãi','PRM'],'Báo cáo chuỗi':['Báo cáo chuỗi','RPT'],'Bếp':['Quản lý bếp','KIT'],
  'Kho nguyên liệu':['Kho nguyên liệu','INV'],'Mua hàng':['Nhà cung cấp & Nhập hàng','PUR'],
  'Khách hàng và điểm':['Khách hàng & Điểm','CUS'],'Thuế VAT':['Cấu hình VAT','VAT'],
  'Gọi món QR':['Gọi món qua QR','QR'],'Mang đi và thông báo':['Mang về & Thông báo','TAK'],
  'Cấu hình hệ thống':['Cài đặt thanh toán','SET'],'Website và CMS':['Website & Nội dung','WEB'],
  'Hỗ trợ và trợ lý (FE)':['Hỗ trợ & Trợ lý','SUP'],'Nhật ký':['Nhật ký hoạt động','AUD']
};
const fields={username:'tên đăng nhập',password:'mật khẩu',newPassword:'mật khẩu mới',currentPassword:'mật khẩu hiện tại',phone:'số điện thoại',email:'email',fullName:'họ tên',basePrice:'giá gốc',available:'trạng thái còn món',price:'giá riêng',branchIds:'danh sách chi nhánh bán món',pointsToUse:'số điểm sử dụng','items[0].quantity':'số lượng món','reason':'lý do hủy','resolution':'cách xử lý hủy món',cashReceived:'tiền khách đưa',guestName:'tên khách',guestPhone:'điện thoại khách',endpoint:'địa chỉ nhận thông báo',quantity:'số lượng tồn','rows[0].name':'tên nguyên liệu trong file','lines[0].quantity':'định lượng nguyên liệu','items[0].receivedQuantity':'số lượng thực nhận',reservationDate:'ngày giờ đặt bàn',staffId:'nhân viên',percent:'tỷ lệ VAT',url:'đường dẫn ảnh QR',bank:'mã ngân hàng',latitude:'vĩ độ',longitude:'kinh độ',capacity:'sức chứa bàn',items:'danh sách món',orderId:'đơn hàng',unit:'đơn vị tính','rows[0].unit':'đơn vị nguyên liệu trong file',lines:'danh sách nguyên liệu','items[0].unitPrice':'đơn giá nhập','items[0].itemId':'dòng hàng cần nhận',numberOfGuests:'số khách',workDate:'ngày làm',accountNumber:'số tài khoản',hourlyRate:'lương theo giờ',branchId:'chi nhánh',notes:'ghi chú',discountValue:'mức giảm',minStock:'tồn tối thiểu','rows[0].quantity':'số lượng tồn trong file','lines[0].ingredientId':'nguyên liệu',address:'địa chỉ',accountName:'tên chủ tài khoản',orderType:'loại đơn hàng','items[0].menuItemId':'món cần thêm',keys:'khóa đăng ký thông báo',maxDiscount:'mức giảm tối đa','rows[0].minStock':'tồn tối thiểu trong file',taxCode:'mã số thuế',supplierId:'nhà cung cấp',customerId:'khách hàng',startTime:'giờ bắt đầu ca'};
function fieldLabel(field,r){
 if(field==='name')return 'tên '+({'Danh mục':'danh mục','Thực đơn':'món','Ca làm và chấm công':'ca','Khu vực và bàn':r[2].includes('bàn')?'bàn':'khu vực'}[r[1]]||'');
 if(field==='code')return 'mã '+({'Chi nhánh':'chi nhánh','Thực đơn':'món','Khuyến mãi':'khuyến mãi','Mua hàng':'nguyên liệu'}[r[1]]||'');
 if(field==='items[0].quantity'&&r[1]==='Mua hàng')return 'số lượng nhập';
 return fields[field]||field;
}
function validation(r){
 const [field,rule]=r[3].split(': '),label=fieldLabel(field,r);
 let description,expected;
 if(rule==='thiếu trường bắt buộc'){
  description=`Không nhập ${label}.`;expected=`Yêu cầu nhập ${label}; không lưu dữ liệu.`;
 }else if(rule==='chỉ có khoảng trắng'){
  description=`Nhập ${label} chỉ gồm khoảng trắng.`;expected=`Báo ${label} không được để trống.`;
 }else if(rule==='danh sách rỗng'){
  description=`Gửi ${label} rỗng.`;expected=`Yêu cầu có ít nhất một món; không thêm món.`;
 }else if(rule.startsWith('độ dài')){
  const m=rule.match(/độ dài (\d+), (vượt max|dưới min)=(\d+)/);
  assert(m,r[3]);description=`Nhập ${label} dài ${m[1]} ký tự.`;
  expected=`Báo ${label} ${m[2]==='vượt max'?'không được quá':'phải có ít nhất'} ${m[3]} ký tự.`;
 }else if(rule.startsWith('giá trị')){
  const val=rule.match(/giá trị ([\d.-]+)/)[1];
  description=`Nhập ${label} bằng ${val}.`;
  const limit=rule.match(/ngoài (min|max)([\d.-]+)/);
  expected=limit?`Báo ${label} phải ${limit[1]==='min'?'từ':'không vượt'} ${limit[2]}.`:`Báo ${label} phải lớn hơn 0.`;
 }else if(rule.includes('future')){
  description='Chọn ngày giờ đặt bàn trong quá khứ.';expected='Yêu cầu chọn ngày giờ trong tương lai.';
 }else{
  const examples={phone:'09abc123',email:'khong-co-at',guestPhone:'+84901234567',code:r[1]==='Khuyến mãi'?'QA@10':'qa 10',url:'javascript:...',bank:'MB Bank!',accountNumber:'ABC123'};
  description=`Nhập ${label} sai định dạng${examples[field]?` (${examples[field]})`:''}.`;
  expected=`Báo ${label} không hợp lệ; không lưu dữ liệu.`;
 }
 return {description,expected,outcome:'Not success'};
}
function positiveDescription(r,feature){
 const n=Number(r[0].slice(3));
 const named={1:'Lọc nhật ký theo chi nhánh, hoạt động và đối tượng.',7:'Thêm chi nhánh với mã, tên, địa chỉ và thành phố hợp lệ.',9:'Sửa tên, địa chỉ và sức chứa bếp của chi nhánh.',10:'Xóa chi nhánh đang hoạt động đã có lịch sử đơn.',12:'Tìm chi nhánh bằng một phần tên.',14:'Đánh dấu một món là Hết món tại chi nhánh.',15:'Đổi giá riêng món từ 50.000đ thành 60.000đ.',16:'Thêm khách với họ tên, điện thoại và email hợp lệ.',18:'Sửa tên, điện thoại và email của khách.',19:'Xóa khách chưa có đơn hoặc điểm liên quan.',22:'Xem lịch sử của khách có nhiều giao dịch điểm.',25:'Chọn CN01 bán món và bỏ chọn CN02.',28:'Xem hóa đơn QR của bàn chưa có đơn mở.',29:'Quét QR bàn, chọn món rồi gửi gọi món.',33:'Chọn chi nhánh, món, người nhận và tạo đơn mang về.',34:'Với đơn chuyển khoản, nhấn Đã chuyển khoản.',36:'Cho phép nhận thông báo khi món mang về hoàn thành.',38:'Tải ảnh PNG hợp lệ cho món ăn.',39:'Tải ảnh hợp lệ cho nội dung website.',41:'Kiểm kê nguyên liệu từ 10 kg thành 12,5 kg.',42:'Nhập file kiểm kê 12,5 kg cho nguyên liệu đang tồn 10 kg.',44:'Xem nguyên liệu có tồn bằng hoặc thấp hơn mức tối thiểu.',45:'Mở bếp có nhiều món được gửi ở các thời điểm khác nhau.',47:'Kiểm tra tải bếp có 70 phần trên sức chứa 100 phần.',48:'Bắt đầu nấu món đang chờ, đã có công thức và đủ nguyên liệu.',49:'Nhấn Xong cho món đang nấu.',50:'Nhấn Đã phục vụ cho món đã nấu xong.',51:'Thêm danh mục với tên và thứ tự hợp lệ.',53:'Sửa tên và thứ tự của danh mục có món.',54:'Xóa danh mục đã có món và lịch sử đơn.',56:'Thêm món với mã, tên, danh mục và giá hợp lệ.',58:'Đổi giá món từ 50.000đ lên 55.000đ.',59:'Xóa món đã có trong đơn hàng cũ.',62:'Tạo đơn ăn tại chỗ, chọn bàn và ít nhất một món.',64:'Hoàn tất đơn đã thanh toán và phục vụ đủ món.',65:'Hủy đơn chưa thanh toán, các món chưa nấu.',68:'Sau khi hoàn tiền ngoài hệ thống, đánh dấu Đã hoàn tiền.',70:'Thêm một món vào đơn đang mở, chưa thanh toán.',71:'Hủy món đang chờ nấu và nhập lý do.',72:'Phục vụ gửi yêu cầu hủy món đang nấu.',73:'Bếp chấp nhận yêu cầu hủy món đang nấu.',74:'Thanh toán đơn 108.000đ, khách đưa 120.000đ.',77:'Quản lý hoàn một giao dịch đã thanh toán.',78:'Tạo mã giảm 10%, tối đa 20.000đ, đủ điều kiện và thời hạn.',79:'Sửa mức giảm và thời hạn của khuyến mãi.',80:'Ngừng một mã khuyến mãi đang hoạt động.',82:'Thử mã 10%, tối đa 20.000đ cho đơn 200.000đ hợp lệ.',84:'Thêm nhà cung cấp với đủ thông tin hợp lệ.',85:'Sửa thông tin nhà cung cấp đã có phiếu nhập.',86:'Ngừng hợp tác với một nhà cung cấp.',88:'Thêm nguyên liệu mới có mã, tên và đơn vị hợp lệ.',90:'Lập phiếu nhập 10 kg, đơn giá 20.000đ/kg.',93:'Duyệt phiếu nhập đang ở trạng thái nháp.',94:'Nhận thực tế 8/10 kg đã đặt, giá 20.000đ/kg.',95:'Hủy phiếu nhập chưa nhận hàng.',97:'Sửa công thức món thành 0,25 kg nguyên liệu mỗi phần.',98:'Nhân viên đặt bàn cho khách đã có hồ sơ, chọn giờ hợp lệ.',100:'Xác nhận lượt đặt bàn đang chờ.',101:'Hủy lượt đặt bàn đang còn hiệu lực.',105:'Khách nhập tên, điện thoại, giờ và số người để đặt bàn.',106:'Nhận thông báo SePay hợp lệ, đúng đơn và đủ số tiền.',118:'Đổi mức VAT của ứng dụng thành 8%.',119:'Tạo ca 18:00–22:00 với tên hợp lệ.',121:'Phân nhân viên cùng chi nhánh vào ca và ngày hợp lệ.',122:'Bỏ phân ca của một nhân viên.',125:'Nhân viên chấm công vào đúng ca được phân.',126:'Nhân viên chấm công ra sau khi đã chấm công vào.',127:'Xem bảng công đã làm 90 phút, lương 30.000đ/giờ.',147:'Thêm nhân viên với đầy đủ thông tin hợp lệ.',149:'Sửa thông tin và lương nhân viên trong chi nhánh.',150:'Cho một nhân viên đang hoạt động nghỉ việc.',153:'Quản lý đặt mật khẩu mới hợp lệ cho nhân viên.',156:'Thêm khu vực mới với tên hợp lệ.',157:'Đổi tên khu vực đang có bàn.',158:'Xóa khu vực chưa có bàn.',159:'Thêm bàn mới, tên chưa trùng, sức chứa 4 người.',160:'Sửa tên và sức chứa của bàn.',161:'Xóa bàn chưa từng có đơn hàng.'};
 if(named[n])return named[n];
 if(n>=129&&n<=146)return `${feature} ${n%2===0?'với nội dung hợp lệ':'đã lưu'}.`;
 return `${feature}${/^(Đổi|Sửa|Tải)/.test(feature)?' với thông tin hợp lệ':''}.`;
}
function transform(r){
 const n=Number(r[0].slice(3)),feature=featureName(r[2]);
 let out={module:r[1],feature,sourceId:r[0],sourceIndex:n,type:r[13]==='UI/UX Testing'||r[2]==='Responsive'?'GUI':'Function'};
 if(n<=161){
  out.description=positiveDescription(r,feature);
  out.expected=positive[n]||(n>=129&&n<=146?`${n%2===0?'Lưu':'Trả'} đúng phần ${feature.replace(/^(Xem|Sửa) /,'')}; không đổi phần khác.`:null);
  out.outcome='Success';
 }else if(specials[n]){
  Object.assign(out,specials[n]);
  const error=/HTTP (4|5)\d\d|SQLSTATE 23/.test(r[8]);
  out.outcome=error?'Not success':'Success';
 }else if(n>=162&&n<=275){
  const role=r[3].includes('WAREHOUSE')?'Nhân viên kho':'Đầu bếp';
  out.description=`${role} thực hiện ${feature.charAt(0).toLowerCase()+feature.slice(1)} khi không có quyền.`;
  out.expected='Từ chối truy cập; dữ liệu không thay đổi.';out.outcome='Not success';
 }else if(n>=276&&n<=295){
  out.description=`Thực hiện ${feature.charAt(0).toLowerCase()+feature.slice(1)} khi chưa đăng nhập.`;
  out.expected='Yêu cầu đăng nhập; không trả hoặc thay đổi dữ liệu.';out.outcome='Not success';
 }else if(n>=296&&n<=425){Object.assign(out,validation(r));}
 else throw new Error('Chưa viết testcase '+r[0]);
 assert(out.description&&out.expected,r[0]);
 if([468,478,493,647].includes(n))out.outcome='Not success';
 if([482,483,484,520,538,539,624,644,645,646].includes(n))out.outcome='Not success';
 if([570,594,597,600,601,602,567,590,595,579,582].includes(n))out.outcome='Not success';
 if(r[2].includes('Giao diện')&&r[13]!=='UI/UX Testing')out.type='Function';
 return out;
}
const regular=source.filter(r=>r[1]!=='Xác thực'&&r[0]!=='TC-235').map(transform);
const vat=regular.filter(r=>r.module==='Cấu hình hệ thống'&&/VAT/.test(r.feature));
vat.forEach(r=>r.module='Thuế VAT');
assert.equal(auth.length,38);assert.equal(vat.length,6);
const people=[
 {name:'tam',modules:['Đăng nhập & Đăng xuất','Chi nhánh','Nhân sự','Ca làm và chấm công']},
 {name:'đạt',modules:['Danh mục','Thực đơn','Thực đơn chi nhánh','Khu vực và bàn','Đặt bàn','Công thức','Hình ảnh']},
 {name:'duong',modules:['Đơn hàng POS','Thanh toán','Khuyến mãi','Báo cáo chuỗi']},
 {name:'tuấn',modules:['Bếp','Kho nguyên liệu','Mua hàng','Khách hàng và điểm','Thuế VAT']},
 {name:'cuong',modules:['Gọi món QR','Mang đi và thông báo','Cấu hình hệ thống','Website và CMS','Hỗ trợ và trợ lý (FE)','Nhật ký']}
];
const rows=[...auth.map((r,i)=>({...r,sourceIndex:i+1,sourceId:null})),...regular];
assert.equal(rows.length,650);
function featureRank(f){
 if(['Kiểm tra dữ liệu','Hiệu năng','Tương thích trình duyệt','Hiển thị trên thiết bị','Kiểm tra luồng đầy đủ','Kết nối giao diện và máy chủ','Xử lý lỗi'].includes(f))return 90;
 if(/^(Xem|Danh sách|Sơ đồ|Hàng đợi|Thông tin|Tìm|Lịch|Khu vực)/.test(f))return 0;
 if(/^(Thêm|Tạo|Lập)/.test(f))return 10;
 if(/^(Sửa|Cập nhật|Đổi|Giá|Đặt công thức)/.test(f))return 20;
 if(/^(Xóa|Hủy|Ngừng|Cho nhân viên)/.test(f))return 40;
 if(/^Màn hình/.test(f))return 60;
 return 30;
}
const counters={};let moduleNo=0;
for(const p of people){
 p.rows=[];
 for(const mod of p.modules){
  const mr=rows.filter(r=>r.module===mod);
  if(mod!=='Đăng nhập & Đăng xuất'){
   const minIndex={};mr.forEach(r=>minIndex[r.feature]=Math.min(minIndex[r.feature]??Infinity,r.sourceIndex));
   mr.sort((a,b)=>featureRank(a.feature)-featureRank(b.feature)||minIndex[a.feature]-minIndex[b.feature]||a.feature.localeCompare(b.feature)||((a.outcome==='Success'?0:1)-(b.outcome==='Success'?0:1))||a.sourceIndex-b.sourceIndex);
  }
  const thisModuleNo=++moduleNo;
  for(const r of mr){
   const [label,basePrefix]=modules[mod],prefix=r.feature==='Đổi mật khẩu'?'PWD':basePrefix;
   const i=counters[prefix]=(counters[prefix]||0)+1;
   r.id=prefix+'_'+String(i).padStart(2,'0');
   r.label=`${thisModuleNo}. ${label}`;
   r.cells=[r.label,r.feature,r.outcome,r.id,r.description,r.type,r.expected];
   p.rows.push(r);
  }
 }
 assert.equal(p.rows.length,130,p.name);
}
assert.equal(new Set(people.flatMap(p=>p.rows.map(r=>r.id))).size,650);
const semanticKeys=new Set();
for(const r of people.flatMap(p=>p.rows)){
 const key=[r.module,r.feature,r.description].join('|');
 assert(!semanticKeys.has(key),'Trùng testcase: '+key);semanticKeys.add(key);
 assert(r.description.length<=160,'Mô tả dài: '+r.id);
 assert(r.expected.length<=155,'Kết quả dài: '+r.id);
}

// XLSX dùng inline strings, không macro và không liên kết ngoài.
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const xmlHead='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const relns='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const headers=['Requirement Level 1\nChức năng','Requirement Level 2\nChức năng con','Requirement Level 3\nTrường hợp','Requirement Level 4\nMã testcase','Requirement Level 5\nNội dung kiểm thử','Requirement Level 6\nLoại','Requirement Level 7\nKết quả mong đợi'];
const widths=[24,24,16,14,66,13,63];
function cell(ref,value,style=0){return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;}
function mergesFor(p){
 const merges=[];
 for(let col=0;col<3;col++){
  let start=0;
  for(let i=1;i<=p.rows.length;i++){
   const same=i<p.rows.length&&p.rows[i].cells.slice(0,col+1).join('|')===p.rows[start].cells.slice(0,col+1).join('|');
   if(!same){if(i-start>1)merges.push({col,start:start+2,end:i+1});start=i;}
  }
 }
 return merges;
}
function personSheet(p,index){
 const merges=mergesFor(p),covered=new Set();
 for(const m of merges)for(let r=m.start+1;r<=m.end;r++)covered.add(`${m.col}:${r}`);
 const body=p.rows.map((r,i)=>{
  const rowNum=i+2;
  const eLines=Math.ceil(r.description.length/57),gLines=Math.ceil(r.expected.length/55);
  const height=Math.max(31,Math.max(eLines,gLines)*15+8);
  return `<row r="${rowNum}" ht="${height}" customHeight="1">${r.cells.map((v,c)=>{
   const style=c===0?2:c===1?3:c===2?(r.outcome==='Success'?4:5):c===3||c===5?(r.outcome==='Success'?8:9):(r.outcome==='Success'?6:7);
   return cell(`${String.fromCharCode(65+c)}${rowNum}`,covered.has(`${c}:${rowNum}`)?'':v,style);
  }).join('')}</row>`;
 }).join('');
 return xmlHead+`<worksheet xmlns="${ns}" xmlns:r="${relns}"><sheetPr><tabColor rgb="${['FF00A6C8','FF479A71','FFDBA33D','FF8265AD','FFDC8267'][index]}"/><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:G131"/><sheetViews><sheetView showGridLines="0" zoomScale="85" workbookViewId="0"${index===0?' tabSelected="1"':''}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="E2" sqref="E2"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="31"/><cols>${widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData><row r="1" ht="58" customHeight="1">${headers.map((h,i)=>cell(String.fromCharCode(65+i)+'1',h,1)).join('')}</row>${body}</sheetData><mergeCells count="${merges.length}">${merges.map(m=>`<mergeCell ref="${String.fromCharCode(65+m.col)}${m.start}:${String.fromCharCode(65+m.col)}${m.end}"/>`).join('')}</mergeCells><printOptions horizontalCentered="1"/><pageMargins left="0.2" right="0.2" top="0.35" bottom="0.35" header="0.15" footer="0.15"/><pageSetup paperSize="8" orientation="landscape" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>${esc(`SAVORIS — ${p.name} — 130 testcase`)} &amp;RTrang &amp;P / &amp;N</oddFooter></headerFooter></worksheet>`;
}
function summarySheet(){
 const rr=[];
 rr.push(`<row r="1" ht="34" customHeight="1">${cell('A1','SAVORIS — PHÂN CÔNG 650 TESTCASE',10)}</row>`);
 rr.push(`<row r="2" ht="30" customHeight="1">${cell('A2','5 thành viên × 130 testcase. Mỗi sheet là phần việc riêng; bắt đầu tại sheet tam.',11)}</row>`);
 rr.push(`<row r="4" ht="30" customHeight="1">${['Thành viên','Phạm vi phụ trách','Số testcase','Mã đầu','Mã cuối'].map((v,i)=>cell(String.fromCharCode(65+i)+'4',v,1)).join('')}</row>`);
 people.forEach((p,i)=>{
  const rn=i+5;
  const label=p.modules.map(m=>modules[m][0]).join('; ');
  rr.push(`<row r="${rn}" ht="58" customHeight="1">${cell('A'+rn,p.name,12)}${cell('B'+rn,label,11)}<c r="C${rn}" s="13"><f>COUNTA('${esc(p.name)}'!D2:D131)</f><v>130</v></c>${cell('D'+rn,p.rows[0].id,13)}${cell('E'+rn,p.rows.at(-1).id,13)}</row>`);
 });
 rr.push(`<row r="10" ht="30" customHeight="1">${cell('A10','TỔNG',10)}<c r="C10" s="10"><f>SUM(C5:C9)</f><v>650</v></c></row>`);
 const notes=[
 'Cách đọc: mỗi dòng là một testcase; nội dung và kết quả được viết ngắn theo mẫu 7 cột.',
 'Success / Not success là nhóm tình huống hợp lệ / không hợp lệ, không phải kết quả đã chạy.',
 'Trạng thái: toàn bộ 650 testcase CHƯA THỰC THI; chưa có kết luận Pass/Fail.',
 'Chuẩn bị chung: dữ liệu thử riêng; tài khoản đúng vai trò; các trường khác hợp lệ nếu không nêu lỗi.',
 'Function: chức năng, phân quyền và dữ liệu. GUI: hiển thị. Kiểm tra nâng cao nằm cuối từng nhóm.',
 'Tên thành viên giữ theo file mẫu: tam, đạt, duong, tuấn, cuong.',
 'Các ngưỡng hiệu năng là mục tiêu đề xuất; trường hợp ghi cần xác nhận chưa phải yêu cầu đã duyệt.',
 'Đã viết lại phần xác thực từ thao tác cơ bản và rút gọn các phần còn lại từ báo cáo gốc.'
 ];
 notes.forEach((s,i)=>rr.push(`<row r="${i+12}" ht="31" customHeight="1">${cell('A'+(i+12),s,11)}</row>`));
 let r=22;
 rr.push(`<row r="${r}" ht="28" customHeight="1">${cell('A'+r,'CHI TIẾT SỐ LƯỢNG THEO CHỨC NĂNG',10)}</row>`);r++;
 rr.push(`<row r="${r}" ht="26" customHeight="1">${['Thành viên','Chức năng','Số testcase','Mã đầu','Mã cuối'].map((v,i)=>cell(String.fromCharCode(65+i)+r,v,1)).join('')}</row>`);
 for(const p of people)for(const mod of p.modules){r++;const mr=p.rows.filter(x=>x.module===mod);rr.push(`<row r="${r}" ht="24" customHeight="1">${cell('A'+r,p.name,11)}${cell('B'+r,modules[mod][0],11)}<c r="C${r}" s="13"><v>${mr.length}</v></c>${cell('D'+r,mr[0].id,13)}${cell('E'+r,mr.at(-1).id,13)}</row>`);}
 const merges=['A1:E1','A2:E2',...notes.map((_,i)=>`A${i+12}:E${i+12}`),'A22:E22'];
 return xmlHead+`<worksheet xmlns="${ns}"><sheetPr><tabColor rgb="FF00A6C8"/></sheetPr><dimension ref="A1:E${r}"/><sheetViews><sheetView workbookViewId="0" showGridLines="0" zoomScale="95"/></sheetViews><sheetFormatPr defaultRowHeight="24"/><cols><col min="1" max="1" width="16" customWidth="1"/><col min="2" max="2" width="81" customWidth="1"/><col min="3" max="3" width="16" customWidth="1"/><col min="4" max="5" width="15" customWidth="1"/></cols><sheetData>${rr.join('')}</sheetData><mergeCells count="${merges.length}">${merges.map(ref=>`<mergeCell ref="${ref}"/>`).join('')}</mergeCells><hyperlinks>${people.map((p,i)=>`<hyperlink ref="A${i+5}" location="'${esc(p.name)}'!A1" display="${esc(p.name)}"/>`).join('')}</hyperlinks><pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/></worksheet>`;
}
function styles(){
 const font=(bold=false,color='FF1B252A')=>`<font><sz val="10"/><color rgb="${color}"/><name val="Arial"/><family val="2"/>${bold?'<b/>':''}</font>`;
 const colors=['FF00B0D7','FFF4CCCC','FFCFE2F3','FFFFE08A','FFE7E6E6','FFFFFFFF','FF18364C'];
 const fill=colors.map(rgb=>`<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/><bgColor indexed="64"/></patternFill></fill>`).join('');
 const xf=(fontId,fillId,borderId=1,h='left',v='top')=>`<xf numFmtId="0" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${h}" vertical="${v}" wrapText="1" indent="0"/></xf>`;
 const xfs=[xf(0,0,0),xf(1,2,1,'center','center'),xf(1,3),xf(1,4),xf(0,5),xf(0,6),xf(0,5),xf(0,6),xf(0,5,1,'center','center'),xf(0,6,1,'center','center'),xf(2,8,1,'left','center'),xf(0,7,1,'left','center'),xf(3,7,1,'left','center'),xf(0,7,1,'center','center')];
 return xmlHead+`<styleSheet xmlns="${ns}"><fonts count="4">${font()}${font(true)}${font(true,'FFFFFFFF')}${font(true,'FF0069A6')}</fonts><fills count="9"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fill}</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${['left','right','top','bottom'].map(side=>`<${side} style="thin"><color rgb="FFADB8C0"/></${side}>`).join('')}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
}
const names=['Phân công',...people.map(p=>p.name)];
const files={};
const put=(name,content)=>files[name]=strToU8(content);
put('[Content_Types].xml',xmlHead+`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${names.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`);
put('_rels/.rels',xmlHead+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+relns+'/officeDocument" Target="xl/workbook.xml"/></Relationships>');
put('xl/workbook.xml',xmlHead+`<workbook xmlns="${ns}" xmlns:r="${relns}"><bookViews><workbookView activeTab="1"/></bookViews><sheets>${names.map((name,i)=>`<sheet name="${esc(name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets><definedNames>${people.map((_,i)=>`<definedName name="_xlnm.Print_Titles" localSheetId="${i+1}">'${esc(names[i+1])}'!$1:$1</definedName><definedName name="_xlnm.Print_Area" localSheetId="${i+1}">'${esc(names[i+1])}'!$A$1:$G$131</definedName>`).join('')}</definedNames><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`);
put('xl/_rels/workbook.xml.rels',xmlHead+`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names.map((_,i)=>`<Relationship Id="rId${i+1}" Type="${relns}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}<Relationship Id="rId${names.length+1}" Type="${relns}/styles" Target="styles.xml"/></Relationships>`);
put('xl/styles.xml',styles());put('xl/worksheets/sheet1.xml',summarySheet());
people.forEach((p,i)=>put(`xl/worksheets/sheet${i+2}.xml`,personSheet(p,i)));
fs.writeFileSync(output,zipSync(files,{level:6}));
fs.writeFileSync(path.join(__dirname,'revised.json'),JSON.stringify(people,null,2));

async function verify(){
 const sheets=await read(output);
 assert.deepEqual(sheets.map(s=>s.sheet),names);
 for(const p of people){
  const s=sheets.find(s=>s.sheet===p.name);
  assert.equal(s.data.length,131);
  for(let i=0;i<130;i++)for(let col=3;col<7;col++)assert.equal(s.data[i+1][col],p.rows[i].cells[col]);
 }
 const z=unzipSync(fs.readFileSync(output));assert.equal(Object.keys(z).length,11);
 console.log(JSON.stringify({output,total:650,people:people.map(p=>({name:p.name,count:p.rows.length,modules:p.modules.map(mod=>({name:modules[mod][0],count:p.rows.filter(r=>r.module===mod).length}))})),maxDescription:Math.max(...rows.map(r=>r.description.length)),maxExpected:Math.max(...rows.map(r=>r.expected.length)),reopened:true},null,2));
}
verify().catch(e=>{console.error(e);process.exitCode=1;});
