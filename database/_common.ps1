# Shared helpers for database/*.ps1 (dot-source this file).
$script:ProjectRoot = Split-Path -Parent $PSScriptRoot

function Import-DotEnv {
    # Reads KEY=VALUE lines of the root .env into the process environment (existing variables win).
    $envFile = Join-Path $script:ProjectRoot '.env'
    if (-not (Test-Path -LiteralPath $envFile)) { return }
    foreach ($line in Get-Content -LiteralPath $envFile) {
        if ($line -match '^\s*#' -or $line -notmatch '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$') { continue }
        if (-not [Environment]::GetEnvironmentVariable($Matches[1], 'Process')) {
            [Environment]::SetEnvironmentVariable($Matches[1], $Matches[2].Trim('"'), 'Process')
        }
    }
}

function Get-DbSetting([string]$Name, [string]$Default) {
    $v = [Environment]::GetEnvironmentVariable($Name, 'Process')
    if ([string]::IsNullOrEmpty($v)) { return $Default }
    return $v
}

function Invoke-Docker {
    # Runs docker and throws when it fails (stderr is merged so progress text does not look like an error).
    $ErrorActionPreference = 'Continue'
    $out = & docker @args 2>&1
    if ($LASTEXITCODE -ne 0) { throw "docker $($args -join ' ') failed:`n$($out -join "`n")" }
    return $out
}

function Assert-PostgresContainer([string]$Container, [string]$User) {
    $ErrorActionPreference = 'Continue'
    docker info --format '{{.ServerVersion}}' 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Docker is not running. Start Docker Desktop first.' }
    $state = docker inspect -f '{{.State.Running}}' $Container 2>$null
    if ($LASTEXITCODE -ne 0) { throw "Container '$Container' not found. Run: docker compose up -d db" }
    if ($state -ne 'true') { docker start $Container | Out-Null }
    for ($i = 0; $i -lt 40; $i++) {
        docker exec $Container pg_isready -U $User -d postgres 2>$null | Out-Null
        if ($LASTEXITCODE -eq 0) { return }
        Start-Sleep -Seconds 1
    }
    throw "PostgreSQL in '$Container' did not become ready."
}
