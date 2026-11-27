$ErrorActionPreference = 'Stop'
$revisedPath = 'D:\SAVORIS\SAVORIS_650_TestCases_Chia_5_Nguoi.xlsx'
$targetName = '2. Template_Testdesign_KTVDBCLM.xlsx'
$expectedSheets = @('Phân công', 'tam', 'đạt', 'duong', 'tuấn', 'cuong')
$oldExpectedSheets = @('Testdesign', 'NVA_TenCN', '650 Test Cases', 'Thống kê thiết kế', 'Dữ liệu QA', 'Ma trận truy vết', 'Rủi ro và đánh giá')
$backupDirectory = 'D:\SAVORIS\report-work\Backups'
$verificationPath = 'D:\SAVORIS\report-work\Updated_Original_Verification.xlsx'

function Assert-Report($book) {
    $actualNames = @($book.Worksheets | ForEach-Object { $_.Name })
    if (($actualNames -join '|') -ne ($expectedSheets -join '|')) {
        throw "Unexpected sheet names: $($actualNames -join ', ')"
    }
    $allIds = [System.Collections.Generic.HashSet[string]]::new()
    foreach ($member in $expectedSheets[1..5]) {
        $sheet = $book.Worksheets.Item($member)
        if ($sheet.UsedRange.Rows.Count -ne 131) { throw "Incorrect row count: $member" }
        if ($sheet.UsedRange.Columns.Count -ne 7) { throw "Incorrect column count: $member" }
        $ids = $sheet.Range('D2:D131').Value2
        foreach ($id in $ids) {
            if ([string]::IsNullOrWhiteSpace($id)) { throw "Empty ID in $member" }
            if (-not $allIds.Add([string]$id)) { throw "Duplicate ID: $id" }
        }
    }
    if ($allIds.Count -ne 650) { throw "Incorrect total: $($allIds.Count)" }
    if ($book.Worksheets.Item('tam').Range('D2').Value2 -ne 'LOG_01') { throw 'First case is not login.' }
}

$excelApp = [Runtime.InteropServices.Marshal]::GetActiveObject('Excel.Application')
$matchingBooks = @($excelApp.Workbooks | Where-Object { $_.Name -eq $targetName })
if ($matchingBooks.Count -ne 1) { throw 'The target report must be open exactly once.' }
$targetBook = $matchingBooks[0]
if ($targetBook.FullName -notlike '*KT_VA_DAMBAOCHATLUONGPHANMEM*') { throw 'Unexpected target folder.' }
if ($targetBook.ReadOnly) { throw 'The target workbook is read-only.' }
$oldNames = @($targetBook.Worksheets | ForEach-Object { $_.Name })
if (($oldNames -join '|') -ne ($oldExpectedSheets -join '|')) {
    throw 'The original sheet list has changed; stopping before any modification.'
}

$sourceBook = $null
$sourceOpenedHere = $false
$oldAlerts = $excelApp.DisplayAlerts
$oldScreen = $excelApp.ScreenUpdating
$oldEvents = $excelApp.EnableEvents
$oldAutoSave = $null
$autoSaveChanged = $false
$modified = $false
$saved = $false
$backupPath = $null
try {
    $sourceBook = @($excelApp.Workbooks | Where-Object { $_.FullName -eq $revisedPath }) | Select-Object -First 1
    if ($null -eq $sourceBook) {
        $sourceBook = $excelApp.Workbooks.Open($revisedPath, 0, $true)
        $sourceOpenedHere = $true
    }
    Assert-Report $sourceBook
    New-Item -ItemType Directory -Path $backupDirectory -Force | Out-Null
    $stamp = [DateTime]::UtcNow.AddHours(7).ToString('yyyyMMdd_HHmmss')
    $backupPath = Join-Path $backupDirectory "BaoCao_Goc_Truoc_Khi_CapNhat_$stamp.xlsx"
    if (Test-Path -LiteralPath $backupPath) { throw 'Backup already exists.' }
    $targetBook.SaveCopyAs($backupPath)
    if (-not (Test-Path -LiteralPath $backupPath)) { throw 'Backup was not created.' }
    try {
        $oldAutoSave = [bool]$targetBook.AutoSaveOn
        if ($oldAutoSave) { $targetBook.AutoSaveOn = $false; $autoSaveChanged = $true }
    } catch {
        throw "Cannot temporarily suspend AutoSave: $($_.Exception.Message)"
    }
    $excelApp.DisplayAlerts = $false
    $excelApp.ScreenUpdating = $false
    $excelApp.EnableEvents = $false

    # Copy the six worksheets together, preserving their internal references.
    $sourceBook.Worksheets.Copy($targetBook.Worksheets.Item(1))
    $modified = $true
    foreach ($member in $expectedSheets[1..5]) {
        if ($targetBook.Worksheets.Item($member).Range('D131').Value2 -eq $null) {
            throw "Copied sheet is incomplete: $member"
        }
    }
    foreach ($oldName in $oldNames) { $targetBook.Worksheets.Item($oldName).Delete() }

    # Ensure the summary counts reference only sheets inside the target file.
    $summary = $targetBook.Worksheets.Item('Phân công')
    for ($i = 0; $i -lt 5; $i++) {
        $member = $expectedSheets[$i + 1]
        $summary.Cells.Item($i + 5, 3).Formula = "=COUNTA('$member'!D2:D131)"
    }
    $summary.Range('C10').Formula = '=SUM(C5:C9)'
    Assert-Report $targetBook
    $targetBook.Activate()
    $targetBook.Worksheets.Item('tam').Activate()
    $targetBook.Worksheets.Item('tam').Range('E2').Select()
    $excelApp.ActiveWindow.ScrollRow = 1
    $excelApp.ActiveWindow.ScrollColumn = 1
    $excelApp.ActiveWindow.Zoom = 85
    $excelApp.Calculate()
    $targetBook.Save()
    $saved = $true
    $targetBook.SaveCopyAs($verificationPath)
    [PSCustomObject]@{
        UpdatedWorkbook = $targetBook.FullName
        Backup = $backupPath
        VerificationCopy = $verificationPath
        Sheets = @($targetBook.Worksheets | ForEach-Object { $_.Name })
        TestCases = 650
        PerPerson = 130
        FirstCase = $targetBook.Worksheets.Item('tam').Range('D2').Value2
        FirstDescription = $targetBook.Worksheets.Item('tam').Range('E2').Value2
        SummaryTotal = $summary.Range('C10').Value2
        Saved = $targetBook.Saved
    } | ConvertTo-Json -Depth 3 -Compress
} catch {
    if ($modified -and -not $saved) {
        Write-Output "Update did not finish. Backup available at: $backupPath"
    }
    throw
} finally {
    if ($sourceOpenedHere -and $null -ne $sourceBook) { $sourceBook.Close($false) }
    $excelApp.DisplayAlerts = $oldAlerts
    $excelApp.ScreenUpdating = $oldScreen
    $excelApp.EnableEvents = $oldEvents
    if ($autoSaveChanged) { $targetBook.AutoSaveOn = $oldAutoSave }
    $targetBook.Activate()
}
