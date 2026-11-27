param(
    [Parameter(Mandatory)] [string]$DesignPath,
    [Parameter(Mandatory)] [string]$ReportPath,
    [string]$DataPath = 'D:\SAVORIS\report-work\qa\final.json'
)
$ErrorActionPreference = 'Stop'
$cases = Get-Content $DataPath -Raw -Encoding UTF8 | ConvertFrom-Json
$members = @(
    @{ Name = 'Nguyễn Trung Tâm'; Role = 'Leader' },
    @{ Name = 'Nguyễn Xuân Đạt'; Role = 'Thành viên' },
    @{ Name = 'Vũ Hoàng Dương'; Role = 'Thành viên' },
    @{ Name = 'Phùng Anh Tuấn'; Role = 'Thành viên' },
    @{ Name = 'Phạm Quốc Cường'; Role = 'Thành viên' }
)
function Set-V($target, $value) { [void][System.__ComObject].InvokeMember('Value2', [Reflection.BindingFlags]::SetProperty, $null, $target, @(, $value)) }
function Set-T($cell, $value) { $cell.NumberFormat = '@'; Set-V $cell ([string]$value) }
function Set-Date($cell, [string]$ddmmyyyy) { $p = $ddmmyyyy.Split('/'); $cell.Formula = "=DATE($([int]$p[2]),$([int]$p[1]),$([int]$p[0]))"; $cell.NumberFormat = 'dd/mm/yyyy' }

$modules = [System.Collections.Generic.List[object]]::new()
foreach ($c in $cases) {
    $m = $modules | Where-Object { $_.Title -eq $c.mod } | Select-Object -First 1
    if (-not $m) { $m = [pscustomobject]@{ Title = $c.mod; Name = ($c.mod -replace '^\d+\.\s*', ''); Member = $c.member; Cases = [System.Collections.Generic.List[object]]::new() }; $modules.Add($m) }
    $m.Cases.Add($c)
}
$count = @{}; foreach ($r in 'Pass', 'Fail', 'N/A') { $count[$r] = @($cases | Where-Object { $_.result -eq $r }).Count }

