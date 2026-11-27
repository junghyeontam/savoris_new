<#
.SYNOPSIS
  Stops the backend and frontend started by start-local.ps1 (PostgreSQL keeps running; data is untouched).
#>
$runtimeRoot = Join-Path $PSScriptRoot '.local-run'
foreach ($name in 'backend', 'frontend') {
    $pidFile = Join-Path $runtimeRoot "$name.pid"
    if (-not (Test-Path -LiteralPath $pidFile)) { continue }
    $processId = [int](Get-Content -LiteralPath $pidFile -TotalCount 1)
    $process = Get-Process -Id $processId -ErrorAction SilentlyContinue
    if ($process) { Stop-Process -Id $processId -Force; Write-Output "Stopped $name (PID $processId)" }
    Remove-Item -LiteralPath $pidFile -Force
}
