// Nội dung ngắn cho báo cáo theo mẫu 7 cột.
const auth = [];
function a(feature, outcome, description, expected, type = 'Function') {
  auth.push({module:'Đăng nhập & Đăng xuất',feature,outcome,description,expected,type});
}
for (const [role,screen] of [['ADMIN','trang quản trị'],['BRANCH_MANAGER','trang quản lý chi nhánh'],['WAITER','màn hình bán hàng'],['CHEF','màn hình bếp'],['WAREHOUSE','màn hình kho']])
  a('Đăng nhập','Success',`Đăng nhập bằng tài khoản ${role} đang hoạt động, đúng mật khẩu.`,`Đăng nhập thành công; vào ${screen}.`);
a('Đăng nhập','Not success','Nhập đúng tên đăng nhập, sai mật khẩu.','Báo sai thông tin đăng nhập; không vào hệ thống.');
a('Đăng nhập','Not success','Nhập tên đăng nhập không tồn tại, mật khẩu của tài khoản khác.','Báo sai thông tin đăng nhập.');
a('Đăng nhập','Not success','Nhập sai cả tên đăng nhập và mật khẩu.','Báo sai thông tin đăng nhập.');
a('Đăng nhập','Not success','Bỏ trống tên đăng nhập, nhập mật khẩu.','Yêu cầu nhập tên đăng nhập.');
a('Đăng nhập','Not success','Nhập tên đăng nhập, bỏ trống mật khẩu.','Yêu cầu nhập mật khẩu.');
a('Đăng nhập','Not success','Bỏ trống cả tên đăng nhập và mật khẩu.','Yêu cầu nhập đủ thông tin.');
a('Đăng nhập','Not success','Nhập tên đăng nhập dài 2 ký tự.','Báo tên đăng nhập phải có từ 3 đến 100 ký tự.');
a('Đăng nhập','Not success','Nhập tên đăng nhập dài 101 ký tự.','Báo tên đăng nhập vượt 100 ký tự.');
a('Đăng nhập','Not success','Tên đăng nhập chỉ gồm khoảng trắng.','Không chấp nhận tên đăng nhập rỗng.');
a('Đăng nhập','Not success','Đăng nhập bằng tài khoản đã nghỉ việc.','Từ chối đăng nhập.');
a('Đăng nhập','Not success','Sai mật khẩu 5 lần trong 15 phút; lần 6 nhập đúng, cùng IP.','Tạm chặn đăng nhập và báo thời gian thử lại.');
a('Đăng nhập','Success','Sai mật khẩu 4 lần, lần thứ 5 nhập đúng.','Đăng nhập thành công; xóa bộ đếm sai.');
a('Đăng nhập','Success','Nhập mật khẩu và kiểm tra cách hiển thị.','Mật khẩu được che bằng ký tự ẩn.','GUI');
a('Đăng nhập','Success','Nhấn biểu tượng mắt để hiện rồi ẩn mật khẩu.','Chuyển đúng giữa hiện và ẩn mật khẩu.','GUI');
a('Đăng nhập','Success','Nhập đúng tài khoản và mật khẩu rồi nhấn Enter.','Gửi đăng nhập và vào hệ thống.');
a('Đăng nhập','Success','Nhấn Quên mật khẩu trên màn hình đăng nhập.','Hiện hướng dẫn liên hệ quản lý để đặt lại mật khẩu.','GUI');
a('Đăng nhập','Success','Nhấn Đăng nhập nhiều lần khi yêu cầu đang xử lý.','Nút bị khóa trong lúc chờ; chỉ gửi một yêu cầu.');
a('Đăng xuất','Success','Sau khi đăng nhập, nhấn Đăng xuất.','Xóa phiên trên trình duyệt; về trang đăng nhập.');
a('Đăng xuất','Not success','Sau khi đăng xuất, nhấn Back để mở lại trang nội bộ.','Yêu cầu đăng nhập lại; không cho thao tác nội bộ.');
a('Đăng xuất','Not success','Dùng lại refresh token của phiên đã đăng xuất.','Từ chối làm mới phiên.');
a('Đổi mật khẩu','Success','Nhập đúng mật khẩu hiện tại và mật khẩu mới từ 5 ký tự.','Lưu mật khẩu mới; thu hồi các phiên làm mới cũ.');
a('Đổi mật khẩu','Success','Đăng nhập bằng mật khẩu mới sau khi đổi.','Đăng nhập thành công.');
a('Đổi mật khẩu','Not success','Đăng nhập bằng mật khẩu cũ sau khi đổi.','Báo sai thông tin đăng nhập.');
a('Đổi mật khẩu','Not success','Nhập sai mật khẩu hiện tại.','Báo mật khẩu hiện tại không đúng; không đổi mật khẩu.');
a('Đổi mật khẩu','Not success','Bỏ trống mật khẩu hiện tại.','Yêu cầu nhập mật khẩu hiện tại.');
a('Đổi mật khẩu','Not success','Bỏ trống mật khẩu mới.','Yêu cầu nhập mật khẩu mới.');
a('Đổi mật khẩu','Not success','Nhập mật khẩu mới dài 4 ký tự.','Báo mật khẩu mới phải có ít nhất 5 ký tự.');
a('Phiên đăng nhập','Success','Xem thông tin tài khoản đang đăng nhập.','Hiện đúng tên, vai trò và chi nhánh của tài khoản.');
a('Phiên đăng nhập','Not success','Mở trang nội bộ khi chưa đăng nhập.','Chuyển đến trang đăng nhập.');
a('Phiên đăng nhập','Success','Tải lại trang khi phiên đăng nhập còn hiệu lực.','Giữ phiên và quyền của người đang đăng nhập.');
a('Phiên đăng nhập','Success','Tiếp tục sử dụng khi access token hết hạn, refresh token còn hạn.','Làm mới phiên và tiếp tục thao tác.');
a('Phiên đăng nhập','Not success','Làm mới phiên bằng refresh token không hợp lệ.','Xóa phiên; yêu cầu đăng nhập lại.');
a('Phiên đăng nhập','Not success','Truy cập dữ liệu bằng token đã bị sửa nội dung.','Từ chối truy cập; không trả dữ liệu nội bộ.');