$xl = New-Object -ComObject Excel.Application
$xl.Visible = $false; $xl.DisplayAlerts = $false; $xl.ScreenUpdating = $false
try {
    # =================================================================== TESTDESIGN
    $db = $xl.Workbooks.Open($DesignPath)
    foreach ($mb in $members) {
        $ws = $db.Worksheets.Item($mb.Name)
        $fontName = $ws.Range('E2').Font.Name; $fontSize = $ws.Range('E2').Font.Size
        $body = $ws.Range('A2:G400'); $body.UnMerge(); $body.Clear() | Out-Null
        $rows = @($cases | Where-Object { $_.member -eq $mb.Name })
        $r = 2; $groups = @{ A = @(); B = @(); C = @() }; $prev = @{ A = $null; B = $null; C = $null }; $start = @{ A = 2; B = 2; C = 2 }
        foreach ($c in $rows) {
            $keys = @{ A = $c.mod; B = "$($c.mod)|$($c.sub)"; C = "$($c.mod)|$($c.sub)|$($c.kind)" }
            foreach ($k in 'A', 'B', 'C') {
                if ($keys[$k] -ne $prev[$k]) { if ($prev[$k]) { $groups[$k] += , @($start[$k], ($r - 1)) }; $prev[$k] = $keys[$k]; $start[$k] = $r
                    $val = @{ A = $c.mod; B = $c.sub; C = $c.kind }[$k]; Set-T $ws.Range("$k$r") $val }
            }
            Set-T $ws.Range("D$r") $c.id; Set-T $ws.Range("E$r") $c.desc; Set-T $ws.Range("F$r") $c.type; Set-T $ws.Range("G$r") $c.expected
            $r++
        }
        foreach ($k in 'A', 'B', 'C') { $groups[$k] += , @($start[$k], ($r - 1)) }
        $last = $r - 1
        $rng = $ws.Range("A2:G$last"); $rng.Font.Name = $fontName; $rng.Font.Size = $fontSize; $rng.WrapText = $true; $rng.VerticalAlignment = -4160; $rng.Borders.LineStyle = 1
        foreach ($k in 'A', 'B', 'C') { foreach ($g in $groups[$k]) { if ($g[1] -gt $g[0]) { $ws.Range("$k$($g[0]):$k$($g[1])").Merge() } ; $ws.Range("$k$($g[0])").VerticalAlignment = -4108 } }
        $ws.Range("A2:A$last").Font.Bold = $true
        $ws.Range("D2:D$last").HorizontalAlignment = -4108; $ws.Range("F2:F$last").HorizontalAlignment = -4108
        $ws.Rows("2:$last").AutoFit() | Out-Null
    }
    $pc = $db.Worksheets.Item('Phân công')
    $pc.Range('A1:E70').UnMerge(); $pc.Range('A11:E70').Clear() | Out-Null
    Set-V $pc.Range('A1') 'SAVORIS — PHÂN CÔNG 600 TESTCASE'
    Set-V $pc.Range('A2') '5 thành viên, mỗi người 120 testcase. Mỗi sheet mang tên thành viên là phần việc riêng của người đó.'
    $r = 5
    foreach ($mb in $members) {
        $mods = @($modules | Where-Object { $_.Member -eq $mb.Name })
        $ids = @($cases | Where-Object { $_.member -eq $mb.Name } | ForEach-Object { $_.id })
        Set-V $pc.Range("A$r") $mb.Name; Set-V $pc.Range("B$r") (($mods | ForEach-Object { $_.Name }) -join '; '); Set-V $pc.Range("C$r") $ids.Count; Set-T $pc.Range("D$r") $ids[0]; Set-T $pc.Range("E$r") $ids[-1]
        $r++
    }
    Set-V $pc.Range('A10') 'TỔNG'; Set-V $pc.Range('C10') $cases.Count
    $notes = @(
        'Ghi chú',
        'Mỗi dòng là một testcase theo mẫu 7 cột. "Success / Not success" là nhóm tình huống hợp lệ / không hợp lệ, không phải kết quả chạy.',
        'Bộ testcase được rà lại theo mã nguồn hiện tại (ngày 24/11/2026): hệ thống chỉ còn 4 vai trò ADMIN, MANAGER, STAFF, CHEF nên các case "nhân viên kho" cũ đã được viết lại theo vai trò thật.',
        'Đã bỏ các case của chức năng web chưa có hoặc chưa hoàn thiện: Hỗ trợ khách hàng & Trợ lý AI (giao diện có nhưng backend không có API), Dự báo bếp (thiếu API), cập nhật bếp thời gian thực (thiếu SSE), các case viết "cần xác nhận quy tắc".',
        'Cũng bỏ các case ghi thẳng vào cơ sở dữ liệu (không đi qua website) và vài case trùng lặp; bổ sung 8 case mới cho phần Nhật ký, Website và Gọi món QR để đủ 120 case/người.',
        "Kết quả thực thi: $($count['Pass']) Pass, $($count['Fail']) Fail, $($count['N/A']) N/A — chi tiết ở file 3. Template_TestReport.xlsx."
    )
    for ($i = 0; $i -lt $notes.Count; $i++) { Set-V $pc.Range("A$(12 + $i)") $notes[$i] }
    $pc.Range('A12').Font.Bold = $true
    $hr = 20
    Set-V $pc.Range("A$hr") 'CHI TIẾT SỐ LƯỢNG THEO CHỨC NĂNG'; $pc.Range("A$hr").Font.Bold = $true
    $pc.Range('A4:E4').Copy() | Out-Null; $pc.Range("A$($hr+1):E$($hr+1)").PasteSpecial(-4122) | Out-Null
    Set-V $pc.Range("A$($hr+1):E$($hr+1)") ([object[]]@('Thành viên', 'Chức năng', 'Số testcase', 'Mã đầu', 'Mã cuối'))
    $r = $hr + 2
    foreach ($m in $modules) { Set-V $pc.Range("A$r") $m.Member; Set-V $pc.Range("B$r") $m.Name; Set-V $pc.Range("C$r") $m.Cases.Count; Set-T $pc.Range("D$r") $m.Cases[0].id; Set-T $pc.Range("E$r") $m.Cases[$m.Cases.Count - 1].id; $r++ }
    $pc.Range("A$($hr+2):E$($r-1)").Borders.LineStyle = 1
    $pc.Range("A12:A17").WrapText = $false
    $pc.Activate(); $pc.Range('A1').Select() | Out-Null
    $db.Save(); $db.Close($true)

    # =================================================================== TESTREPORT
    $rb = $xl.Workbooks.Open($ReportPath)
    $tpl = $rb.Worksheets.Item('1. Tên Chức Năng Test'); $tr = $rb.Worksheets.Item('Test Report')
    $after = $tpl; $sheetNames = @{}
    foreach ($m in $modules) {
        $tpl.Copy([Type]::Missing, $after)
        $ws = $rb.Worksheets.Item([int]($after.Index + 1)); $after = $ws
        $name = $m.Title; if ($name.Length -gt 31) { $name = $name.Substring(0, 31).Trim() }
        $ws.Name = $name; $sheetNames[$m.Title] = $name
        Set-V $ws.Range('B2') $m.Title
        Set-V $ws.Range('B3') ('Kiểm thử chức năng ' + $m.Name + ': ' + ((@($m.Cases | ForEach-Object { $_.sub } | Select-Object -Unique)) -join '; ') + '.')
        Set-V $ws.Range('B4') $m.Member
        Set-Date $ws.Range('K5') $m.Cases[$m.Cases.Count - 1].date
        $body = $ws.Range('A9:L1004'); $body.UnMerge(); $body.Clear() | Out-Null; $body.Validation.Delete()
        $r = 9; $headers = @(); $cur = $null
        foreach ($c in $m.Cases) {
            if ($c.sub -ne $cur) { $cur = $c.sub; $headers += $r; Set-T $ws.Range("B$r") ("Check function - $cur"); $r++ }
            Set-T $ws.Range("A$r") $c.id; Set-T $ws.Range("B$r") "$($c.sub) - $($c.kind)"; Set-T $ws.Range("C$r") $c.desc
            if ($c.dep) { Set-T $ws.Range("D$r") $c.dep }
            Set-T $ws.Range("E$r") $c.steps; if ($c.data) { Set-T $ws.Range("F$r") $c.data }
            Set-T $ws.Range("G$r") $c.expected; Set-T $ws.Range("H$r") $c.actual; Set-T $ws.Range("I$r") $c.result
            Set-Date $ws.Range("J$r") $c.date; Set-T $ws.Range("K$r") $c.note; Set-T $ws.Range("L$r") $m.Member
            $r++
        }
        $last = $r - 1; $rng = $ws.Range("A9:L$last")
        $rng.Font.Name = 'Tahoma'; $rng.Font.Size = 10; $rng.WrapText = $true; $rng.VerticalAlignment = -4108; $rng.Borders.LineStyle = 1
        $ws.Range("A9:A$last").HorizontalAlignment = -4108; $ws.Range("I9:J$last").HorizontalAlignment = -4108
        foreach ($h in $headers) { $ws.Range("A${h}:L${h}").Interior.Color = 16777164; $ws.Range("A${h}:L${h}").Font.Bold = $true; $ws.Range("B${h}:C${h}").Merge() }
        $res = $ws.Range("I9:I$last"); $res.Validation.Add(3, 1, 1, '=$O$2:$O$5') | Out-Null
        foreach ($h in $headers) { $ws.Range("I$h").Validation.Delete() }
        $fc = $res.FormatConditions.Add(1, 3, '="Pass"'); $fc.Interior.Color = 13561798; $fc.Font.Color = 24832
        $fc = $res.FormatConditions.Add(1, 3, '="Fail"'); $fc.Interior.Color = 13551615; $fc.Font.Color = 393372
        $fc = $res.FormatConditions.Add(1, 3, '="N/A"'); $fc.Interior.Color = 14277081
        $ws.Rows("9:$last").AutoFit() | Out-Null
    }
    foreach ($nm in '1. Tên Chức Năng Test', '2. Tên Chức Năng Test', ',,,,,', 'Non Function') { $rb.Worksheets.Item($nm).Delete() }

    # ---- Cover
    $cv = $rb.Worksheets.Item('Cover (Tổng quan)')
    Set-V $cv.Range('C2') 'BÁO CÁO KIỂM THỬ — SAVORIS'; Set-V $cv.Range('I2') $null
    Set-V $cv.Range('C4') 'SAVORIS — Hệ thống quản lý chuỗi nhà hàng'; Set-V $cv.Range('C5') 'SAVORIS'; Set-V $cv.Range('C6') 'SAVORIS_TestReport_v1.1'
    Set-V $cv.Range('G4') 'Nhóm 5 (danh sách bên dưới) — MSSV: '
    Set-V $cv.Range('G5') 'Người phản biện: ………   Người phê duyệt: ………'
    Set-Date $cv.Range('G6') '24/11/2026'; $cv.Range('G6').HorizontalAlignment = -4131
    Set-V $cv.Range('G7') 'v1.1'
    Set-Date $cv.Range('B12') '23/11/2026'; Set-T $cv.Range('C12') '1.0'; Set-V $cv.Range('D12') 'Toàn bộ'; Set-V $cv.Range('E12') 'A'
    Set-V $cv.Range('F12') 'Lập bộ test case từ mã nguồn SAVORIS'; Set-V $cv.Range('G12') '2. Template_Testdesign_KTVDBCLM.xlsx'
    Set-Date $cv.Range('B13') '24/11/2026'; Set-T $cv.Range('C13') '1.1'; Set-V $cv.Range('D13') 'Toàn bộ'; Set-V $cv.Range('E13') 'M'
    Set-V $cv.Range('F13') 'Rà lại còn 600 case (bỏ chức năng chưa có), chạy toàn bộ trên môi trường QA và ghi kết quả'
    Set-V $cv.Range('G13') '1. Template_Testplan_KTVDBCLPM.docx; 2. Template_Testdesign_KTVDBCLM.xlsx'
    Set-V $cv.Range('H12') 'A: Thêm  ·  D: Xóa  ·  M: Sửa'; Set-V $cv.Range('H13') $null; Set-V $cv.Range('E14') $null; Set-V $cv.Range('E15') $null
    $cv.Range('B12:G13').WrapText = $true; $cv.Rows('12:13').AutoFit() | Out-Null
    Set-V $cv.Range('C17') 5
    $r = 20
    foreach ($mb in $members) {
        $mods = ($modules | Where-Object { $_.Member -eq $mb.Name } | ForEach-Object { $_.Name }) -join ', '
        Set-V $cv.Range("B$r") ($r - 19); Set-V $cv.Range("C$r") $mb.Name; Set-V $cv.Range("F$r") "$($mb.Role) — $mods (120 TC)"; $cv.Range("F$r").WrapText = $true; $r++
    }
    $cv.Range('B25:G25').ClearContents() | Out-Null; $cv.Rows('20:24').AutoFit() | Out-Null

    # ---- Test case List
    $tl = $rb.Worksheets.Item('Test case List (DS Test Case)')
    $tl.Range('D3').Formula = "='Cover (Tổng quan)'!C4"; $tl.Range('D4').Formula = "='Cover (Tổng quan)'!C5"
    Set-V $tl.Range('D5') 'Môi trường QA dựng riêng trên máy nhóm: backend Java 17 + Spring Boot (cổng 8080, /api/v1), PostgreSQL 17 chạy bằng Docker, frontend React 19 + Vite (cổng 5173); trình duyệt Chrome và Edge (chạy tự động bằng Playwright); tài khoản thử admin, manager.cn01…04, staff1/2.cn01…04, chef.cn01…04 (mật khẩu savoris123). Dữ liệu món, bàn, khách, nguyên liệu được tạo trong lúc chạy test.'
    $tl.Range('D5').WrapText = $true; $tl.Rows(5).RowHeight = 75
    foreach ($h in @($tl.Hyperlinks)) { $h.Delete() }
    $tl.Range('B9:F40').UnMerge(); $tl.Range('B9:F40').ClearContents() | Out-Null
    $tl.Range('B9:F9').Copy() | Out-Null; $tl.Range("B10:F$(8 + $modules.Count)").PasteSpecial(-4122) | Out-Null
    $r = 9
    foreach ($m in $modules) {
        $sn = $sheetNames[$m.Title]
        Set-V $tl.Range("B$r") ($r - 8); Set-V $tl.Range("C$r") $m.Name
        $tl.Hyperlinks.Add($tl.Range("D$r"), '', "'$sn'!A1", '', $sn) | Out-Null
        Set-V $tl.Range("E$r") ("$($m.Cases.Count) TC — " + ((@($m.Cases | ForEach-Object { $_.sub } | Select-Object -Unique)) -join '; '))
        $pre = if ($m.Name -in @('Gọi món qua QR', 'Mang về & Thông báo')) { 'Môi trường QA đang chạy; chi nhánh và bàn đang hoạt động; khách không cần đăng nhập.' } else { 'Môi trường QA đang chạy; đăng nhập đúng vai trò; có dữ liệu thử cần cho chức năng.' }
        Set-V $tl.Range("F$r") $pre; $r++
    }
    $tl.Range("B9:F$($r-1)").WrapText = $true; $tl.Range("B9:F$($r-1)").Borders.LineStyle = 1; $tl.Rows("9:$($r-1)").AutoFit() | Out-Null

    # ---- Test Report
    Set-V $tr.Range('C3') 'SAVORIS — Hệ thống quản lý chuỗi nhà hàng'; Set-V $tr.Range('C4') 'SAVORIS'
    $tr.Range('C5').Formula = '=C4&"_Test Report_v1.1"'
    Set-V $tr.Range('H3') ('Nhóm 5: ' + (($members | ForEach-Object { $_.Name }) -join ', ')); Set-V $tr.Range('H4') $null
    Set-Date $tr.Range('H5') '24/11/2026'
    $note = "Đợt kiểm thử 23–24/11/2026 trên môi trường QA riêng, gồm $($modules.Count) chức năng và $($cases.Count) test case (mỗi thành viên 120). Tất cả case đều được chạy thật: phần nghiệp vụ gọi trực tiếp API của backend, phần giao diện chạy trên Chrome/Edge bằng Playwright.`n" +
            "Kết quả: $($count['Pass']) Pass, $($count['Fail']) Fail, $($count['N/A']) N/A. Các case Fail dồn vào 8 lỗi, chi tiết ở bảng DANH SÁCH LỖI bên dưới; nặng nhất là lỗi không gửi được yêu cầu hủy món đang nấu và lỗi không lưu được giờ mở cửa.`n" +
            "Không kiểm thử: Hỗ trợ khách hàng & Trợ lý AI, Dự báo bếp, cập nhật bếp thời gian thực (chưa có phía backend)."
    Set-V $tr.Range('C6') $note; $tr.Range('C6').WrapText = $true; $tr.Rows(6).RowHeight = 95
    $first = 11; $need = $modules.Count
    $tr.Rows("$($first + 1):$($first + $need - 9)").Insert() | Out-Null
    $tr.Range("B${first}:I${first}").Copy() | Out-Null; $tr.Range("B$($first+1):I$($first + $need - 1)").PasteSpecial(-4122) | Out-Null
    $lastMod = $first + $need - 1
    $tr.Range('H10').Copy() | Out-Null; $tr.Range('I10').PasteSpecial(-4122) | Out-Null; Set-V $tr.Range('I10') 'Người phụ trách'
    for ($i = 0; $i -lt $need; $i++) {
        $rr = $first + $i; $sn = $sheetNames[$modules[$i].Title]
        Set-V $tr.Range("B$rr") ($i + 1)
        $tr.Range("C$rr").Formula = "='$sn'!B2"; $tr.Range("D$rr").Formula = "='$sn'!A6"; $tr.Range("E$rr").Formula = "='$sn'!B6"
        $tr.Range("F$rr").Formula = "='$sn'!C6"; $tr.Range("G$rr").Formula = "='$sn'!F6"; $tr.Range("H$rr").Formula = "='$sn'!H6"
        Set-V $tr.Range("I$rr") $modules[$i].Member
    }
    $tr.Range("B${first}:I${lastMod}").Borders.LineStyle = 1
    $sub = $lastMod + 1
    foreach ($col in 'D', 'E', 'F', 'G', 'H') { $tr.Range("$col$sub").Formula = "=SUM($col${first}:$col$lastMod)" }
    $cov = $sub + 2
    $tr.Range("E$cov").Formula = "=IFERROR((D$sub+E$sub)*100/(H$sub-G$sub),0)"
    $tr.Range("E$($cov+1)").Formula = "=IFERROR(D$sub*100/(H$sub-G$sub),0)"
    $tr.Range("E${cov}:E$($cov+1)").NumberFormat = '0.00'

    $ms = $cov + 4
    Set-V $tr.Range("C$ms") 'TỔNG HỢP THEO THÀNH VIÊN'; $tr.Range("C$ms").Font.Bold = $true
    $hdr = $ms + 1
    $tr.Range('B10:H10').Copy() | Out-Null; $tr.Range("B${hdr}:H${hdr}").PasteSpecial(-4122) | Out-Null
    Set-V $tr.Range("B${hdr}:H${hdr}") ([object[]]@('No', 'Thành viên', 'Pass', 'Fail', 'Untested', 'N/A', 'Number of test cases'))
    for ($i = 0; $i -lt $members.Count; $i++) {
        $rr = $hdr + 1 + $i; Set-V $tr.Range("B$rr") ($i + 1); Set-V $tr.Range("C$rr") $members[$i].Name
        foreach ($col in 'D', 'E', 'F', 'G', 'H') { $tr.Range("$col$rr").Formula = '=SUMIF($I$' + $first + ':$I$' + $lastMod + ',$C' + $rr + ',' + $col + '$' + $first + ':' + $col + '$' + $lastMod + ')' }
    }
    $tr.Range("B$($hdr+1):H$($hdr+5)").Borders.LineStyle = 1

    # ---- Danh sách lỗi
    $bugs = @(
        @('BUG-01', 'Không gửi được yêu cầu hủy món đang nấu. Bấm "Báo bếp hủy" thì báo "The data conflicts with existing records". Nguyên nhân: ràng buộc order_items_status_check trong CSDL không có trạng thái VOID_REQUESTED, nên toàn bộ luồng hủy món qua bếp (chấp nhận / làm lại / khách vẫn trả) không dùng được.', 'Cao', 'ORD_47, ORD_50, ORD_51, ORD_52, ORD_72, KIT_04 (KIT_27: N/A)'),
        @('BUG-02', 'Lưu giờ mở cửa của chi nhánh trong Website CMS bị lỗi 500. Backend gửi giờ dạng chuỗi vào cột kiểu time; ngày có giờ nào cũng lỗi, chỉ lưu được ngày nghỉ. Ngày thiếu giờ đóng cửa cũng ra lỗi 500 thay vì báo thiếu giờ.', 'Cao', 'WEB_41, WEB_42'),
        @('BUG-03', 'Trên màn hình bán hàng, phần đầu ngăn chi tiết bàn bị thanh tiêu đề che mất; nút "Gọi thêm món" không bấm được bằng chuột (gặp ở 1366×820 và 1920×1080, phải dùng Tab + Enter).', 'Cao', 'ORD_68'),
        @('BUG-04', 'Không xóa được danh mục hoặc món đã từng có trong đơn: hệ thống báo lỗi chung 409 CONFLICT và món vẫn nằm trên thực đơn. Code đã có trường deletedAt nhưng hàm xóa lại xóa cứng nên bị khóa ngoại chặn.', 'Trung bình', 'CAT_11, MNU_18'),
        @('BUG-05', 'Sửa thông tin khách hàng: số điện thoại mới bị bỏ qua nhưng hệ thống vẫn báo lưu thành công, người dùng dễ tưởng đã đổi số.', 'Trung bình', 'CUS_15'),
        @('BUG-06', 'Nhập file kiểm kê 2.000 dòng mất khoảng 26 giây, vượt mục tiêu 10 giây (mỗi dòng xử lý và lưu riêng lẻ).', 'Trung bình', 'INV_25'),
        @('BUG-07', 'Trang quản trị nhận ảnh thư viện từ tên miền bất kỳ (không kiểm tra Cloudinary/HTTPS) và trang chi nhánh hiển thị luôn ảnh đó.', 'Thấp', 'WEB_37'),
        @('BUG-08', 'Trang chi nhánh hiển thị lặp ảnh thư viện trùng đường dẫn; hàm lọc trùng uniqueGalleryItems có sẵn nhưng trang không dùng.', 'Thấp', 'WEB_33')
    )
    $bl = $hdr + 8
    Set-V $tr.Range("C$bl") 'DANH SÁCH LỖI PHÁT HIỆN'; $tr.Range("C$bl").Font.Bold = $true
    $bh = $bl + 1
    $tr.Range('B10:H10').Copy() | Out-Null; $tr.Range("B${bh}:H${bh}").PasteSpecial(-4122) | Out-Null
    Set-V $tr.Range("B$bh") 'Mã lỗi'; Set-V $tr.Range("C$bh") 'Mô tả lỗi'; Set-V $tr.Range("G$bh") 'Mức độ'; Set-V $tr.Range("H$bh") 'Test case liên quan'
    $tr.Range("C${bh}:F${bh}").Merge()
    for ($i = 0; $i -lt $bugs.Count; $i++) {
        $rr = $bh + 1 + $i
        Set-V $tr.Range("B$rr") $bugs[$i][0]; $tr.Range("C${rr}:F${rr}").Merge(); Set-V $tr.Range("C$rr") $bugs[$i][1]; Set-V $tr.Range("G$rr") $bugs[$i][2]; Set-V $tr.Range("H$rr") $bugs[$i][3]
        $tr.Range("B${rr}:H${rr}").WrapText = $true; $tr.Range("B${rr}:H${rr}").VerticalAlignment = -4160; $tr.Rows($rr).RowHeight = 78
    }
    $tr.Range("B$($bh+1):H$($bh + $bugs.Count)").Borders.LineStyle = 1
    $tr.Range("B$($bh+1):H$($bh + $bugs.Count)").Font.Bold = $false

    $ob = $bh + $bugs.Count + 2
    Set-V $tr.Range("C$ob") 'Ghi nhận thêm (ngoài bộ test case): thanh trạng thái bếp trên màn hình bán hàng có lúc hiện "chờ -1 phút" (thời gian chờ âm).'
    $tr.Range("C${ob}:H${ob}").Merge(); $tr.Range("C$ob").WrapText = $true; $tr.Rows($ob).RowHeight = 30
    $cl = $ob + 2
    Set-V $tr.Range("C$cl") ("Kết luận: các chức năng cốt lõi (đăng nhập, phân quyền, chi nhánh, nhân viên, ca làm, bán hàng, thanh toán tiền mặt và SePay, khuyến mãi, kho, nhập hàng, gọi món QR, đặt mang về) chạy đúng trong phạm vi đã test. " +
        "Trước khi đưa vào dùng thật nên sửa BUG-01, BUG-02, BUG-03 rồi chạy lại các case liên quan (ORD_47–52, ORD_68, ORD_72, KIT_04, KIT_27, WEB_41, WEB_42).")
    $tr.Range("C${cl}:H${cl}").Merge(); $tr.Range("C$cl").WrapText = $true; $tr.Rows($cl).RowHeight = 62

    $xl.CalculateFull()
    foreach ($w in $rb.Worksheets) { $w.Activate(); $w.Range('A1').Select() | Out-Null }
    $cv.Activate(); $rb.Save()
    "Total: $($tr.Range("H$sub").Value2)  Pass: $($tr.Range("D$sub").Value2)  Fail: $($tr.Range("E$sub").Value2)  N/A: $($tr.Range("G$sub").Value2)  Untested: $($tr.Range("F$sub").Value2)"
    "Sheets: " + (($rb.Worksheets | ForEach-Object { $_.Name }) -join ' | ')
    $rb.Close($true)
}
finally { $xl.ScreenUpdating = $true; $xl.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($xl) }
