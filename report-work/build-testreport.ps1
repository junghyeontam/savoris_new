param(
    [Parameter(Mandatory)] [string]$DesignPath,   # Testdesign workbook (read + Phân công fix)
    [Parameter(Mandatory)] [string]$ReportPath,   # TestReport workbook (rebuilt in place)
    [string]$IssueDate = '23/11/2026'
)
$ErrorActionPreference = 'Stop'

$members = @(
    @{ Sheet = 'Nguyễn Trung Tâm'; Old = 'tam';   Role = 'Leader' },
    @{ Sheet = 'Nguyễn Xuân Đạt';  Old = 'đạt';   Role = 'Thành viên' },
    @{ Sheet = 'Vũ Hoàng Dương';   Old = 'duong'; Role = 'Thành viên' },
    @{ Sheet = 'Phùng Anh Tuấn';   Old = 'tuấn';  Role = 'Thành viên' },
    @{ Sheet = 'Phạm Quốc Cường';  Old = 'cuong'; Role = 'Thành viên' }
)
$publicModules = @('Gọi món qua QR', 'Mang về & Thông báo', 'Hỗ trợ & Trợ lý')
$roles = 'ADMIN', 'BRANCH_MANAGER', 'WAITER', 'CHEF', 'WAREHOUSE'
$dp = $IssueDate.Split('/')
$issueFormula = "=DATE($([int]$dp[2]),$([int]$dp[1]),$([int]$dp[0]))"

# PowerShell's COM binder can mis-type Value2 setters; go through InvokeMember instead.
function Set-V($target, $value) {
    [void][System.__ComObject].InvokeMember('Value2', [Reflection.BindingFlags]::SetProperty, $null, $target, @(, $value))
}
function Set-Date($target) { $target.Formula = $issueFormula; $target.NumberFormat = 'dd/mm/yyyy' }

function Get-TestData([string]$content, [bool]$isPublic) {
    if ($content -match 'chưa đăng nhập') { return 'Không đăng nhập (không có phiên)' }
    if ($content -match '^Nhân viên kho') { return 'Tài khoản WAREHOUSE (không có quyền)' }
    if ($content -match '^Đầu bếp thực hiện') { return 'Tài khoản CHEF (không có quyền)' }
    foreach ($r in $roles) { if ($content -cmatch "\b$r\b") { return "Tài khoản $r đang hoạt động" } }
    if ($isPublic) { return 'Khách truy cập trang công khai; dữ liệu thử QA' }
    return 'Tài khoản có quyền thực hiện; dữ liệu thử QA'
}