const positive = {
1:'Chỉ trả nhật ký của chi nhánh và loại hoạt động đã chọn.',
7:'Thêm một chi nhánh mới với đúng thông tin đã nhập.',
8:'Trả đúng thông tin chi nhánh đã chọn.',
9:'Lưu thông tin mới; mã chi nhánh không đổi.',
10:'Chi nhánh ngừng hoạt động; giữ lịch sử đơn hàng.',
11:'Danh sách chỉ có các chi nhánh đang hoạt động.',
12:'Kết quả khớp từ khóa; không phân biệt chữ hoa, chữ thường.',
13:'Món có giá riêng 60.000đ dùng giá này thay giá chung 50.000đ.',
14:'Món chuyển hết hàng tại chi nhánh; không nhận gọi món mới.',
15:'Đơn mới dùng giá 60.000đ; đơn cũ giữ giá 50.000đ.',
16:'Thêm khách hàng thành công; điểm ban đầu bằng 0.',
17:'Trả đúng hồ sơ và số dư điểm của khách đã chọn.',
18:'Lưu tên, điện thoại, email mới; giữ nguyên điểm.',
19:'Xóa khách không có dữ liệu liên quan; không ảnh hưởng khách khác.',
20:'Chỉ trả khách có tên khớp từ khóa.',
21:'Trả khách có đúng số điện thoại đã nhập.',
22:'Chỉ hiện lịch sử điểm của khách; giao dịch mới đứng trước.',
23:'Tổng doanh thu và đơn mở bằng tổng các chi nhánh.',
24:'Trả đúng chi nhánh đang bán và không bán món.',
25:'Món chỉ được bán tại các chi nhánh đã chọn.',
26:'Liệt kê đúng các cặp món và chi nhánh chưa phân phối.',
27:'Hiện đúng bàn, khu vực, chi nhánh và giá thực đơn.',
28:'Bàn chưa có đơn thì không tự tạo hóa đơn khi xem.',
29:'Tạo đơn tại bàn; món vào hàng đợi bếp; bàn có khách.',
30:'Mở được ảnh QR chuyển khoản đã cấu hình.',
31:'Chỉ liệt kê chi nhánh đang hoạt động và trạng thái nhận đơn.',
32:'Hiện đúng món, giá và tình trạng hết món của chi nhánh.',
33:'Tạo đơn chờ thanh toán; chưa chuyển món xuống bếp.',
34:'Ghi nhận khách báo chuyển tiền; đơn vẫn chờ xác nhận.',
35:'Trả khóa thông báo công khai; không trả khóa bí mật.',
36:'Đăng ký thông báo thành công cho đúng đơn hàng.',
37:'Hiện đúng mã đơn, món, tổng tiền và trạng thái thanh toán.',
38:'Trả đường dẫn HTTPS; ảnh món hiển thị được.',
39:'Trả đường dẫn HTTPS; ảnh website hiển thị được.',
40:'Trả đúng tồn của nguyên liệu tại chi nhánh đã chọn.',
41:'Tồn từ 10 lên 12,5 kg; ghi điều chỉnh tăng 2,5 kg.',
42:'Tồn thành 12,5 kg theo số kiểm kê; không cộng thành 22,5 kg.',
43:'Chỉ hiện kho của chi nhánh đã chọn, đủ tên và đơn vị.',
44:'Liệt kê nguyên liệu có tồn nhỏ hơn hoặc bằng mức tối thiểu.',
45:'Món chờ theo thứ tự gọi; loại đơn web chưa thanh toán.',
46:'Hiện đúng món chờ hủy và lý do; không lẫn chi nhánh.',
47:'70/100 phần: bếp bận, vẫn nhận đơn mang về.',
48:'Món chuyển đang nấu; trừ nguyên liệu đúng một lần.',
49:'Món chuyển sẵn sàng phục vụ; không trừ kho lần nữa.',
50:'Món chuyển đã phục vụ và rời hàng đợi bếp.',
51:'Thêm danh mục hoạt động với đúng tên và thứ tự.',
52:'Trả đúng tên và thứ tự danh mục đã chọn.',
53:'Lưu tên và thứ tự mới; giữ các món trong danh mục.',
54:'Ngừng danh mục; giữ món và lịch sử đơn hàng.',
55:'Trả danh mục khớp tên, không phân biệt hoa thường.',
56:'Thêm món đúng mã, tên, danh mục và giá.',
57:'Trả đúng món và giá gốc; không nhầm giá riêng chi nhánh.',
58:'Lưu giá mới 55.000đ; đơn cũ vẫn giữ giá 50.000đ.',
59:'Ngừng bán món; giữ lịch sử món trong đơn cũ.',
60:'Chỉ trả món đang bán thuộc danh mục đã chọn.',
61:'Trả món khớp từ khóa; loại món đã ngừng bán.',
62:'Tạo đơn, chuyển món xuống bếp; bàn chuyển có khách.',
63:'Trả đúng món, số lượng, đơn giá và tổng tiền đơn.',
64:'Đơn hoàn tất; bàn trống; cộng điểm cho khách đúng cấu hình.',
65:'Hủy đơn và món; trả bàn trống; không tạo thanh toán.',
66:'Chỉ hiện đơn đang mở của chi nhánh đã chọn.',
67:'Chỉ liệt kê đơn chuyển khoản đã hủy còn cần hoàn tiền.',
68:'Ghi nhận đã hoàn tiền; đơn rời danh sách cần hoàn.',
69:'Chỉ trả lịch sử đơn của khách hàng đã chọn.',
70:'Thêm món vào đơn hiện tại; tổng tiền cập nhật.',
71:'Món chờ nấu bị hủy; tổng tiền giảm tương ứng.',
72:'Món chuyển chờ bếp duyệt hủy; tiền chưa giảm.',
73:'Hủy món; hoàn nguyên liệu và giảm tiền tương ứng.',
74:'Tổng 108.000đ, nhận 120.000đ: thanh toán, thối 12.000đ.',
75:'Trả đúng số tiền, phương thức và trạng thái thanh toán.',
76:'Trả giao dịch thanh toán gắn với đúng đơn hàng.',
77:'Ghi nhận hoàn tiền; không tự chuyển tiền qua ngân hàng.',
78:'Tạo mã giảm 10%, tối đa 20.000đ, đúng điều kiện áp dụng.',
79:'Lưu điều kiện mới; giữ mã và số lượt đã sử dụng.',
80:'Ngừng mã; không cho áp dụng vào đơn mới.',
81:'Hiện đúng mã, mức giảm, thời hạn và lượt đã dùng.',
82:'Đơn 200.000đ giảm 20.000đ; thử mã không trừ lượt.',
83:'Hiện danh mục, món đang bán và giá chung của chuỗi.',
84:'Thêm nhà cung cấp đang hoạt động với đủ thông tin.',
85:'Lưu thông tin mới; giữ liên kết với phiếu nhập cũ.',
86:'Ngừng nhà cung cấp; không cho lập phiếu nhập mới.',
87:'Chỉ hiện nhà cung cấp đang hợp tác.',
88:'Thêm nguyên liệu, đơn vị và mức tồn tối thiểu; chưa tăng kho.',
89:'Hiện đúng danh sách nguyên liệu, đơn vị và mức tồn tối thiểu.',
90:'Tạo phiếu nháp; tính đúng tổng tiền; kho chưa tăng.',
91:'Trả đúng hàng, số lượng, đơn giá và tổng phiếu.',
92:'Chỉ hiện phiếu nhập của chi nhánh đã chọn.',
93:'Phiếu chuyển đã đặt hàng; kho chưa tăng.',
94:'Nhận 8 kg: kho từ 10 lên 18 kg; tiền phiếu 160.000đ.',
95:'Phiếu chuyển đã hủy; tồn kho không đổi.',
96:'Hiện đúng nguyên liệu, đơn vị và định lượng của món.',
97:'Lưu định lượng mới 0,25 kg; tồn kho không đổi.',
98:'Tạo đặt bàn chờ xác nhận, đúng khách, ngày giờ và số người.',
99:'Trả đúng thông tin của lượt đặt bàn đã chọn.',
100:'Đặt bàn chuyển đã xác nhận; giữ ngày giờ và số khách.',
101:'Đặt bàn chuyển đã hủy; giải phóng sức chứa khung giờ.',
102:'Chỉ liệt kê đặt bàn đang chờ của chi nhánh.',
103:'Chỉ trả các lượt đặt bàn của khách đã chọn.',
104:'Hiện khung giờ và số chỗ còn trống; giới hạn 40 khách/khung.',
105:'Tạo đặt bàn chờ xác nhận; khách không cần tài khoản.',
106:'Ghi nhận đúng một thanh toán; đơn chuyển xuống bếp.',
107:'Trả đúng tài khoản nhận tiền mặc định CN01.',
108:'Lưu tài khoản nhận tiền mặc định CN01.',
109:'Trả đúng tài khoản nhận tiền của chi nhánh đã chọn.',
110:'Lưu tài khoản mới; QR của đơn mới dùng tài khoản này.',
111:'Trả đúng đường dẫn ảnh QR mặc định CN01.',
112:'Lưu đường dẫn QR mới cho CN01.',
113:'Lưu ảnh QR mới; mở được ảnh công khai của CN01.',
114:'Trả đúng đường dẫn QR của chi nhánh đã chọn.',
115:'Cập nhật QR chi nhánh đã chọn; chi nhánh khác giữ nguyên.',
116:'Lưu ảnh QR mới cho đúng chi nhánh; ảnh mở được.',
117:'Trả đúng mức VAT đang cấu hình trong hệ thống.',
118:'VAT 8%: đơn mới 100.000đ tính 8.000đ thuế.',
119:'Tạo ca đúng tên, giờ bắt đầu và giờ kết thúc.',
120:'Chỉ hiện ca thuộc chi nhánh đã chọn.',
121:'Lưu đúng nhân viên, ca và ngày làm việc.',
122:'Bỏ phân công; không xóa ca hoặc nhân viên.',
123:'Hiện đúng lịch của chi nhánh trong khoảng ngày đã chọn.',
124:'Chỉ hiện lịch làm của người đang đăng nhập.',
125:'Ghi nhận giờ vào; chưa ghi giờ ra.',
126:'Ghi giờ ra; giữ giờ vào và tính đúng thời gian làm.',
127:'90 phút, 30.000đ/giờ: 1,5 giờ công, lương 45.000đ.',
128:'Trả đầy đủ các phần nội dung website đã lưu.',
147:'Thêm nhân viên đúng vai trò, chi nhánh và lương.',
148:'Trả đúng hồ sơ nhân viên; không lộ mật khẩu.',
149:'Lưu tên, liên hệ, vai trò và lương mới.',
150:'Chuyển nhân viên sang nghỉ việc; không cho đăng nhập.',
151:'Chỉ hiện nhân viên còn làm việc tại chi nhánh đã chọn.',
152:'Trả nhân viên khớp tên; không phân biệt hoa thường.',
153:'Nhân viên dùng được mật khẩu mới; mật khẩu cũ bị từ chối.',
154:'Hiện đúng bàn, sức chứa và trạng thái của chi nhánh.',
155:'Chỉ liệt kê khu vực thuộc chi nhánh đã chọn.',
156:'Thêm khu vực mới; chưa tự tạo bàn.',
157:'Đổi tên khu vực; giữ các bàn đang thuộc khu vực.',
158:'Xóa khu vực trống; không ảnh hưởng khu vực khác.',
159:'Thêm bàn trống với sức chứa 4 và mã QR riêng.',
160:'Lưu tên và sức chứa mới; giữ khu vực và mã QR.',
161:'Xóa bàn chưa có đơn; không ảnh hưởng bàn khác.'
};