$xl = New-Object -ComObject Excel.Application
$xl.Visible = $false; $xl.DisplayAlerts = $false; $xl.ScreenUpdating = $false
try {
    # ---------------- 1. Read Testdesign + fix Phân công ----------------
    $db = $xl.Workbooks.Open($DesignPath)
    $modules = [System.Collections.Generic.List[object]]::new()
    foreach ($m in $members) {
        $v = $db.Worksheets.Item($m.Sheet).Range('A2:G131').Value2
        $l1 = $null; $l2 = $null; $l3 = $null; $mod = $null
        for ($i = 1; $i -le 130; $i++) {
            if ($v[$i, 1]) { $l1 = "$($v[$i,1])".Trim(); $l2 = $null; $l3 = $null }
            if ($v[$i, 2]) { $l2 = "$($v[$i,2])".Trim(); $l3 = $null }
            if ($v[$i, 3]) { $l3 = "$($v[$i,3])".Trim() }
            if (-not $mod -or $mod.Title -ne $l1) {
                $mod = [pscustomobject]@{ Title = $l1; Name = ($l1 -replace '^\d+\.\s*', ''); Member = $m.Sheet; Cases = [System.Collections.Generic.List[object]]::new() }
                $modules.Add($mod)
            }
            $mod.Cases.Add([pscustomobject]@{ L2 = $l2; L3 = $l3; Id = "$($v[$i,4])"; Content = "$($v[$i,5])"; Type = "$($v[$i,6])"; Expected = "$($v[$i,7])" })
        }
    }
    $total = ($modules | ForEach-Object { $_.Cases.Count } | Measure-Object -Sum).Sum
    if ($total -ne 650) { throw "Expected 650 cases, got $total" }

    $pc = $db.Worksheets.Item('Phân công')
    foreach ($cell in $pc.UsedRange.Columns.Item(1).Cells) {
        $t = "$($cell.Value2)"
        foreach ($m in $members) { if ($t -eq $m.Old) { Set-V $cell $m.Sheet } }
        if ($t -like '5 thành viên × 130 testcase*') {
            Set-V $cell '5 thành viên × 130 testcase. Mỗi sheet mang tên thành viên là phần việc riêng; bắt đầu tại sheet Nguyễn Trung Tâm.'
        }
        if ($t -like 'Tên thành viên giữ theo file mẫu*') {
            Set-V $cell ('Mỗi sheet thành viên được đặt theo họ tên đầy đủ: ' + (($members | ForEach-Object { $_.Sheet }) -join ', ') + '.')
        }
        if ($t -like 'Trạng thái: toàn bộ 650 testcase*') {
            Set-V $cell 'Trạng thái: toàn bộ 650 testcase CHƯA THỰC THI; kết quả ghi tại file 3. Template_TestReport (cột Actual Result / Result).'
        }
    }
    $db.Save(); $db.Close($true)

    # ---------------- 2. TestReport: one sheet per module ----------------
    $rb = $xl.Workbooks.Open($ReportPath)
    $tpl = $rb.Worksheets.Item('1. Tên Chức Năng Test')
    $tr  = $rb.Worksheets.Item('Test Report')
    $after = $tpl
    $sheetNames = @{}
    foreach ($mod in $modules) {
        $tpl.Copy([Type]::Missing, $after)
        $ws = $rb.Worksheets.Item([int]($after.Index + 1))
        $name = $mod.Title -replace '[:\\/?*\[\]]', '-'
        if ($name.Length -gt 31) { $name = $name.Substring(0, 31).Trim() }
        $ws.Name = $name; $sheetNames[$mod.Title] = $name
        $after = $ws

        Set-V $ws.Range('B2') $mod.Title
        $l2s = @($mod.Cases | ForEach-Object { $_.L2 } | Select-Object -Unique)
        Set-V $ws.Range('B3') ('Kiểm thử chức năng ' + $mod.Name + ': ' + ($l2s -join '; ') + '.')
        Set-V $ws.Range('B4') $mod.Member
        Set-Date $ws.Range('K5')

        $body = $ws.Range('A9:L1004'); $body.UnMerge(); $body.Clear() | Out-Null
        $body.Validation.Delete()

        $rows = [System.Collections.Generic.List[object[]]]::new(); $headers = @()
        $curL2 = $null
        foreach ($c in $mod.Cases) {
            if ($c.L2 -ne $curL2) {
                $curL2 = $c.L2
                $headers += (9 + $rows.Count)
                $rows.Add([object[]]@($null, "Check function - $curL2", $null, $null, $null, $null, $null, $null, $null, $null, $null, $null))
            }
            $proc = "Bước 1: Chuẩn bị tài khoản/dữ liệu theo cột Test Data`nBước 2: Mở chức năng $($mod.Name) > $($c.L2)`nBước 3: $($c.Content)`nBước 4: Quan sát và đối chiếu với Expected Output"
            $rows.Add([object[]]@($c.Id, "$($c.L2) - $($c.L3)", $c.Content, $null, $proc,
                (Get-TestData $c.Content ($publicModules -contains $mod.Name)), $c.Expected,
                $null, 'Untested', $null, "Loại: $($c.Type)", $mod.Member))
        }
        $n = $rows.Count; $last = 8 + $n
        for ($r = 0; $r -lt $n; $r++) {
            for ($k = 0; $k -lt 12; $k++) {
                $val = $rows[$r][$k]
                if ($null -ne $val) {
                    $cell = $ws.Cells.Item(9 + $r, $k + 1)
                    $cell.NumberFormat = '@'
                    Set-V $cell ([string]$val)
                }
            }
        }
        $rng = $ws.Range("A9:L$last")
        $rng.Font.Name = 'Tahoma'; $rng.Font.Size = 10
        $rng.WrapText = $true; $rng.VerticalAlignment = -4108
        $rng.Borders.LineStyle = 1
        $ws.Range("A9:A$last").HorizontalAlignment = -4108
        $ws.Range("I9:I$last").HorizontalAlignment = -4108
        foreach ($h in $headers) {
            $hr = $ws.Range("A${h}:L${h}")
            $hr.Interior.Color = 16777164; $hr.Font.Bold = $true
            $ws.Range("B${h}:C${h}").Merge()
            $ws.Range("B${h}:C${h}").HorizontalAlignment = -4131
        }
        $res = $ws.Range("I9:I$last")
        $res.Validation.Add(3, 1, 1, '=$O$2:$O$5') | Out-Null
        foreach ($h in $headers) { $ws.Range("I$h").Validation.Delete() }
        $res.FormatConditions.Delete() | Out-Null
        $fc = $res.FormatConditions.Add(1, 3, '="Pass"'); $fc.Interior.Color = 13561798; $fc.Font.Color = 24832
        $fc = $res.FormatConditions.Add(1, 3, '="Fail"'); $fc.Interior.Color = 13551615; $fc.Font.Color = 393372
        $fc = $res.FormatConditions.Add(1, 3, '="N/A"');  $fc.Interior.Color = 14277081
        $ws.Range("J9:J$last").NumberFormat = 'dd/mm/yyyy'
        $ws.Rows("9:$last").AutoFit() | Out-Null
    }

    foreach ($nm in '1. Tên Chức Năng Test', '2. Tên Chức Năng Test', ',,,,,', 'Non Function') {
        $rb.Worksheets.Item($nm).Delete()
    }

    # ---------------- Cover ----------------
    $cv = $rb.Worksheets.Item('Cover (Tổng quan)')
    Set-V $cv.Range('C2') 'BÁO CÁO KIỂM THỬ — SAVORIS'
    Set-V $cv.Range('I2') $null
    Set-V $cv.Range('C4') 'SAVORIS — Hệ thống quản lý chuỗi nhà hàng'
    Set-V $cv.Range('C5') 'SAVORIS'
    Set-V $cv.Range('C6') 'SAVORIS_TestReport_v1.0'
    Set-V $cv.Range('G4') 'Nhóm 5 (danh sách bên dưới) — MSSV: '
    Set-V $cv.Range('G5') 'Người phản biện: ………   Người phê duyệt: ………'
    Set-Date $cv.Range('G6'); $cv.Range('G6').HorizontalAlignment = -4131
    Set-V $cv.Range('G7') 'v1.0'
    Set-Date $cv.Range('B12')
    Set-V $cv.Range('C12') '1.0'
    Set-V $cv.Range('D12') 'Toàn bộ tài liệu'
    Set-V $cv.Range('E12') 'A'
    Set-V $cv.Range('F12') 'Lập báo cáo từ bộ 650 test case (26 chức năng); kết quả ban đầu Untested'
    Set-V $cv.Range('G12') '1. Template_Testplan_KTVDBCLPM.docx; 2. Template_Testdesign_KTVDBCLM.xlsx'
    foreach ($a in 'H12', 'B13', 'C13', 'D13', 'F13', 'G13', 'H13') { Set-V $cv.Range($a) $null }
    Set-V $cv.Range('C17') 5
    $row = 20
    foreach ($m in $members) {
        $mods = ($modules | Where-Object { $_.Member -eq $m.Sheet } | ForEach-Object { $_.Name }) -join ', '
        Set-V $cv.Range("B$row") ($row - 19)
        Set-V $cv.Range("C$row") $m.Sheet
        Set-V $cv.Range("F$row") "$($m.Role) — $mods (130 TC)"
        $cv.Range("F$row").WrapText = $true
        $row++
    }
    $cv.Range('B25:G25').ClearContents() | Out-Null
    $cv.Rows('20:24').AutoFit() | Out-Null

    # ---------------- Test case List ----------------
    $tl = $rb.Worksheets.Item('Test case List (DS Test Case)')
    $tl.Range('D3').Formula = "='Cover (Tổng quan)'!C4"
    $tl.Range('D4').Formula = "='Cover (Tổng quan)'!C5"
    Set-V $tl.Range('D5') 'Môi trường QA riêng: Backend Java 17 + Spring Boot, PostgreSQL (Flyway), API /api/v1 cổng 8080; Frontend React 19 + TypeScript + Vite; trình duyệt Chrome, Edge, Firefox; tài khoản thử ADMIN, BRANCH_MANAGER, WAITER, CHEF, WAREHOUSE; Cloudinary, SePay, Web Push cấu hình bản thử.'
    $tl.Range('D5').WrapText = $true; $tl.Rows(5).RowHeight = 60
    foreach ($h in @($tl.Hyperlinks)) { $h.Delete() }
    $tl.Range('B9:F40').UnMerge(); $tl.Range('B9:F40').ClearContents() | Out-Null
    $tl.Range('B9:F9').Copy() | Out-Null
    $tl.Range("B10:F$(8 + $modules.Count)").PasteSpecial(-4122) | Out-Null
    $r = 9
    foreach ($mod in $modules) {
        $sn = $sheetNames[$mod.Title]
        Set-V $tl.Range("B$r") ($r - 8)
        Set-V $tl.Range("C$r") $mod.Name
        $tl.Hyperlinks.Add($tl.Range("D$r"), '', "'$sn'!A1", '', $sn) | Out-Null
        Set-V $tl.Range("E$r") ("$($mod.Cases.Count) TC — " + ((@($mod.Cases | ForEach-Object { $_.L2 } | Select-Object -Unique)) -join '; '))
        if ($publicModules -contains $mod.Name) { $pre = 'Hệ thống chạy trên môi trường QA; có chi nhánh/bàn đang hoạt động; khách không cần đăng nhập.' }
        else { $pre = 'Hệ thống chạy trên môi trường QA; đã có dữ liệu thử; đăng nhập bằng tài khoản đúng vai trò.' }
        Set-V $tl.Range("F$r") $pre
        $r++
    }
    $tl.Range("B9:F$($r-1)").WrapText = $true
    $tl.Range("B9:F$($r-1)").Borders.LineStyle = 1
    $tl.Rows("9:$($r-1)").AutoFit() | Out-Null

    # ---------------- Test Report ----------------
    Set-V $tr.Range('C3') 'SAVORIS — Hệ thống quản lý chuỗi nhà hàng'
    Set-V $tr.Range('C4') 'SAVORIS'
    $tr.Range('C5').Formula = '=C4&"_Test Report_v1.0"'
    Set-V $tr.Range('H3') ('Nhóm 5: ' + (($members | ForEach-Object { $_.Sheet }) -join ', '))
    Set-V $tr.Range('H4') $null
    Set-Date $tr.Range('H5')
    $noteLines = for ($i = 0; $i -lt $modules.Count; $i++) { "$($i+1). $($modules[$i].Name)" }
    Set-V $tr.Range('C6') ("Release 1 gồm $($modules.Count) chức năng, $total test case:`n" + ($noteLines -join "`n") + "`nTrạng thái tại ngày lập: tất cả test case Untested (chưa thực thi). Bảng tổng hợp tự cập nhật khi nhập Result trong từng sheet.")
    $tr.Range('C6').WrapText = $true

    $first = 11; $need = $modules.Count; $have = 9
    $tr.Rows("$($first + 1):$($first + $need - $have)").Insert() | Out-Null
    $tr.Range("B${first}:I${first}").Copy() | Out-Null
    $tr.Range("B$($first+1):I$($first + $need - 1)").PasteSpecial(-4122) | Out-Null
    $lastMod = $first + $need - 1
    $tr.Range('H10').Copy() | Out-Null; $tr.Range('I10').PasteSpecial(-4122) | Out-Null
    Set-V $tr.Range('I10') 'Người phụ trách'
    for ($i = 0; $i -lt $need; $i++) {
        $rr = $first + $i; $sn = $sheetNames[$modules[$i].Title]
        Set-V $tr.Range("B$rr") ($i + 1)
        $tr.Range("C$rr").Formula = "='$sn'!B2"
        $tr.Range("D$rr").Formula = "='$sn'!A6"
        $tr.Range("E$rr").Formula = "='$sn'!B6"
        $tr.Range("F$rr").Formula = "='$sn'!C6"
        $tr.Range("G$rr").Formula = "='$sn'!F6"
        $tr.Range("H$rr").Formula = "='$sn'!H6"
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
        $rr = $hdr + 1 + $i
        Set-V $tr.Range("B$rr") ($i + 1)
        Set-V $tr.Range("C$rr") $members[$i].Sheet
        foreach ($col in 'D', 'E', 'F', 'G', 'H') {
            $tr.Range("$col$rr").Formula = '=SUMIF($I$' + $first + ':$I$' + $lastMod + ',$C' + $rr + ',' + $col + '$' + $first + ':' + $col + '$' + $lastMod + ')'
        }
    }
    $tr.Range("B$($hdr+1):H$($hdr+5)").Borders.LineStyle = 1

    $sig = $hdr + 8
    Set-V $tr.Range("C$sig") 'Kết luận: chưa có test case nào được thực thi tại ngày lập; chưa có defect được ghi nhận. Cập nhật Result (Pass/Fail/N/A) trong từng sheet chức năng để báo cáo tự tính lại.'
    $tr.Range("C${sig}:H${sig}").Merge(); $tr.Range("C$sig").WrapText = $true; $tr.Rows($sig).RowHeight = 32

    $xl.CalculateFull()
    foreach ($w in $rb.Worksheets) { $w.Activate(); $w.Range('A1').Select() | Out-Null }
    $cv.Activate()
    $rb.Save()

    "Modules: $($modules.Count); cases: $total; report total: $($tr.Range("H$sub").Value2); untested: $($tr.Range("F$sub").Value2); coverage row $cov"
    "Sheets: " + (($rb.Worksheets | ForEach-Object { $_.Name }) -join ' | ')
    $rb.Close($true)
}
finally {
    $xl.ScreenUpdating = $true
    $xl.Quit()
    [void][Runtime.InteropServices.Marshal]::ReleaseComObject($xl)
}