// Mỗi dòng: mã gốc | tình huống ngắn | kết quả mong đợi ngắn.
const specialText = `
434|Thêm nhân viên với tên đăng nhập đã tồn tại.|Báo trùng tên đăng nhập; không tạo nhân viên.
435|Thêm nhân viên với email đã tồn tại.|Báo trùng email; không tạo nhân viên.
436|Quản lý chi nhánh tạo tài khoản ADMIN.|Từ chối; không tạo tài khoản quản trị.
437|Quản lý tạo nhân viên cho chi nhánh khác.|Từ chối; không tạo nhân viên ngoài chi nhánh.
438|Quản lý sửa vai trò của mình thành ADMIN.|Từ chối; giữ vai trò quản lý chi nhánh.
439|Nhân viên xem hồ sơ của đồng nghiệp.|Từ chối; không lộ thông tin cá nhân và lương.
440|Thêm chi nhánh với mã đã tồn tại.|Báo trùng mã; không tạo thêm chi nhánh.
441|Quản lý sửa thông tin chi nhánh khác.|Từ chối; thông tin chi nhánh kia không đổi.
442|Thêm bàn trùng tên ở khu vực khác trong cùng chi nhánh.|Báo trùng tên; không tạo bàn.
443|Thêm bàn trùng tên nhưng ở chi nhánh khác.|Tạo bàn thành công.
444|Xóa khu vực vẫn còn bàn.|Từ chối; yêu cầu xóa bàn trước.
445|Xóa bàn đã có lịch sử đơn hàng.|Từ chối; giữ bàn và lịch sử đơn.
446|Thêm món với mã đã tồn tại.|Báo trùng mã; không tạo món.
447|Xóa giá riêng của món tại chi nhánh.|Dùng lại giá chung; đơn cũ giữ nguyên giá.
448|Đặt giá riêng của món bằng 0đ.|Lưu giá 0đ; đơn mới tính đúng giá này.
449|Tạo đơn có món đã ngừng bán.|Từ chối; không tạo đơn.
450|Gọi món không được bán tại chi nhánh.|Từ chối; không tạo đơn.
451|Sửa tên món và không gửi giá mới.|Đổi tên; giữ nguyên giá, ảnh và đơn vị cũ.
452|Tạo đơn ăn tại chỗ nhưng không chọn bàn.|Yêu cầu chọn bàn; không tạo đơn.
453|Tạo đơn tại bàn của chi nhánh khác.|Từ chối; không tạo đơn sai chi nhánh.
454|Tạo đơn ở chi nhánh ngừng hoạt động.|Từ chối nhận đơn.
455|Tạo đơn với khách hàng không tồn tại.|Báo không tìm thấy khách; không tạo đơn.
456|Tạo đơn mang về khi bếp đạt 100% tải.|Báo bếp quá tải; không nhận đơn mang về.
457|Tạo đơn ăn tại chỗ khi bếp đạt 100% tải.|Vẫn nhận đơn cho khách tại bàn.
458|Gửi đơn với giá món 1đ trong khi giá niêm yết là 50.000đ.|Hệ thống tính theo giá 50.000đ.
459|Gọi thêm món vào đơn đã thanh toán.|Từ chối; giữ nguyên món và tổng tiền.
460|Gọi thêm món vào đơn đã hoàn tất.|Từ chối; không mở lại đơn cũ.
461|Phục vụ hủy trực tiếp món đang nấu.|Từ chối; cần gửi yêu cầu hủy cho bếp.
462|Hủy món đã phục vụ.|Từ chối; giữ nguyên món và tổng tiền.
463|Gửi yêu cầu bếp duyệt hủy món còn chờ nấu.|Từ chối; món chờ nấu dùng thao tác hủy trực tiếp.
464|Bếp chọn Làm lại cho món đang chờ duyệt hủy.|Hủy dòng cũ, tạo dòng làm lại; tổng tiền không tăng.
465|Bếp chọn Khách vẫn trả cho yêu cầu hủy món.|Món sẵn sàng phục vụ; giữ nguyên tiền phải trả.
466|Hoàn tất đơn khi vẫn còn món trong bếp.|Từ chối; đơn vẫn mở, bàn vẫn có khách.
467|Hoàn tất đơn đã phục vụ hết nhưng chưa thanh toán.|Yêu cầu thanh toán trước khi hoàn tất.
468|Hai đầu bếp cùng nhấn Bắt đầu cho một món.|Chỉ một lần thành công; nguyên liệu chỉ trừ một lần.
469|Đánh dấu Xong cho món chưa bắt đầu nấu.|Từ chối; món vẫn chờ nấu.
470|Đánh dấu Đã phục vụ cho món đang nấu.|Từ chối; món phải nấu xong trước.
471|Bắt đầu nấu đơn web chưa thanh toán.|Từ chối; không trừ nguyên liệu.
472|Đầu bếp xem hàng đợi của chi nhánh khác.|Từ chối; không lộ món của chi nhánh khác.
473|Kiểm tra bếp ở mức tải 69%.|Bếp bình thường; vẫn nhận đơn mang về.
474|Kiểm tra bếp ở mức tải 100%.|Bếp quá tải; tạm dừng nhận đơn mang về.
475|Ước lượng chờ khi còn 10 phần, tốc độ 5 phần/5 phút.|Thời gian chờ dự kiến là 10 phút.
476|Khách đưa thiếu 1đ so với tổng tiền.|Báo thiếu tiền; chưa ghi nhận thanh toán.
477|Khách đưa đúng 108.000đ cho đơn 108.000đ.|Thanh toán thành công; tiền thối bằng 0đ.
478|Hai nhân viên cùng thanh toán một đơn.|Chỉ ghi nhận một giao dịch; lần còn lại báo đã thanh toán.
479|Chọn chuyển khoản cho đơn POS chỉ hỗ trợ tiền mặt.|Báo phương thức không được hỗ trợ.
480|Hoàn tiền lần hai cho giao dịch đã hoàn.|Từ chối; không hoàn tiền hoặc trừ điểm lần nữa.
481|Gửi thông báo SePay với khóa xác thực sai.|Từ chối; trạng thái thanh toán không đổi.
482|SePay gửi giao dịch tiền ra.|Không ghi nhận thu tiền cho đơn hàng.
483|SePay báo tiền về ít hơn tổng đơn.|Đơn tiếp tục chờ thanh toán.
484|SePay báo tiền vào tài khoản của chi nhánh khác.|Không xác nhận thanh toán cho đơn hiện tại.
485|SePay gửi lặp thông báo đã thanh toán.|Chỉ có một giao dịch và một lần gửi món xuống bếp.
486|Thêm mã khuyến mãi trùng mã cũ nhưng khác hoa thường.|Báo trùng mã; không tạo khuyến mãi.
487|Tạo khuyến mãi giảm 101%.|Báo tỷ lệ giảm không được vượt 100%.
488|Đặt thời gian kết thúc khuyến mãi bằng thời gian bắt đầu.|Báo thời gian kết thúc phải sau thời gian bắt đầu.
489|Sửa mã nhận diện của khuyến mãi đã tạo.|Từ chối; giữ mã cũ.
490|Áp dụng mã khuyến mãi đã hết hạn.|Báo mã hết hạn; không giảm tiền.
491|Áp mã cho đơn thấp hơn mức tối thiểu 1đ.|Không áp dụng mã; không trừ lượt sử dụng.
492|Giảm cố định 120.000đ cho đơn 100.000đ.|Chỉ giảm 100.000đ; tổng phải trả bằng 0đ.
493|Hai đơn cùng dùng lượt cuối của mã khuyến mãi.|Chỉ một đơn dùng được mã; không vượt giới hạn lượt.
494|Dùng điểm nhưng chưa chọn khách hàng.|Yêu cầu chọn khách; không tạo đơn.
495|Dùng 6 điểm khi khách chỉ có 5 điểm.|Báo không đủ điểm; giữ nguyên số dư.
496|Dùng số điểm có giá trị lớn hơn tổng đơn.|Từ chối; không để tổng tiền âm.
497|Đơn 100.000đ, giảm mã 10.000đ, điểm 5.000đ, VAT 8%.|VAT 6.800đ; tổng phải trả 91.800đ.
498|Hủy đơn đã dùng 5 điểm và một lượt mã.|Hoàn 5 điểm và lượt mã đã sử dụng.
499|Hoàn đơn đã cộng 10 điểm, khách chỉ còn 3 điểm.|Thu hồi 3 điểm; số dư về 0, không âm.
500|Mở đường dẫn gọi món bằng QR không tồn tại.|Báo không tìm thấy bàn; không lộ bàn khác.
501|Khách quét QR gọi thêm khi bàn còn hóa đơn mở.|Thêm vào hóa đơn hiện tại; cập nhật tổng tiền.
502|Khách gọi món bằng QR sau khi hóa đơn cũ đã trả tiền.|Tạo hóa đơn mới; giữ hóa đơn và thanh toán cũ.
503|Hai khách cùng bàn gửi món đồng thời.|Ghi đủ món vào một hóa đơn mở; không mất món.
504|Chọn chuyển khoản khi chưa cấu hình ngân hàng hoặc QR.|Báo không hỗ trợ; không tạo đơn chờ thanh toán.
505|Mở đường dẫn theo dõi đơn không tồn tại.|Báo không tìm thấy; không lộ thông tin đơn khác.
506|Báo đã chuyển khoản cho đơn chọn tiền mặt.|Từ chối; đơn chưa được xác nhận thanh toán.
507|Khách nhấn Đã chuyển khoản lần thứ hai.|Giữ thời điểm báo đầu tiên; không tự xác nhận đã trả tiền.
508|Đăng ký thông báo bằng địa chỉ nội bộ 127.0.0.1.|Từ chối địa chỉ; không gửi yêu cầu tới mạng nội bộ.
509|Đăng ký thông báo bằng tên miền giả nhà cung cấp push.|Từ chối; không lưu địa chỉ thông báo.
510|Đăng ký lại thông báo cho cùng đơn và địa chỉ.|Cập nhật đăng ký cũ; không tạo bản trùng.
511|Hủy đơn mà khách đã báo chuyển khoản.|Đơn đã hủy xuất hiện trong danh sách cần hoàn tiền.
512|Nhân viên kho sửa tồn của chi nhánh khác.|Từ chối; tồn kho chi nhánh kia không đổi.
513|Nhập tồn cho nguyên liệu mới nhưng thiếu đơn vị.|Báo thiếu đơn vị; không tạo nguyên liệu hoặc tồn.
514|Nhập tên nguyên liệu khác hoa thường và thừa khoảng trắng.|Nhận đúng nguyên liệu cũ; không tạo trùng.
515|Nhập kiểm kê bằng đúng số tồn hiện tại.|Tồn giữ nguyên; không sinh điều chỉnh thừa.
516|Nhập file có dòng đầu hợp lệ, dòng sau thiếu đơn vị mới.|Báo lỗi; không lưu một phần file.
517|Lưu công thức với danh sách nguyên liệu rỗng.|Xóa các dòng công thức; không thay tồn kho.
518|Lưu công thức có cùng nguyên liệu hai lần.|Báo trùng nguyên liệu; giữ công thức cũ.
519|Lưu công thức chứa nguyên liệu không tồn tại.|Báo không tìm thấy; giữ công thức cũ.
520|Bắt đầu nấu cần 0,4 kg khi kho còn 0,1 kg.|Hiện trạng mã nguồn: tồn -0,3 kg; cần xác nhận quy tắc kho âm.
521|Đặt 2 phần món làm sẵn trong khi chỉ còn 1 phần.|Báo không đủ món; không tạo đơn.
522|Lập phiếu nhập từ nhà cung cấp đã ngừng hoạt động.|Từ chối; không tạo phiếu nhập.
523|Lập phiếu nhập có cùng nguyên liệu hai lần.|Báo trùng nguyên liệu; không tạo phiếu.
524|Nhận hàng khi phiếu vẫn còn ở trạng thái nháp.|Từ chối; kho chưa tăng.
525|Nhận toàn bộ 10 kg đã đặt, giá 20.000đ/kg.|Tồn từ 10 lên 20 kg; phiếu nhận đủ, tổng 200.000đ.
526|Xác nhận số lượng thực nhận bằng 0.|Phiếu đã nhận, tổng 0đ; tồn kho không tăng.
527|Nhận hàng với dòng nguyên liệu thuộc phiếu khác.|Từ chối; phiếu và tồn kho không đổi.
528|Nhận hàng lần hai cho phiếu đã nhận.|Từ chối; không cộng kho lần nữa.
529|Hủy phiếu nhập đã nhận hàng.|Từ chối; giữ phiếu và tồn kho.
530|Xác nhận lần hai một lượt đặt bàn đã xác nhận.|Từ chối; giữ thông tin đặt bàn.
531|Hủy lần hai một lượt đặt bàn đã hủy.|Từ chối; không thay dữ liệu lần nữa.
532|Xem đặt bàn của chi nhánh khác bằng tài khoản quản lý.|Từ chối; không lộ tên và điện thoại khách.
533|Đặt thêm để khung giờ đạt đúng 40 khách.|Đặt thành công; khung giờ chuyển hết chỗ.
534|Khung giờ có 37 khách, đặt thêm 4 khách.|Từ chối vì vượt 40 khách; giữ 37 khách.
535|Hủy đặt bàn duy nhất trong khung giờ.|Số khách đã đặt về 0; khung giờ còn chỗ.
536|Xem khung 18:00 đã đầy khi 18:30 còn chỗ.|Báo hết chỗ và gợi ý 18:30.
537|Xem khung 21:30 đã đầy, không còn khung sau.|Báo hết chỗ; không gợi ý giờ ngoài danh sách.
538|Đặt 4 khách đúng 18:30 rồi xem hai khung 18:00 và 18:30.|Cần xác nhận cách tính biên giờ; ghi nhận nếu 4 khách bị đếm hai lần.
539|Đặt bàn ngoài các khung giờ đang công bố.|Cần xác nhận quy tắc giờ mở cửa; ghi nhận việc hệ thống nhận đơn.
540|Tạo ca từ 18:00 đến 02:00 hôm sau.|Tạo thành công; hiểu giờ kết thúc thuộc ngày hôm sau.
541|Tạo ca có giờ bắt đầu bằng giờ kết thúc.|Báo giờ ca không hợp lệ; không tạo ca.
542|Phân ca cho nhân viên thuộc chi nhánh khác.|Từ chối; không tạo phân công.
543|Phân cùng nhân viên vào cùng ca và ngày lần thứ hai.|Báo trùng phân công; chỉ có một lịch.
544|Chấm công vào sớm hơn giờ bắt đầu 31 phút.|Từ chối; chưa ghi giờ vào.
545|Chấm công vào sớm đúng 30 phút.|Chấp nhận và ghi giờ vào.
546|Chấm công ra khi chưa chấm công vào.|Yêu cầu chấm công vào trước.
547|Xem lịch làm trong khoảng 63 ngày.|Báo khoảng ngày vượt giới hạn cho phép.
548|Lưu ngân hàng nhưng bỏ trống số tài khoản.|Báo thiếu số tài khoản; giữ cấu hình cũ.
549|Xóa đường dẫn ảnh QR chuyển khoản.|Gỡ QR; không cho chọn chuyển khoản khi thiếu QR cần thiết.
550|Tải tệp không phải ảnh nhưng đổi đuôi thành .png.|Báo tệp không hợp lệ; không lưu ảnh.
557|Mở đường dẫn không tồn tại trên website.|Hiện trang không tìm thấy và đường dẫn đã mở.
558|Dùng bàn phím mở rồi đóng bộ chọn chi nhánh.|Mở, đóng được; không mất vị trí điều khiển bằng bàn phím.
559|Hiển thị thư viện có ảnh trùng URL và thứ tự khác nhau.|Mỗi URL chỉ hiện một lần; ảnh xếp đúng thứ tự.
560|Mở website khi thư viện ảnh chưa có dữ liệu.|Không tự thêm ảnh; không tạo khoảng trống thừa.
561|Ẩn một phần nội dung trong cấu hình website.|Phần đã ẩn không xuất hiện trên trang công khai.
562|Mở trang chi nhánh thiếu danh sách ảnh hoặc giờ tùy chọn.|Vẫn hiện tên, địa chỉ; trang không bị lỗi.
563|Kiểm tra URL ảnh Cloudinary thật và tên miền giả.|Chỉ chấp nhận đúng tên miền Cloudinary qua HTTPS.
564|Hiển thị địa chỉ đã có tên thành phố Hà Nội.|Tên Hà Nội chỉ xuất hiện một lần.
565|Mở trang đặt bàn bằng đường dẫn riêng của chi nhánh.|Chọn sẵn đúng chi nhánh và tải khung giờ tương ứng.
566|Điền đủ thông tin và gửi đặt bàn trên website.|Gửi đúng thông tin; hiện mã đặt bàn nhận từ hệ thống.
567|Gửi đặt bàn khi chưa chọn giờ.|Yêu cầu chọn giờ; chưa gửi yêu cầu đặt bàn.
568|Chọn giờ rồi đổi sang chi nhánh khác.|Xóa giờ đã chọn; tải giờ của chi nhánh mới.
569|Mở đặt mang về bằng đường dẫn riêng của chi nhánh.|Hiện ngay thực đơn đúng chi nhánh.
570|Nhấn gửi gọi món QR khi giỏ chưa có món.|Không cho gửi; không tạo đơn rỗng.
571|Nhấn gửi gọi món QR nhiều lần khi đang chờ.|Chỉ gửi một yêu cầu; nút bị khóa trong lúc chờ.
572|Mở POS rồi nhấn Thêm món.|Ban đầu hiện sơ đồ bàn; sau thao tác mới mở thực đơn.
573|Chọn hai món rồi gửi cùng một lần tại POS.|Gửi chung một đơn, đủ hai dòng món.
574|Bàn có cả món đang nấu và món đã xong.|Thẻ bàn ưu tiên báo có món cần phục vụ.
575|Xem bàn đã đặt trước và bàn đang dọn.|Hiện hai trạng thái riêng; không hiển thị như bàn trống.
576|Tìm món bằng tiếng Việt khi món đang hết hàng.|Tìm đúng món; vẫn giữ nhãn hết hàng và chặn gọi món.
577|Món đã xong nhưng chờ phục vụ quá 10 phút.|Hiện cảnh báo chờ phục vụ trên đúng bàn.
578|Nhập 120.000đ cho đơn 108.000đ trên POS.|Hiện tiền thối 12.000đ; chỉ ghi một thanh toán.
579|Mở QR của đơn chuyển khoản chưa được xác nhận.|Đơn vẫn chờ thanh toán; không tự hoàn tất đơn.
580|Tạo mang về bị báo quá tải rồi chọn bàn ăn tại chỗ.|Hiện lỗi mang về; vẫn thao tác bàn tại chỗ được.
581|Nhập lý do rồi gửi yêu cầu hủy một món.|Gửi đúng món và lý do; không hủy toàn bộ đơn.
582|Đơn đã thanh toán còn món sẵn sàng nhưng chưa phục vụ.|Chặn hoàn tất; cho phép sau khi phục vụ hết món.
583|Xem phiếu bếp có hai món số lượng 2 và 3, ghi chú riêng.|Tổng 5 phần; ghi chú đúng từng món.
584|Nhấn Xong hai lần nhanh cho cùng món trong bếp.|Chỉ gửi một yêu cầu trong lúc chờ xử lý.
585|Ngắt rồi nối lại kết nối cập nhật bếp.|Hiện trạng thái kết nối; tải lại danh sách khi khôi phục.
586|Có đồng thời món chờ nấu và yêu cầu hủy.|Hiển thị đủ hai danh sách; không che mất món chờ nấu.
587|Xem phiếu bếp của đơn mang về.|Hiện mã đơn riêng; không gán nhầm tên bàn.
588|Đang sửa chi nhánh A rồi chọn chi nhánh B.|Biểu mẫu hiển thị dữ liệu B; không giữ nhầm dữ liệu A.
589|Quản lý chi nhánh mở trang sửa nội dung website.|Chỉ hiện nội dung được phép sửa của chi nhánh.
590|Đặt một ngày mở cửa nhưng thiếu giờ mở hoặc giờ đóng.|Báo thiếu giờ; không lưu lịch chưa đủ.
591|Lưu lịch mở cửa đủ 7 ngày trong tuần.|Lưu cả tuần một lần; dữ liệu đúng từng ngày.
592|Từ trợ lý chuyển sang hỗ trợ và gửi thông tin khách.|Giữ nội dung hỏi; tạo yêu cầu và hiện mã hỗ trợ.
593|Tải lại trang hỗ trợ trong cùng phiên trình duyệt.|Mở lại đúng hội thoại; không tạo yêu cầu mới.
594|Gửi tin nhắn hỗ trợ chỉ có khoảng trắng.|Không gửi; nút gửi bị vô hiệu hóa.
595|Gửi tin hỗ trợ gặp lỗi kết nối.|Báo lỗi; giữ nội dung để gửi lại.
596|Lọc hộp thư hỗ trợ theo trạng thái và từ khóa.|Chỉ hiện yêu cầu khớp cả hai điều kiện.
597|Mở yêu cầu hỗ trợ đã đóng.|Không cho trả lời; có thao tác mở lại.
598|Nhân viên trả lời một yêu cầu trong hộp thư hỗ trợ.|Tin nhắn vào đúng hội thoại; xóa ô nhập sau khi gửi.
599|Gửi lời chào cho trợ lý trên website.|Hiện lời chào; không cần gọi dịch vụ AI.
600|Gửi lại câu hỏi khi trợ lý đang trả lời.|Chỉ gửi một lần; hiển thị trạng thái đang chờ.
601|Nhấn Enter khi đang hoàn tất bộ gõ tiếng Việt.|Không gửi câu hỏi hoặc xóa nội dung đang gõ.
602|Trợ lý gặp lỗi dịch vụ 503.|Báo trợ lý tạm nghỉ; gợi ý liên hệ hỗ trợ.
603|Chuyển câu hỏi chưa giải quyết từ trợ lý sang hỗ trợ.|Giữ câu hỏi và câu trả lời; mở trang hỗ trợ.
604|Mở bếp rồi nhấn xem dự báo bằng tài khoản quản lý.|Chỉ tải dự báo sau khi nhấn; hiện kết quả nhận được.
605|Thêm món mới rồi chọn chi nhánh phân phối.|Lưu món trước; phân phối đúng món vừa tạo.
606|Gán đơn hàng vào chi nhánh không tồn tại trong CSDL.|Từ chối lưu; giữ liên kết chi nhánh cũ.
607|Gán dòng món vào mã món không tồn tại trong CSDL.|Từ chối lưu; giữ dòng món cũ.
608|Gán bàn vào khu vực không tồn tại trong CSDL.|Từ chối lưu; giữ khu vực cũ của bàn.
609|Gán công thức vào nguyên liệu không tồn tại trong CSDL.|Từ chối lưu; giữ công thức cũ.
610|Ghi hai nhân viên trùng tên đăng nhập trực tiếp vào CSDL.|CSDL từ chối bản trùng; tên đăng nhập là duy nhất.
611|Ghi hai nhân viên trùng email trực tiếp vào CSDL.|CSDL từ chối bản trùng; giữ email cũ.
612|Ghi hai chi nhánh trùng mã trực tiếp vào CSDL.|CSDL từ chối bản trùng; mỗi mã chỉ có một chi nhánh.
613|Ghi hai khách hàng trùng số điện thoại vào CSDL.|CSDL từ chối bản trùng; giữ dữ liệu cũ.
614|Ghi trùng tồn của cùng nguyên liệu tại cùng chi nhánh.|CSDL từ chối; chỉ có một dòng tồn cho mỗi cặp.
615|Ghi hai giá riêng cho cùng món tại cùng chi nhánh.|CSDL từ chối; chỉ giữ một giá riêng.
616|Ghi cùng nguyên liệu hai lần trong công thức ở CSDL.|CSDL từ chối dòng trùng; giữ công thức cũ.
617|Ghi hai thanh toán cho cùng đơn trực tiếp vào CSDL.|CSDL từ chối giao dịch thứ hai.
618|Ghi trùng bộ đếm mã đơn cùng chi nhánh, loại và ngày.|CSDL từ chối bản trùng; giữ bộ đếm cũ.
619|Xóa đơn thử không có món, chỉ có đăng ký thông báo.|Đăng ký thông báo đi kèm được xóa theo đơn.
620|Lưu số lượng tồn 12,3456 vào trường có 3 số thập phân.|Lưu 12,346; không làm tròn thành số nguyên.
621|Ngừng bán món đã có trong đơn cũ.|Đơn cũ vẫn giữ tên món, số lượng và đơn giá.
622|Gán cùng mã QR cho hai bàn trong CSDL.|CSDL từ chối; mỗi bàn giữ mã QR riêng.
623|Ghi vai trò CASHIER cũ sau khi đã gộp sang WAITER.|CSDL từ chối vai trò cũ; dùng vai trò WAITER.
624|Lưu trạng thái chờ duyệt hủy món vào CSDL.|Mong đợi lưu được; cần kiểm tra ràng buộc CSDL hỗ trợ trạng thái.
625|Lưu nội dung ảnh bìa website có chữ tiếng Việt và ký tự đặc biệt.|Đọc lại đủ nội dung, không sai ký tự hoặc mất trường.
626|100 người dùng đồng thời xem thực đơn công khai.|Mục tiêu đề xuất: p95 ≤ 1 giây, lỗi < 1%; đủ dữ liệu món.
627|Nhiều chi nhánh đồng thời tạo đơn giờ cao điểm.|Không trùng mã, không mất món; mục tiêu p95 ≤ 1,5 giây.
628|Tải hàng đợi bếp có 1.000 dòng món.|Đủ món, đúng thứ tự; mục tiêu p95 ≤ 1,5 giây.
629|Xem báo cáo tổng hợp với dữ liệu thử của 9 chi nhánh.|Tổng tiền, đơn đúng; mục tiêu p95 ≤ 1,5 giây.
630|Nhập file kiểm kê có 2.000 dòng hợp lệ.|Lưu đủ 2.000 dòng; mục tiêu đề xuất ≤ 10 giây.
631|Bếp từ dưới ngưỡng lên 100% tải rồi giảm xuống.|Tạm dừng mang về khi đầy; nhận lại khi tải giảm.
632|Gọi một món bằng QR trên Chrome rồi tải lại trang.|Đơn được tạo; vẫn thấy món và đúng tổng tiền.
633|Gọi một món bằng QR trên Edge rồi tải lại trang.|Đơn được tạo; vẫn thấy món và đúng tổng tiền.
634|Gọi một món bằng QR trên Firefox rồi tải lại trang.|Đơn được tạo; vẫn thấy món và đúng tổng tiền.
635|Mở trang công khai trên màn hình 390 × 844.|Không tràn ngang; chữ, nút và hộp thoại không chồng nhau.
636|Mở POS trên máy tính bảng 1024 × 768 và xoay màn hình.|Giữ giỏ hàng; thấy tổng tiền và nút xác nhận.
637|Gọi món, nấu, phục vụ, thu 120.000đ cho đơn 108.000đ, đóng bàn.|Thối 12.000đ; đơn hoàn tất, bàn trống; kho và điểm cập nhật đúng.
638|Khách quét QR gọi món hai lần rồi thanh toán và đóng bàn.|Một hóa đơn đủ hai lượt món; bàn trống sau hoàn tất.
639|Đặt mang về tiền mặt, thu tiền rồi nấu và theo dõi món.|Chỉ vào bếp sau trả tiền; trang theo dõi cập nhật món xong.
640|Đặt mang về chuyển khoản và nhận thông báo thanh toán thử.|Một giao dịch; đơn vào bếp; thông báo lặp không thu trùng.
641|Kho có 10 kg; nhận thêm 10 kg rồi nấu hết 0,4 kg.|Tồn cuối 19,6 kg; lịch sử nhập và xuất khớp.
642|Chấm ca 18:00–02:00 hôm sau, lương 30.000đ/giờ.|Tính 8 giờ làm, lương 240.000đ.
644|Mở website khi API nội dung công khai chưa có ở backend.|Báo lỗi hoặc dùng nội dung dự phòng; không trắng trang.
645|Mở CMS khi backend chưa có API tương ứng.|Hiện lỗi tải nội dung; không báo lưu thành công giả.
646|Gửi trợ lý hoặc yêu cầu hỗ trợ khi API chưa có ở backend.|Hiện lỗi; không tạo câu trả lời hoặc mã hỗ trợ giả.
647|Từ giao diện bếp đánh dấu Xong ngay khi món còn chờ nấu.|Hiện lỗi do chưa bắt đầu nấu; không tự đổi trạng thái.
650|Gửi dữ liệu đơn sai định dạng hoặc sai loại đơn.|Báo dữ liệu không hợp lệ; không tạo đơn, không lộ lỗi nội bộ.
`;
const specials = Object.fromEntries(specialText.trim().split('\n').map(line=>{const [id,description,expected]=line.split('|');return [Number(id),{description,expected}]}));
module.exports={auth,positive,specials};
